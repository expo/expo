import React, { type ReactNode, useRef, useCallback, useEffect, useMemo, forwardRef } from 'react';
import {
  View,
  Platform,
  PixelRatio,
  findNodeHandle,
  type StyleProp,
  type ViewStyle,
  type LayoutChangeEvent,
} from 'react-native';

import RNViewShot from './RNViewShot';

// Global type for React Native's __DEV__ variable
declare const __DEV__: boolean;

const neverEndingPromise = new Promise(() => {});

// Options for capture configuration

export interface CaptureOptions {
  /**
   * (Android and iOS) the prefix of the file name when `result` is `"tmpfile"`. A unique suffix and the
   * format extension are appended, so captures never overwrite each other. Must be at least 3 characters
   * long. Characters other than letters, digits, `.`, `_` and `-` are replaced with `_` (with a warning),
   * so the returned path is safe to use in a `file://` URL.
   */
  fileName?: string;
  /**
   * (Windows only) a plain file name (no directories) to write when `result` is `"tmpfile"`, created
   * in the app's `ApplicationData.Current.LocalFolder` (persistent: call releaseCapture when done).
   * Used as-is (include the extension); an existing file with the same name is overwritten.
   * Defaults to a random GUID name. Ignored on other platforms.
   */
  path?: string;
  /**
   * the width and height of the final image (resized from the View bound. don't provide it if you want
   * the original pixel size).
   *
   * Unit by default: points/dp on iOS and Windows, pixels on Android and web. Set `sizeUnit` for the same
   * result on every platform.
   */
  width?: number;
  /**
   * @see {CaptureOptions#width}
   */
  height?: number;
  /**
   * the unit of `width` / `height`, identical on every platform:
   * - "dp": density-independent; the image is `round(value × PixelRatio.get())` pixels.
   * - "px": the image is `round(value)` pixels.
   * When omitted, each platform keeps its default unit (see `width`).
   */
  sizeUnit?: 'dp' | 'px';
  /**
   * either png, jpg, webp (Android), or raw (Android, ARGB pixel array). Defaults to png.
   * `webm` is accepted as a deprecated alias for `webp` (it has always produced WEBP-encoded
   * data — the extension was misnamed).
   */
  format?: 'jpg' | 'png' | 'webp' | 'webm' | 'raw';
  /**
   * the quality. 0.0 - 1.0 (default). (only available on lossy formats like jpg)
   */
  quality?: number;
  /**
   * the method you want to use to save the snapshot, one of:
   * - tmpfile (default): save to a temporary file (that will only exist for as long as the app is running).
   * - base64: encode as base64 and returns the raw string. Use only with small images as this may result of
   *   lags (the string is sent over the bridge). N.B. This is not a data uri, use data-uri instead.
   * - data-uri: same as base64 but also includes the Data URI scheme header.
   * - zip-base64 (Android only): compress data with zip deflate algorithm and than convert to base64 and return as a raw string.
   *   On other platforms it falls back to tmpfile (with a console.warn).
   */
  result?: 'tmpfile' | 'base64' | 'data-uri' | 'zip-base64';
  /**
   * if true and when view is a ScrollView, the "content container" height will be evaluated instead of the
   * container height.
   *
   * Not supported on Windows.
   */
  snapshotContentContainer?: boolean;
  /**
   * if true and when view is a SurfaceView or have it in the view tree, view will be captured.
   * False by default, because it can have significant performance impact
   */
  handleGLSurfaceViewOnAndroid?: boolean;
  /**
   * (iOS only) change the iOS snapshot strategy to use method renderInContext instead of drawViewHierarchyInRect
   * which may help for some use cases.
   */
  useRenderInContext?: boolean;
}

export interface ViewShotProperties {
  options?: CaptureOptions;
  /**
   * - if not defined (default). the capture is not automatic and you need to use the ref and call capture()
   *   yourself.
   * - "mount". Capture the view once at mount. (It is important to understand image loading won't be waited, in
   *   such case omit captureMode and call viewShotRef.current.capture() after Image#onLoad.)
   * - "continuous" EXPERIMENTAL, this will capture A LOT of images continuously. For very specific use-cases.
   * - "update" EXPERIMENTAL, this will capture images each time React redraw (on did update). For very specific
   *   use-cases.
   */
  captureMode?: 'mount' | 'continuous' | 'update';
  /**
   * children of ViewShot component
   */
  children?: ReactNode;
  /**
   * when a captureMode is defined, this callback will be called with the capture result.
   */
  onCapture?(uri: string): void;
  /**
   * when a captureMode is defined, this callback will be called when a capture fails.
   */
  onCaptureFailure?(error: Error): void;
  /**
   * Invoked on mount and layout changes
   */
  onLayout?(event: LayoutChangeEvent): void;
  /**
   * style prop as StyleProp<ViewStyle>
   */
  style?: StyleProp<ViewStyle>;
}

