'use client';

import { requireOptionalNativeModule } from 'expo';
import { registerObserveIntegration } from 'expo-observe-interface';
import type { ObserveClient, ObserveIntegrationContext } from 'expo-observe-interface';
import { Dimensions, PixelRatio } from 'react-native';

import type { ImageLoadFailure, ImageNativeModule } from './Image.types';

/**
 * The code of an image load failure that the integration reports, in the `expo.error.code`
 * attribute and at the start of the error message.
 *
 * - `NetworkUnreachable`: The device is offline, or the host cannot be found or reached.
 * - `NetworkTimeout`: The request timed out.
 * - `SecureConnectionFailed`: The TLS connection failed, for example because of a certificate.
 * - `HttpClientError`: The server responded with a 4xx status.
 * - `HttpServerError`: The server responded with a 5xx status.
 * - `FileNotFound`: The local file does not exist.
 * - `InvalidImageData`: The response is not image data that can be decoded. iOS only.
 * - `Unknown`: Any other failure. The message names the native error.
 */
export type ExpoImageLoadErrorCode =
  | 'NetworkUnreachable'
  | 'NetworkTimeout'
  | 'SecureConnectionFailed'
  | 'HttpClientError'
  | 'HttpServerError'
  | 'FileNotFound'
  | 'InvalidImageData'
  | 'Unknown';

/**
 * Configuration for the Expo Observe integration, set through
 * `Observe.configure({ integrations: { 'expo-image': ... } })`. Passing `true` enables it with
 * defaults; the object form tunes the behavior.
 *
 * The `declare module 'expo-observe-interface'` augmentation that registers the `'expo-image'` key
 * lives in `Image.types.ts` (always in the package's public type graph via `export *`, so it is
 * picked up whenever expo-image is imported). `Image.types.ts` `import type`s this from here. It is exported
 * from this module but not from the package entry, so it is not part of the public API.
 */
export type ExpoImageIntegrationConfig = {
  /**
   * An image is reported as oversized when its decoded pixel area exceeds the screen's physical
   * pixel count (its point area times the square of the device pixel ratio) by more than this
   * factor. For example, `1.5` flags an image decoded at more than 1.5× the pixels the screen
   * physically has — a full-screen image plus 50% headroom.
   *
   * @default 1.5
   */
  oversizeThreshold?: number;
  /**
   * Whether reported events include the image URL's query string and fragment. By default the URL
   * is truncated at them before it leaves the device, because query parameters often carry
   * sensitive values such as signing tokens or API keys. Enable this only when your image URLs
   * are safe to send off-device in full. Regardless of this setting, basic-auth credentials are
   * always removed from the URL, and only `http(s)`, `file`, and `android.resource` URLs are
   * reported (other schemes, such as `data:` or `ph://`, never leave the device). URLs are
   * reported in normalized (WHATWG) form, and the event's `urlSanitized` attribute tells whether
   * the URL was modified beyond that.
   *
   * @default false
   */
  includeUrlParams?: boolean;
  /**
   * Whether image load failures are reported as `image.error` errors. Each failure has a code,
   * such as `HttpClientError` or `NetworkUnreachable`, and the sanitized URL of the image.
   *
   * @default false
   */
  reportErrors?: boolean;
  /**
   * Codes of the load failures that the integration does not report. For example, ignore
   * `NetworkUnreachable` and `NetworkTimeout` when your users are often offline. It applies only
   * when `reportErrors` is set.
   *
   * @default []
   */
  ignoredCodes?: ExpoImageLoadErrorCode[];
};

const DEFAULT_OVERSIZE_THRESHOLD = 1.5;

// Guards `initObserveIntegrationIfNeeded` so repeated calls register the integration only once.
let registered = false;

// Exported for testing purposes only.
export type IntegrationState = {
  threshold: number;
  includeUrlParams: boolean;
  // URLs already reported under the current configuration, as they were reported (so without
  // query and fragment unless `includeUrlParams` is set). Only oversized images are added.
  reported: Set<string>;
  // Code and sanitized URL of each load failure already reported under the current configuration.
  failures: Set<string>;
  observe: ObserveClient;
};

// Exported for testing purposes only.
export type LoadedImage = {
  url: string;
  width: number;
  height: number;
  screenWidth: number;
  screenHeight: number;
  pixelRatio: number;
};

// Only remote images, local files, and bundled Android resources are reported: those URLs
// identify developer-owned content that the developer can act on. Every other scheme fails safe,
// because it carries device-local or user-library content (the whole payload for `data:`, a
// stable personal-photo identifier for `ph://` and `content://`).
const REPORTABLE_PROTOCOLS = new Set(['http:', 'https:', 'file:', 'android.resource:']);

