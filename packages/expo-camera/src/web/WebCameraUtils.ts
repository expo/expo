import type {
  CameraType,
  CameraCapturedPicture,
  ImageSize,
  ImageType,
  WebCameraSettings,
  CameraPictureOptions,
} from '../Camera.types';
/* eslint-env browser */
import * as CapabilityUtils from './WebCapabilityUtils';
import { CameraTypeToFacingMode, ImageTypeFormat, MinimumConstraints } from './WebConstants';
import { requestUserMediaAsync } from './WebUserMediaManager';

interface ConstrainLongRange {
  max?: number;
  min?: number;
  exact?: number;
  ideal?: number;
}

export function getImageSize(videoWidth: number, videoHeight: number, scale: number): ImageSize {
  const width = videoWidth * scale;
  const ratio = videoWidth / width;
  const height = videoHeight / ratio;

  return {
    width,
    height,
  };
}

export function toDataURL(
  canvas: HTMLCanvasElement,
  imageType: ImageType,
  quality: number
): string {
  const format = ImageTypeFormat[imageType];
  if (imageType === 'jpg') {
    return canvas.toDataURL(format, quality);
  } else {
    return canvas.toDataURL(format);
  }
}

export function hasValidConstraints(
  preferredCameraType?: CameraType,
  width?: number | ConstrainLongRange,
  height?: number | ConstrainLongRange
): boolean {
  return preferredCameraType !== undefined && width !== undefined && height !== undefined;
}

function ensureCameraPictureOptions(config: CameraPictureOptions): CameraPictureOptions {
  return {
    ...config,
    scale: config.scale ?? 1,
    imageType: config.imageType ?? 'png',
    isImageMirror: config.isImageMirror ?? false,
  };
}

const DEFAULT_QUALITY = 0.92;

/**
 * Whether the video has a decoded frame that can be drawn to a canvas.
 * Live streams may never reach `HAVE_ENOUGH_DATA` in some browsers (WebKit stays at `HAVE_FUTURE_DATA`),
 * so a current frame with known dimensions is all that is required to capture a picture.
 */
export function isVideoReadyForCapture(video: HTMLVideoElement): boolean {
  return video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0;
}

export function captureImageContext(
  video: HTMLVideoElement,
  { scale = 1, isImageMirror = false }: Pick<CameraPictureOptions, 'scale' | 'isImageMirror'>
): HTMLCanvasElement {
  const { videoWidth, videoHeight } = video;
  const { width, height } = getImageSize(videoWidth, videoHeight, scale!);

  // Build the canvas size and draw the camera image to the context from video
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false });

  if (!context) {
    // Should never be called
    throw new Error('Context is not defined');
  }
  // sharp image details
  // context.imageSmoothingEnabled = false;

  // Flip horizontally (as css transform: rotateY(180deg))
  if (isImageMirror) {
    context.setTransform(-1, 0, 0, 1, canvas.width, 0);
  }

  context.drawImage(video, 0, 0, width, height);

  return canvas;
}

export function captureImage(
  video: HTMLVideoElement,
  pictureOptions: CameraPictureOptions
): string {
  const config = ensureCameraPictureOptions(pictureOptions);
  const canvas = captureImageContext(video, config);
  const { imageType, quality = DEFAULT_QUALITY } = config;
  return toDataURL(canvas, imageType!, quality);
}

function getSupportedConstraints(): MediaTrackSupportedConstraints | null {
  if (navigator.mediaDevices && navigator.mediaDevices.getSupportedConstraints) {
    return navigator.mediaDevices.getSupportedConstraints();
  }
  return null;
}