const acceptedFormats = ['png', 'jpg'].concat(
  Platform.OS === 'android' ? ['webp', 'webm', 'raw'] : []
);

const acceptedResults = ['tmpfile', 'base64', 'data-uri'].concat(
  Platform.OS === 'android' ? ['zip-base64'] : []
);

const defaultOptions = {
  format: 'png',
  quality: 1,
  result: 'tmpfile',
  snapshotContentContainer: false,
  handleGLSurfaceViewOnAndroid: false,
} satisfies CaptureOptions;

// validate and coerce options
function validateOptions(input?: CaptureOptions): {
  options: CaptureOptions;
  errors: string[];
} {
  const options: CaptureOptions = {
    ...defaultOptions,
    ...input,
  };
  const errors: string[] = [];
  if (
    'width' in options &&
    (typeof options.width !== 'number' || !Number.isFinite(options.width) || options.width <= 0)
  ) {
    errors.push('option width should be a positive number');
    delete options.width;
  }
  if (
    'height' in options &&
    (typeof options.height !== 'number' || !Number.isFinite(options.height) || options.height <= 0)
  ) {
    errors.push('option height should be a positive number');
    delete options.height;
  }
  if (
    typeof options.quality !== 'number' ||
    !Number.isFinite(options.quality) ||
    options.quality < 0 ||
    options.quality > 1
  ) {
    errors.push('option quality should be a number between 0.0 and 1.0');
    options.quality = defaultOptions.quality;
  }
  if (typeof options.snapshotContentContainer !== 'boolean') {
    errors.push('option snapshotContentContainer should be a boolean');
    options.snapshotContentContainer = defaultOptions.snapshotContentContainer;
  }
  if (typeof options.handleGLSurfaceViewOnAndroid !== 'boolean') {
    errors.push('option handleGLSurfaceViewOnAndroid should be a boolean');
    options.handleGLSurfaceViewOnAndroid = defaultOptions.handleGLSurfaceViewOnAndroid;
  }
  if (acceptedFormats.indexOf(options.format || '') === -1) {
    const badFormat = options.format;
    options.format = defaultOptions.format;
    errors.push(
      "option format '" + badFormat + "' is not in valid formats: " + acceptedFormats.join(' | ')
    );
  } else if (options.format === 'webm') {
    errors.push(
      "option format 'webm' is deprecated and will be removed in a future version. Use 'webp' instead (the encoded data has always been WEBP, only the extension was misnamed)."
    );
  }
  if (acceptedResults.indexOf(options.result || '') === -1) {
    const badResult = options.result;
    options.result = defaultOptions.result;
    errors.push(
      "option result '" + badResult + "' is not a valid result: " + acceptedResults.join(' | ')
    );
  }
  if (typeof options.fileName === 'string') {
    // The tmpfile path is commonly turned into a URL ("file://" + uri), so keep
    // the prefix to characters that never need escaping: a "#", "?", "%" or
    // space would otherwise truncate or corrupt that URL.
    const safeFileName = options.fileName.replace(/[^A-Za-z0-9._-]/g, '_');
    if (safeFileName !== options.fileName) {
      errors.push(
        "option fileName '" +
          options.fileName +
          "' contains characters other than letters, digits, '.', '_' and '-'; using '" +
          safeFileName +
          "' instead"
      );
      options.fileName = safeFileName;
    }
  }
  if ('sizeUnit' in options) {
    const { sizeUnit } = options;
    delete options.sizeUnit;
    if (sizeUnit === 'dp' || sizeUnit === 'px') {
      applySizeUnit(options, sizeUnit, errors);
    } else if (sizeUnit !== undefined) {
      errors.push("option sizeUnit '" + sizeUnit + "' is not a valid unit: dp | px");
    }
  }
  return { options, errors };
}

// Native width/height units: points (dp) on iOS and Windows, pixels on
// Android and web. With `sizeUnit`, compute the target pixel count once in
// JS (so rounding is identical everywhere), then express it in the native
// unit: native multiplies points back by its scale, which round-trips
// exactly (iOS scales are integers, Windows rounds the product).
// Proposal: make "dp" the default in the next major version, so
// width/height mean the same thing on every platform.
const nativeUnitIsDp = Platform.OS === 'ios' || Platform.OS === 'windows';

