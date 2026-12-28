import React, { type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle, type LayoutChangeEvent } from 'react-native';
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
interface HostElement {
  readonly nodeType: number;
}
type CaptureTarget =
  | number
  | React.Component
  | HostElement
  | React.RefObject<React.Component | HostElement | null>
  | null;
export declare function captureRef(
  view: CaptureTarget,
  optionsObject?: CaptureOptions
): Promise<string>;
export declare function releaseCapture(uri: string): void;
export declare function captureScreen(optionsObject?: CaptureOptions): Promise<string>;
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
declare const ViewShotComponent: React.ForwardRefExoticComponent<
  ViewShotProperties & React.RefAttributes<ViewShotRef>
>;
declare const ViewShot: typeof ViewShotComponent & {
  captureRef: typeof captureRef;
  releaseCapture: typeof releaseCapture;
};
export default ViewShot;
export { default as MaskView } from './MaskView';
export type { MaskViewProps } from './MaskView';
//# sourceMappingURL=index.d.ts.map