export function getIdealConstraints(
  preferredCameraType: CameraType,
  width?: number | ConstrainLongRange,
  height?: number | ConstrainLongRange
): MediaStreamConstraints {
  const preferredConstraints: MediaStreamConstraints = {
    audio: false,
    video: {},
  };

  if (hasValidConstraints(preferredCameraType, width, height)) {
    return MinimumConstraints;
  }

  const supports = getSupportedConstraints();
  // TODO(Bacon): Test this
  if (!supports || !supports.facingMode || !supports.width || !supports.height) {
    return MinimumConstraints;
  }
  const types = ['front', 'back'];
  if (preferredCameraType && types.includes(preferredCameraType)) {
    const facingMode = CameraTypeToFacingMode[preferredCameraType];
    if (isWebKit()) {
      const key = facingMode === 'user' ? 'exact' : 'ideal';
      (preferredConstraints.video as MediaTrackConstraints).facingMode = {
        [key]: facingMode,
      };
    } else {
      (preferredConstraints.video as MediaTrackConstraints).facingMode = {
        ideal: CameraTypeToFacingMode[preferredCameraType],
      };
    }
  }

  if (isMediaTrackConstraints(preferredConstraints.video)) {
    preferredConstraints.video.width = width;
    preferredConstraints.video.height = height;
  }

  return preferredConstraints;
}

function isMediaTrackConstraints(input: any): input is MediaTrackConstraints {
  return input && typeof input.video !== 'boolean';
}

/**
 * Invoke getStreamDevice a second time with the opposing camera type if the preferred type cannot be retrieved.
 *
 * @param preferredCameraType
 * @param preferredWidth
 * @param preferredHeight
 */
export async function getPreferredStreamDevice(
  preferredCameraType: CameraType,
  preferredWidth?: number | ConstrainLongRange,
  preferredHeight?: number | ConstrainLongRange
): Promise<MediaStream> {
  try {
    return await getStreamDevice(preferredCameraType, preferredWidth, preferredHeight);
  } catch (error) {
    // A hack on desktop browsers to ensure any camera is used.
    // eslint-disable-next-line no-undef
    if (error instanceof OverconstrainedError && error.constraint === 'facingMode') {
      const nextCameraType = preferredCameraType === 'back' ? 'front' : 'back';
      return await getStreamDevice(nextCameraType, preferredWidth, preferredHeight);
    }
    throw error;
  }
}

export async function getStreamDevice(
  preferredCameraType: CameraType,
  preferredWidth?: number | ConstrainLongRange,
  preferredHeight?: number | ConstrainLongRange
): Promise<MediaStream> {
  const constraints = getIdealConstraints(preferredCameraType, preferredWidth, preferredHeight);
  return requestUserMediaAsync(constraints);
}

export function isWebKit(): boolean {
  return /WebKit/.test(navigator.userAgent) && !/Edg/.test(navigator.userAgent);
}

export function compareStreams(a: MediaStream | null, b: MediaStream | null): boolean {
  const settingsA = a?.getTracks()[0]?.getSettings();
  const settingsB = b?.getTracks()[0]?.getSettings();

  if (!settingsA || !settingsB) {
    return false;
  }

  return settingsA.deviceId === settingsB.deviceId;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  imageType: ImageType,
  quality: number
): Promise<Blob | null> {
  if (typeof canvas.toBlob !== 'function') {
    return Promise.resolve(null);
  }
  const format = ImageTypeFormat[imageType];
  return new Promise((resolve) => {
    if (imageType === 'jpg') {
      canvas.toBlob((blob) => resolve(blob), format, quality);
    } else {
      canvas.toBlob((blob) => resolve(blob), format);
    }
  });
}

function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read captured photo as a data URL.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read captured photo.'));
    reader.readAsDataURL(blob);
  });
}

type VideoSize = Pick<HTMLVideoElement, 'videoWidth' | 'videoHeight'>;

/**
 * The largest photo size that has the aspect ratio of the video. The width and the height ranges
 * of the capabilities are independent, and the sensor can be rotated against the video.
 * `undefined` when the camera reports no photo sizes or offers no photo larger than the video frame:
 * some cameras report only the size of the video (the FaceTime HD camera in Chrome on macOS) and
 * return a photo with another field of view, so the video frame is the better picture.
 */