function applySizeUnit(options: CaptureOptions, unit: 'dp' | 'px', errors: string[]): void {
  const ratio = PixelRatio.get();
  for (const key of ['width', 'height'] as const) {
    const value = options[key];
    if (value === undefined) continue;
    // Round to the nearest pixel rather than truncating (#291).
    const px = Math.round(unit === 'dp' ? value * ratio : value);
    if (px < 1) {
      errors.push('option ' + key + " is below 1 pixel with sizeUnit '" + unit + "'");
      delete options[key];
      continue;
    }
    options[key] = nativeUnitIsDp ? px / ratio : px;
  }
}

// `HostElement` is the minimal shape of an HTMLElement; web callers can pass
// `document.body` or similar without the consuming TS project needing the DOM lib.
interface HostElement {
  readonly nodeType: number;
}

type CaptureTarget =
  | number
  | React.Component
  | HostElement
  | React.RefObject<React.Component | HostElement | null>
  | null;

export function captureRef(view: CaptureTarget, optionsObject?: CaptureOptions): Promise<string> {
  if (!RNViewShot) {
    console.warn(
      'react-native-view-shot: RNViewShot is undefined. Make sure the library is linked on the native side.'
    );
    throw new Error(
      'react-native-view-shot: NativeModules.RNViewShot is undefined. Make sure the library is linked on the native side.'
    );
  }
  let viewHandle: number | React.Component | HostElement | null =
    typeof view === 'number'
      ? view
      : view && typeof view === 'object' && 'current' in view
        ? view.current
        : view;
  if (Platform.OS !== 'web' && typeof viewHandle !== 'number') {
    const node = findNodeHandle(viewHandle as React.Component | null);
    if (!node) {
      return Promise.reject(new Error('findNodeHandle failed to resolve view=' + String(view)));
    }
    viewHandle = node;
  }
  const { options, errors } = validateOptions(optionsObject);
  if (errors.length > 0) {
    console.warn('react-native-view-shot: bad options:\n' + errors.map((e) => `- ${e}`).join('\n'));
  }
  if (Platform.OS === 'windows' && optionsObject?.snapshotContentContainer) {
    console.warn(
      'react-native-view-shot: `snapshotContentContainer` is not supported on Windows. The option is ignored; only the visible viewport will be captured.'
    );
  }
  return RNViewShot.captureRef(viewHandle as number, options);
}

export function releaseCapture(uri: string): void {
  if (typeof uri !== 'string') {
    if (__DEV__) {
      console.warn('Invalid argument to releaseCapture. Got: ' + uri);
    }
  } else {
    RNViewShot.releaseCapture(uri);
  }
}

export function captureScreen(optionsObject?: CaptureOptions): Promise<string> {
  if (!RNViewShot) {
    console.warn(
      'react-native-view-shot: RNViewShot is undefined. Make sure the library is linked on the native side.'
    );
    throw new Error(
      'react-native-view-shot: NativeModules.RNViewShot is undefined. Make sure the library is linked on the native side.'
    );
  }
  const { options, errors } = validateOptions(optionsObject);
  if (errors.length > 0) {
    console.warn('react-native-view-shot: bad options:\n' + errors.map((e) => `- ${e}`).join('\n'));
  }
  return RNViewShot.captureScreen(options);
}

// Props for ViewShot component

function checkCompatibleProps(props: ViewShotProperties): void {
  if (!props.captureMode && props.onCapture) {
    // in that case, it's authorized if you call capture() yourself
  } else if (props.captureMode && !props.onCapture) {
    console.warn(
      'react-native-view-shot: captureMode prop is defined but onCapture prop callback is missing'
    );
  } else if (
    (props.captureMode === 'continuous' || props.captureMode === 'update') &&
    props.options &&
    props.options.result &&
    props.options.result !== 'tmpfile'
  ) {
    console.warn(
      'react-native-view-shot: result=tmpfile is recommended for captureMode=' + props.captureMode
    );
  }
}

/**
 * Ref handle exposed by ViewShot component.
 *
 * The ref points to the inner host View so that `findNodeHandle(ref.current)`
 * (used by `captureRef(ref, options)`) keeps working as in v4. A `capture()`
 * method is attached to that node for the imperative `ref.current.capture()`
 * usage.
 */
