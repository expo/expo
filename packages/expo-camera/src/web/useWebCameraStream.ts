/* eslint-env browser */
import * as React from 'react';

import type {
  CameraReadyListener,
  CameraType,
  MountErrorListener,
  WebCameraSettings,
} from '../Camera.types';
import * as Utils from './WebCameraUtils';
import { FacingModeToCameraType } from './WebConstants';

const DEFAULT_PICTURE_SIZE = {
  width: { ideal: 1920 },
  height: { ideal: 1080 },
};

const VALID_SETTINGS_KEYS = [
  'autoFocus',
  'flashMode',
  'exposureCompensation',
  'colorTemperature',
  'iso',
  'brightness',
  'contrast',
  'saturation',
  'sharpness',
  'focusDistance',
  'whiteBalance',
  'zoom',
] as const;

function useLoadedVideo(video: HTMLVideoElement | null, onLoaded: () => void) {
  React.useEffect(() => {
    if (video) {
      video.addEventListener('loadedmetadata', () => {
        // without this async block the constraints aren't properly applied to the camera,
        // this means that if you were to turn on the torch and swap to the front camera,
        // then swap back to the rear camera the torch setting wouldn't be applied.
        requestAnimationFrame(() => {
          onLoaded();
        });
      });
    }
  }, [video]);
}