function getPhotoSettings(
  capabilities: PhotoCapabilities | null,
  { videoWidth, videoHeight }: VideoSize
): PhotoSettings | undefined {
  const maxWidth = capabilities?.imageWidth?.max;
  const maxHeight = capabilities?.imageHeight?.max;
  if (
    typeof maxWidth !== 'number' ||
    maxWidth <= 0 ||
    typeof maxHeight !== 'number' ||
    maxHeight <= 0 ||
    videoWidth <= 0 ||
    videoHeight <= 0
  ) {
    return undefined;
  }

  const ratio = Math.max(videoWidth, videoHeight) / Math.min(videoWidth, videoHeight);
  const isLandscape = maxWidth >= maxHeight;
  const maxLongSide = isLandscape ? maxWidth : maxHeight;
  const maxShortSide = isLandscape ? maxHeight : maxWidth;
  const longSide = Math.min(maxLongSide, Math.round(maxShortSide * ratio));
  const shortSide = Math.round(longSide / ratio);
  if (longSide * shortSide <= videoWidth * videoHeight) {
    return undefined;
  }
  return isLandscape
    ? { imageWidth: longSide, imageHeight: shortSide }
    : { imageWidth: shortSide, imageHeight: longSide };
}

// How far the aspect ratio of a photo may differ from the video's before the video frame is used instead.
const ASPECT_RATIO_TOLERANCE = 0.02;

function hasAspectRatioOfVideo(
  width: number,
  height: number,
  { videoWidth, videoHeight }: VideoSize
): boolean {
  if (width <= 0 || height <= 0 || videoWidth <= 0 || videoHeight <= 0) {
    return false;
  }
  return Math.abs(width / height / (videoWidth / videoHeight) - 1) <= ASPECT_RATIO_TOLERANCE;
}

const tracksWithoutTakePhoto = new WeakSet<MediaStreamTrack>();

function getLiveVideoTrack(video: HTMLVideoElement): MediaStreamTrack | null {
  const stream = video.srcObject as MediaStream | null;
  const track = typeof stream?.getVideoTracks === 'function' ? stream.getVideoTracks()[0] : null;
  return track?.readyState === 'live' ? track : null;
}

async function takePhotoWithImageCapture(
  videoSize: VideoSize,
  track: MediaStreamTrack
): Promise<Blob | null> {
  const imageCapture = new ImageCapture(track);
  if (typeof imageCapture.getPhotoCapabilities !== 'function') {
    return null;
  }
  const capabilities = await imageCapture.getPhotoCapabilities().catch(() => null);
  const photoSettings = getPhotoSettings(capabilities, videoSize);
  if (!photoSettings) {
    return null;
  }

  try {
    return await imageCapture.takePhoto(photoSettings);
  } catch {
    // Some camera drivers reject explicit photo dimensions; retry with driver defaults.
  }

  try {
    return await imageCapture.takePhoto();
  } catch (error) {
    tracksWithoutTakePhoto.add(track);
    throw error;
  }
}

async function captureWithImageCapture(
  video: HTMLVideoElement,
  settings: MediaTrackSettings,
  quality: number | undefined,
  omitBase64: boolean
): Promise<CameraCapturedPicture | null> {
  if (typeof ImageCapture !== 'function' || typeof createImageBitmap !== 'function') {
    return null;
  }
  const track = getLiveVideoTrack(video);
  if (!track || tracksWithoutTakePhoto.has(track)) {
    return null;
  }
  // The size of this camera's video. The camera can be switched while the photo is taken, and the
  // video then shows the other camera.
  const videoSize = { videoWidth: video.videoWidth, videoHeight: video.videoHeight };
  const photo = await takePhotoWithImageCapture(videoSize, track);
  if (!photo) {
    return null;
  }

  const useBlobUrl = omitBase64 && typeof URL?.createObjectURL === 'function';
  const bitmap = await createImageBitmap(photo);
  try {
    const { width, height } = bitmap;
    if (!hasAspectRatioOfVideo(width, height, videoSize)) {
      // The photo shows another field of view than the preview (a square photo for a 4:3 video).
      tracksWithoutTakePhoto.add(track);
      return null;
    }
    if (width * height <= videoSize.videoWidth * videoSize.videoHeight) {
      // No larger than the video frame, e.g. the driver's default size after it rejected the requested
      // one: the video frame is at least as large and costs no photo.
      tracksWithoutTakePhoto.add(track);
      return null;
    }
    let uri: string;
    if (photo.type !== ImageTypeFormat.jpg || (quality !== undefined && quality < 1)) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) {
        throw new Error('Context is not defined');
      }
      context.drawImage(bitmap, 0, 0);
      const blob = useBlobUrl ? await canvasToBlob(canvas, 'jpg', quality ?? 1) : null;
      uri = blob ? URL.createObjectURL(blob) : toDataURL(canvas, 'jpg', quality ?? 1);
    } else {
      uri = useBlobUrl ? URL.createObjectURL(photo) : await blobToDataURL(photo);
    }
    const capturedPicture: CameraCapturedPicture = {
      uri,
      width,
      height,
      format: 'jpg',
      exif: settings,
    };
    if (!omitBase64) {
      capturedPicture.base64 = uri;
    }
    return capturedPicture;
  } finally {
    bitmap.close();
  }
}