export type ViewShotRef = React.ComponentRef<typeof View> & {
  capture: () => Promise<string>;
};

const ViewShotComponent = forwardRef<ViewShotRef, ViewShotProperties>(
  function ViewShot(props, ref) {
    const { children, options, captureMode, onCapture, onCaptureFailure, onLayout, style } = props;

    const rootRef = useRef<React.ComponentRef<typeof View> | null>(null);
    const rafRef = useRef<number | null>(null);
    const lastCapturedURIRef = useRef<string | null>(null);
    const resolveFirstLayoutRef = useRef<((layout: unknown) => void) | null>(null);

    const firstLayoutPromise = useMemo(
      () =>
        new Promise<unknown>((resolve) => {
          resolveFirstLayoutRef.current = resolve;
        }),
      []
    );

    // Keep latest props in refs so stable callbacks always see fresh values
    const onCaptureRef = useRef(onCapture);
    onCaptureRef.current = onCapture;
    const onCaptureFailureRef = useRef(onCaptureFailure);
    onCaptureFailureRef.current = onCaptureFailure;
    const optionsRef = useRef(options);
    optionsRef.current = options;

    const capture = useCallback(
      (): Promise<string> =>
        firstLayoutPromise
          .then(() => {
            if (!rootRef.current) return neverEndingPromise as Promise<never>;
            return captureRef(rootRef.current, optionsRef.current);
          })
          .then(
            (uri) => {
              if (!rootRef.current) return uri;
              if (lastCapturedURIRef.current) {
                setTimeout(releaseCapture, 500, lastCapturedURIRef.current);
              }
              lastCapturedURIRef.current = uri;
              if (onCaptureRef.current) onCaptureRef.current(uri);
              return uri;
            },
            (e) => {
              if (!rootRef.current) throw e;
              if (onCaptureFailureRef.current) onCaptureFailureRef.current(e);
              throw e;
            }
          ) as Promise<string>,
      [firstLayoutPromise]
    );

    const setRootRef = useCallback(
      (node: React.ComponentRef<typeof View> | null): void => {
        rootRef.current = node;
        if (node) (node as ViewShotRef).capture = capture;
        if (typeof ref === 'function') {
          ref(node as ViewShotRef | null);
        } else if (ref) {
          ref.current = node as ViewShotRef | null;
        }
      },
      [capture, ref]
    );

    const syncCaptureLoop = useCallback(
      (mode: ViewShotProperties['captureMode'] | null): void => {
        cancelAnimationFrame(rafRef.current as number);
        if (mode === 'continuous') {
          let previousCaptureURI: string | null = '-';
          const loop = (): void => {
            rafRef.current = requestAnimationFrame(loop);
            if (previousCaptureURI === lastCapturedURIRef.current) return;
            previousCaptureURI = lastCapturedURIRef.current;
            capture();
          };
          rafRef.current = requestAnimationFrame(loop);
        }
      },
      [capture]
    );

    useEffect(() => {
      if (__DEV__) checkCompatibleProps(props);
      if (captureMode === 'mount') capture();
      // Run once: re-firing on prop changes would double-trigger `mount`
      // capture; the `[captureMode]` effect below handles loop sync, and the
      // no-deps effect below handles `update` mode.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      syncCaptureLoop(captureMode);
      return () => syncCaptureLoop(null);
    }, [captureMode, syncCaptureLoop]);

    const isFirstRender = useRef(true);
    useEffect(() => {
      if (isFirstRender.current) {
        isFirstRender.current = false;
        return;
      }
      if (captureMode === 'update') capture();
    });

    const onLayoutHandler = useCallback(
      (e: LayoutChangeEvent): void => {
        if (resolveFirstLayoutRef.current) {
          resolveFirstLayoutRef.current(e.nativeEvent.layout);
          resolveFirstLayoutRef.current = null;
        }
        if (onLayout) onLayout(e);
      },
      [onLayout]
    );

    return (
      <View ref={setRootRef} collapsable={false} onLayout={onLayoutHandler} style={style}>
        {children}
      </View>
    );
  }
);

const ViewShot = ViewShotComponent as typeof ViewShotComponent & {
  captureRef: typeof captureRef;
  releaseCapture: typeof releaseCapture;
};
ViewShot.captureRef = captureRef;
ViewShot.releaseCapture = releaseCapture;

export default ViewShot;

export { default as MaskView } from './MaskView';
export type { MaskViewProps } from './MaskView';