export function useWebCameraStream(
  video: React.MutableRefObject<HTMLVideoElement | null>,
  preferredType: CameraType,
  settings: Record<string, any>,
  {
    onCameraReady,
    onMountError,
  }: { onCameraReady?: CameraReadyListener; onMountError?: MountErrorListener }
): {
  type: CameraType | null;
  mediaTrackSettings: MediaTrackSettings | null;
} {
  const isStartingCamera = React.useRef<boolean | null>(false);
  const activeStreams = React.useRef<MediaStream[]>([]);
  const preferredSize = React.useMemo(
    () => Utils.parsePictureSize(settings.pictureSize) ?? DEFAULT_PICTURE_SIZE,
    [settings.pictureSize]
  );
  const preferredSizeRef = React.useRef(preferredSize);
  preferredSizeRef.current = preferredSize;
  // The size last requested for each stream, set before the request settles.
  const requestedSizes = React.useRef(new WeakMap<MediaStream, typeof preferredSize>());
  const capabilities = React.useRef<WebCameraSettings>({
    autoFocus: 'continuous',
    flashMode: 'off',
    whiteBalance: 'continuous',
    zoom: 0,
  });
  const [stream, setStream] = React.useState<MediaStream | null>(null);
  const [settingsVersion, refreshSettings] = React.useReducer((version: number) => version + 1, 0);

  const mediaTrackSettings = React.useMemo(() => {
    return stream?.getTracks()[0]?.getSettings() ?? null;
  }, [stream, settingsVersion]);

  // The actual camera type - this can be different from the incoming camera type.
  const type = React.useMemo(() => {
    if (!mediaTrackSettings) {
      return null;
    }
    // On desktop no value will be returned, in this case we should assume the cameraType is 'front'
    const { facingMode = 'user' } = mediaTrackSettings;
    return FacingModeToCameraType[facingMode] ?? null;
  }, [mediaTrackSettings]);

  const getStreamDeviceAsync = React.useCallback(async (): Promise<MediaStream | null> => {
    try {
      const size = preferredSizeRef.current;
      const nextStream = await Utils.getPreferredStreamDevice(
        preferredType,
        size.width,
        size.height
      );
      requestedSizes.current.set(nextStream, size);
      return nextStream;
    } catch (nativeEvent: any) {
      if (__DEV__) {
        console.warn(`Error requesting UserMedia for type "${preferredType}":`, nativeEvent);
      }
      onMountError?.({ nativeEvent });
      return null;
    }
  }, [preferredType, onMountError]);

  const resumeAsync = React.useCallback(async (): Promise<boolean> => {
    const nextStream = await getStreamDeviceAsync();
    if (Utils.compareStreams(nextStream, stream)) {
      // Do nothing if the streams are the same.
      // This happens when the device only supports one camera (i.e. desktop) and the mode was toggled between front/back while already active.
      // Without this check there is a screen flash while the video switches.
      return false;
    }

    // Save a history of all active streams (usually 2+) so we can close them later.
    // Keeping them open makes swapping camera types much faster.
    if (!activeStreams.current.some((value) => value.id === nextStream?.id)) {
      activeStreams.current.push(nextStream!);
    }

    setStream(nextStream);
    return false;
  }, [getStreamDeviceAsync, setStream, stream, activeStreams.current]);

  React.useEffect(() => {
    // Restart the camera and guard concurrent actions.
    if (isStartingCamera.current) {
      return;
    }
    isStartingCamera.current = true;

    resumeAsync()
      .then((isStarting) => {
        isStartingCamera.current = isStarting;
      })
      .catch(() => {
        // ensure the camera can be started again.
        isStartingCamera.current = false;
      });
  }, [preferredType]);

  // Update the native camera with any custom capabilities.
  React.useEffect(() => {
    const changes: WebCameraSettings = {};

    for (const key of VALID_SETTINGS_KEYS) {
      if (key in settings) {
        const nextValue = settings[key];
        if (nextValue !== capabilities.current[key]) {
          changes[key] = nextValue;
        }
      }
    }

    const hasChanges = Object.keys(changes).length > 0;
    if (hasChanges) {
      Utils.syncTrackCapabilities(preferredType, stream, changes, preferredSizeRef.current);
    }

    capabilities.current = { ...capabilities.current, ...changes };
  }, [
    settings.autoFocus,
    settings.flashMode,
    settings.exposureCompensation,
    settings.colorTemperature,
    settings.iso,
    settings.brightness,
    settings.contrast,
    settings.saturation,
    settings.sharpness,
    settings.focusDistance,
    settings.whiteBalance,
    settings.zoom,
  ]);

  React.useEffect(() => {
    if (!stream || requestedSizes.current.get(stream) === preferredSize) {
      return;
    }
    const track = stream.getVideoTracks?.()[0];
    if (!track || typeof track.applyConstraints !== 'function') {
      return;
    }
    // Recorded before the request settles: a size that changes back while the request is pending is
    // requested again instead of being taken as applied.
    requestedSizes.current.set(stream, preferredSize);
    // The size alone: in Chromium a call that contains a camera setting (zoom, torch, focus) goes to
    // `ImageCapture` and leaves the size unchanged. `applyConstraints` replaces every constraint of the
    // track, so the camera settings are applied again afterwards, together with the new size.
    track.applyConstraints(preferredSize).then(
      () => {
        if (requestedSizes.current.get(stream) !== preferredSize) {
          // A newer size was requested meanwhile; its own request applies the camera settings.
          return;
        }
        refreshSettings();
        Utils.syncTrackCapabilities(preferredType, stream, capabilities.current, preferredSize);
      },
      (error) => {
        if (requestedSizes.current.get(stream) === preferredSize) {
          // Not applied: the same size can be requested again.
          requestedSizes.current.delete(stream);
        }
        if (__DEV__) console.warn('Failed to apply pictureSize constraints', error);
      }
    );
  }, [preferredSize, stream]);

  const onCameraReadyRef = React.useRef(onCameraReady);
  onCameraReadyRef.current = onCameraReady;

  React.useEffect(() => {
    // set or unset the video source.
    const element = video.current;
    if (!element) {
      return;
    }
    Utils.setVideoSource(element, stream);
    if (!stream) {
      return;
    }

    // Only report the camera as ready once the video has a frame to capture,
    // otherwise `takePictureAsync` would throw `ERR_CAMERA_NOT_READY`.
    const readyEvents = ['loadeddata', 'canplay', 'canplaythrough', 'playing'] as const;
    const onVideoReady = () => {
      if (!Utils.isVideoReadyForCapture(element)) {
        return;
      }
      removeListeners();
      onCameraReadyRef.current?.();
    };
    const removeListeners = () => {
      for (const event of readyEvents) {
        element.removeEventListener(event, onVideoReady);
      }
    };
    for (const event of readyEvents) {
      element.addEventListener(event, onVideoReady);
    }
    onVideoReady();
    return removeListeners;
  }, [video.current, stream]);

  React.useEffect(() => {
    return () => {
      // Clean up on dismount, this is important for making sure the camera light goes off when the component is removed.
      for (const stream of activeStreams.current) {
        // Close all open streams.
        Utils.stopMediaStream(stream);
      }
      if (video.current) {
        // Invalidate the video source.
        Utils.setVideoSource(video.current, stream);
      }
    };
  }, []);

  // Update props when the video loads.
  useLoadedVideo(video.current, () => {
    Utils.syncTrackCapabilities(
      preferredType,
      stream,
      capabilities.current,
      preferredSizeRef.current
    );
  });

  return {
    type,
    mediaTrackSettings,
  };
}