// Prepares an image's URL for sending off-device, or returns `null` when the image must not
// be reported at all (a disallowed scheme, or a string the WHATWG parser rejects). Basic-auth
// credentials are always removed, and the query string and fragment too unless `includeUrlParams`
// opts in, so values like signing tokens or API keys never leave the device. The returned URL is
// in normalized (WHATWG) form; `sanitized` is true only when something was removed, not when
// normalization alone changed the string.
function sanitizeUrl(
  rawUrl: string,
  includeUrlParams: boolean
): { url: string; sanitized: boolean } | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!REPORTABLE_PROTOCOLS.has(url.protocol)) {
    return null;
  }
  const normalized = url.toString();
  url.username = '';
  url.password = '';
  if (!includeUrlParams) {
    url.search = '';
    url.hash = '';
  }
  const result = url.toString();
  return { url: result, sanitized: result !== normalized };
}

// Exported for testing purposes only.
export function reportIfOversized(state: IntegrationState, image: LoadedImage): void {
  const { width, height, screenWidth, screenHeight, pixelRatio } = image;
  if (!image.url || !(width > 0) || !(height > 0)) {
    return;
  }
  // Screen area is in points; the decoded image is in pixels, so convert with pixelRatio² to get
  // the screen's physical pixel count.
  const budget = screenWidth * screenHeight * pixelRatio * pixelRatio;
  if (!(budget > 0) || width * height <= budget * state.threshold) {
    return;
  }
  // Sanitizing after the size check keeps the common per-load path cheap: only oversized images
  // pay for the URL parse.
  const sanitizedUrl = sanitizeUrl(image.url, state.includeUrlParams);
  if (!sanitizedUrl) {
    return;
  }
  // Deduping on the reported form also collapses variants of one image that differ only in their
  // query parameters (such as rotating signed URLs) into a single event.
  const url = sanitizedUrl.url;
  if (state.reported.has(url)) {
    return;
  }
  state.reported.add(url);
  state.observe.logEvent({
    name: 'expo-image.oversized',
    displayName: 'Oversized image loaded',
    severity: 'warn',
    body: `Image loaded at ${width}×${height}px is far larger than this device's screen (${screenWidth}×${screenHeight}pt @${pixelRatio}x). Constrain it with the maxWidth/maxHeight load options.`,
    attributes: {
      url,
      // True when sanitization changed the URL; WHATWG normalization alone does not count.
      urlSanitized: sanitizedUrl.sanitized,
      imageWidth: width,
      imageHeight: height,
      screenWidth,
      screenHeight,
      pixelRatio,
    },
  });
}

// Exported for testing purposes only.
export function reportLoadFailure(state: IntegrationState, failure: ImageLoadFailure): void {
  const sanitizedUrl = sanitizeUrl(failure.url, state.includeUrlParams);
  if (!sanitizedUrl) {
    return;
  }
  const key = `${failure.code} ${sanitizedUrl.url}`;
  if (state.failures.has(key)) {
    return;
  }
  state.failures.add(key);
  let message = `${failure.code}: Could not load the image at ${sanitizedUrl.url}`;
  if (failure.httpStatus != null) {
    message += ` (HTTP ${failure.httpStatus})`;
  } else if (failure.detail) {
    message += ` (${failure.detail})`;
  }
  state.observe.reportError({ type: 'image.error', message, code: failure.code });
}

// Exported for testing purposes only.
export function handleImageLoaded(
  state: IntegrationState,
  image: { url: string; width: number; height: number },
  report = reportIfOversized
): void {
  const screen = Dimensions.get('screen');
  report(state, {
    ...image,
    screenWidth: screen.width,
    screenHeight: screen.height,
    pixelRatio: PixelRatio.get(),
  });
}

// Exported for testing purposes only.
export function setup(
  imageModule: Pick<ImageNativeModule, 'addListener'>,
  { config, observe }: ObserveIntegrationContext<ExpoImageIntegrationConfig>,
  handle = handleImageLoaded
): () => void {
  const state: IntegrationState = {
    threshold: config.oversizeThreshold ?? DEFAULT_OVERSIZE_THRESHOLD,
    includeUrlParams: config.includeUrlParams ?? false,
    reported: new Set<string>(),
    failures: new Set<string>(),
    observe,
  };
  const loaded = imageModule.addListener('imageLoaded', (image) => handle(state, image));
  // The native module sends `imageLoadFailed` only while a listener is attached.
  const failed = config.reportErrors
    ? imageModule.addListener('imageLoadFailed', (failure) => reportLoadFailure(state, failure))
    : null;
  return () => {
    loaded.remove();
    failed?.remove();
  };
}

/**
 * Registers the expo-image integration with Expo Observe. Idempotent.
 */
export function initObserveIntegrationIfNeeded(): void {
  if (registered) {
    return;
  }
  registered = true;
  const imageModule = requireOptionalNativeModule<ImageNativeModule>('ExpoImage');
  if (!imageModule) {
    return;
  }
  registerObserveIntegration<ExpoImageIntegrationConfig>({
    name: 'expo-image',
    setup: (context) => setup(imageModule, context),
  });
}