export function capture(
  video: HTMLVideoElement,
  settings: MediaTrackSettings,
  config: CameraPictureOptions
): CameraCapturedPicture {
  const options = ensureCameraPictureOptions(config);
  const canvas = captureImageContext(video, options);
  const base64 = toDataURL(canvas, options.imageType!, options.quality ?? DEFAULT_QUALITY);
  // The size of the encoded image: a canvas has whole pixels, `videoWidth * scale` may have none.
  const { width, height } = canvas;

  const capturedPicture: CameraCapturedPicture = {
    uri: base64,
    base64,
    width,
    height,
    format: options.imageType ?? 'png',
    exif: settings,
  };

  config.onPictureSaved?.(capturedPicture);
  return capturedPicture;
}

export async function captureAsync(
  video: HTMLVideoElement,
  settings: MediaTrackSettings,
  config: CameraPictureOptions
): Promise<CameraCapturedPicture> {
  const canUseImageCapture =
    config.imageType === 'jpg' && !config.isImageMirror && (config.scale ?? 1) === 1;

  if (canUseImageCapture) {
    let capturedPicture: CameraCapturedPicture | null = null;
    try {
      capturedPicture = await captureWithImageCapture(
        video,
        settings,
        config.quality,
        config.base64 === false
      );
    } catch {
      // Fall back to capturing the current video frame onto a canvas.
    }
    if (capturedPicture) {
      config.onPictureSaved?.(capturedPicture);
      return capturedPicture;
    }
  }

  if (config.base64 === false) {
    const options = ensureCameraPictureOptions(config);
    const canvas = captureImageContext(video, options);
    const quality = options.quality ?? DEFAULT_QUALITY;
    // Without object URLs the picture is a data URI, still without `base64`.
    const blob =
      typeof URL?.createObjectURL === 'function'
        ? await canvasToBlob(canvas, options.imageType!, quality)
        : null;
    const capturedPicture: CameraCapturedPicture = {
      uri: blob ? URL.createObjectURL(blob) : toDataURL(canvas, options.imageType!, quality),
      width: canvas.width,
      height: canvas.height,
      format: options.imageType ?? 'png',
      exif: settings,
    };
    config.onPictureSaved?.(capturedPicture);
    return capturedPicture;
  }

  return capture(video, settings, config);
}

export async function syncTrackCapabilities(
  cameraType: CameraType,
  stream: MediaStream | null,
  settings: WebCameraSettings = {}
): Promise<void> {
  if (stream?.getVideoTracks) {
    await Promise.all(
      stream.getVideoTracks().map((track) => onCapabilitiesReady(cameraType, track, settings))
    );
  }
}

// https://developer.mozilla.org/en-US/docs/Web/API/MediaTrackConstraints
async function onCapabilitiesReady(
  cameraType: CameraType,
  track: MediaStreamTrack,
  settings: WebCameraSettings = {}
): Promise<void> {
  if (typeof track.getCapabilities !== 'function') {
    return;
  }

  const capabilities = track.getCapabilities();

  // Create an empty object because if you set a constraint that isn't available an error will be thrown.
  const constraints: MediaTrackConstraintSet = {};

  // TODO(Bacon): Add `pointsOfInterest` support
  const clampedValues = [
    'exposureCompensation',
    'colorTemperature',
    'iso',
    'brightness',
    'contrast',
    'saturation',
    'sharpness',
    'focusDistance',
    'zoom',
  ] as const;

  for (const property of clampedValues) {
    if (capabilities[property]) {
      constraints[property] = convertNormalizedSetting(capabilities[property], settings[property]);
    }
  }

  function validatedInternalConstrainedValue<IConvertedType>(
    constraintKey: keyof MediaTrackCapabilities,
    settingsKey: keyof WebCameraSettings,
    converter: (settingValue: any) => IConvertedType
  ) {
    const convertedSetting = converter(settings[settingsKey]);
    return validatedConstrainedValue({
      constraintKey,
      settingsKey,
      convertedSetting,
      capabilities,
      settings,
      cameraType,
    });
  }

  if (capabilities.focusMode && settings.autoFocus !== undefined) {
    constraints.focusMode = validatedInternalConstrainedValue<MediaTrackConstraintSet['focusMode']>(
      'focusMode',
      'autoFocus',
      CapabilityUtils.convertAutoFocusJSONToNative
    );
  }

  if (capabilities.torch && settings.flashMode !== undefined) {
    constraints.torch = validatedInternalConstrainedValue<MediaTrackConstraintSet['torch']>(
      'torch',
      'flashMode',
      CapabilityUtils.convertFlashModeJSONToNative
    );
  }

  if (capabilities.whiteBalanceMode && settings.whiteBalance !== undefined) {
    constraints.whiteBalanceMode = validatedInternalConstrainedValue<
      MediaTrackConstraintSet['whiteBalanceMode']
    >('whiteBalanceMode', 'whiteBalance', CapabilityUtils.convertWhiteBalanceJSONToNative);
  }

  try {
    await track.applyConstraints({ advanced: [constraints] });
  } catch (error) {
    if (__DEV__) console.warn('Failed to apply constraints', error);
  }
}

export function stopMediaStream(stream: MediaStream | null) {
  if (!stream) {
    return;
  }
  stream.getAudioTracks().forEach((track) => track.stop());
  stream.getVideoTracks().forEach((track) => track.stop());
}

export function setVideoSource(video: HTMLVideoElement, stream: MediaStream | null): void {
  video.srcObject = stream;
}

export function isCapabilityAvailable(
  video: HTMLVideoElement,
  keyName: keyof MediaTrackCapabilities
): boolean {
  const stream = video.srcObject;

  if (stream instanceof MediaStream) {
    const capability = stream.getVideoTracks()[0]?.getCapabilities()[keyName];
    return !!capability;
  }

  return false;
}

function convertNormalizedSetting(range: MediaSettingsRange, value?: number): number | undefined {
  if (!value) {
    return;
  }
  // TODO(@kitten): Handle undefined values / normalize explicitly
  // convert the normalized incoming setting to the native camera zoom range
  const converted = convertRange(value, [range.min!, range.max!]);
  // clamp value so we don't get an error
  return Math.min(range.max!, Math.max(range.min!, converted));
}

function convertRange(value: number, r2: [number, number], r1: [number, number] = [0, 1]): number {
  return ((value - r1[0]) * (r2[1] - r2[0])) / (r1[1] - r1[0]) + r2[0];
}

function validatedConstrainedValue<T>(props: {
  constraintKey: keyof MediaTrackCapabilities;
  settingsKey: keyof WebCameraSettings;
  convertedSetting: T;
  capabilities: MediaTrackCapabilities;
  settings: WebCameraSettings;
  cameraType: string;
}): T | undefined {
  const { constraintKey, settingsKey, convertedSetting, capabilities, settings, cameraType } =
    props;
  const setting = settings[settingsKey];
  if (
    Array.isArray(capabilities[constraintKey]) &&
    convertedSetting &&
    !capabilities[constraintKey].includes(convertedSetting)
  ) {
    if (__DEV__) {
      // Only warn in dev mode.
      console.warn(
        ` { ${settingsKey}: "${setting}" } (converted to "${convertedSetting}" in the browser) is not supported for camera type "${cameraType}" in your browser. Using the default value instead.`
      );
    }
    return undefined;
  }
  return convertedSetting;
}
