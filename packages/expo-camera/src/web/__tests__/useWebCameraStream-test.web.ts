/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react-native';

import * as Utils from '../WebCameraUtils';
import { useWebCameraStream } from '../useWebCameraStream';

jest.mock('../WebCameraUtils', () => ({
  ...jest.requireActual('../WebCameraUtils'),
  getPreferredStreamDevice: jest.fn(),
  syncTrackCapabilities: jest.fn(),
  stopMediaStream: jest.fn(),
  setVideoSource: jest.fn(),
}));

function createStream(id = 'stream-1'): MediaStream {
  return {
    id,
    getTracks: () => [{ getSettings: () => ({ deviceId: id, facingMode: 'user' }) }],
  } as unknown as MediaStream;
}

function createVideo(readyState: number, videoWidth = 640): HTMLVideoElement {
  const video = document.createElement('video');
  Object.defineProperty(video, 'readyState', { value: readyState, configurable: true });
  Object.defineProperty(video, 'videoWidth', { value: videoWidth, configurable: true });
  return video;
}

function setReadyState(video: HTMLVideoElement, readyState: number) {
  Object.defineProperty(video, 'readyState', { value: readyState, configurable: true });
}

async function renderCameraStream(video: HTMLVideoElement) {
  const onCameraReady = jest.fn();
  const onMountError = jest.fn();
  const ref = { current: video };
  const hook = await renderHook(() =>
    useWebCameraStream(ref, 'front', {}, { onCameraReady, onMountError })
  );
  // Wait for `getPreferredStreamDevice` to settle and the stream effect to run.
  await waitFor(() => {
    const hasStream = jest
      .mocked(Utils.setVideoSource)
      .mock.calls.some(([element, stream]) => element === video && stream !== null);
    expect(hasStream || onMountError.mock.calls.length > 0).toBe(true);
  });
  return { ...hook, onCameraReady, onMountError };
}

describe(useWebCameraStream, () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(Utils.getPreferredStreamDevice).mockResolvedValue(createStream());
  });

  it('does not report the camera as ready before the video has a frame', async () => {
    const video = createVideo(HTMLMediaElement.HAVE_NOTHING, 0);
    const { onCameraReady } = await renderCameraStream(video);

    expect(Utils.setVideoSource).toHaveBeenCalledWith(video, expect.anything());
    expect(onCameraReady).not.toHaveBeenCalled();
  });

  it('reports the camera as ready once the video has a frame to capture', async () => {
    const video = createVideo(HTMLMediaElement.HAVE_NOTHING, 0);
    const { onCameraReady } = await renderCameraStream(video);

    // Some browsers (WebKit) keep a live stream at HAVE_FUTURE_DATA and never settle on HAVE_ENOUGH_DATA.
    setReadyState(video, HTMLMediaElement.HAVE_FUTURE_DATA);
    Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true });
    await act(async () => {
      video.dispatchEvent(new Event('canplay'));
    });

    expect(onCameraReady).toHaveBeenCalledTimes(1);
  });

  it('reports the camera as ready right away if the video is already capturable', async () => {
    const video = createVideo(HTMLMediaElement.HAVE_ENOUGH_DATA);
    const { onCameraReady } = await renderCameraStream(video);

    expect(onCameraReady).toHaveBeenCalledTimes(1);
  });

  it('does not report the camera as ready when the stream cannot be obtained', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.mocked(Utils.getPreferredStreamDevice).mockRejectedValue(new Error('NotAllowedError'));
    const video = createVideo(HTMLMediaElement.HAVE_ENOUGH_DATA);
    const { onCameraReady, onMountError } = await renderCameraStream(video);

    expect(onMountError).toHaveBeenCalledTimes(1);
    expect(onCameraReady).not.toHaveBeenCalled();
  });

  it('requests 1920x1080 ideal constraints by default and respects pictureSize', async () => {
    const video = createVideo(HTMLMediaElement.HAVE_ENOUGH_DATA);
    await renderCameraStream(video);

    expect(Utils.getPreferredStreamDevice).toHaveBeenCalledWith(
      'front',
      { ideal: 1920 },
      { ideal: 1080 }
    );

    jest.clearAllMocks();
    let trackSize = { width: 3840, height: 2160 };
    const applyConstraints = jest.fn(async ({ width, height }) => {
      trackSize = { width: width.ideal, height: height.ideal };
    });
    jest.mocked(Utils.getPreferredStreamDevice).mockResolvedValue({
      id: 'stream-2',
      getTracks: () => [
        { getSettings: () => ({ deviceId: 'stream-2', facingMode: 'user', ...trackSize }) },
      ],
      getVideoTracks: () => [{ applyConstraints }],
    } as unknown as MediaStream);

    const ref = { current: video };
    const { rerender, result } = await renderHook(
      ({ pictureSize }: { pictureSize?: string }) =>
        useWebCameraStream(ref, 'back', { pictureSize }, {}),
      { initialProps: { pictureSize: '3840x2160' } }
    );

    await waitFor(() => {
      expect(Utils.getPreferredStreamDevice).toHaveBeenCalledWith(
        'back',
        { ideal: 3840 },
        { ideal: 2160 }
      );
    });

    await rerender({ pictureSize: '1280x720' });

    expect(applyConstraints).toHaveBeenCalledWith({
      width: { ideal: 1280 },
      height: { ideal: 720 },
    });
    await waitFor(() => {
      expect(result.current.mediaTrackSettings).toMatchObject({ width: 1280, height: 720 });
    });
  });

  it('applies a pictureSize that changes while the stream is pending', async () => {
    const applyConstraints = jest.fn().mockResolvedValue(undefined);
    const track = { applyConstraints, getSettings: () => ({ deviceId: 'stream-3' }) };
    let resolveStream!: (stream: MediaStream) => void;
    jest.mocked(Utils.getPreferredStreamDevice).mockReturnValue(
      new Promise((resolve) => {
        resolveStream = resolve;
      })
    );

    const ref = { current: createVideo(HTMLMediaElement.HAVE_ENOUGH_DATA) };
    const { rerender } = await renderHook(
      ({ pictureSize }: { pictureSize?: string }) =>
        useWebCameraStream(ref, 'back', { pictureSize }, {}),
      { initialProps: { pictureSize: '3840x2160' } }
    );
    await rerender({ pictureSize: '1280x720' });
    expect(applyConstraints).not.toHaveBeenCalled();

    await act(async () => {
      resolveStream({
        id: 'stream-3',
        getTracks: () => [track],
        getVideoTracks: () => [track],
      } as unknown as MediaStream);
    });

    await waitFor(() => {
      expect(applyConstraints).toHaveBeenCalledWith({
        width: { ideal: 1280 },
        height: { ideal: 720 },
      });
    });
  });

  // `applyConstraints` replaces every constraint of the track. Firefox falls back to 640x480 when a
  // camera-setting change drops the size.
  it('applies the camera settings again after a size change and keeps the size when a setting changes', async () => {
    const applyConstraints = jest.fn().mockResolvedValue(undefined);
    const track = { applyConstraints, getSettings: () => ({ deviceId: 'stream-4' }) };
    const stream = {
      id: 'stream-4',
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream;
    jest.mocked(Utils.getPreferredStreamDevice).mockResolvedValue(stream);

    const ref = { current: createVideo(HTMLMediaElement.HAVE_ENOUGH_DATA) };
    const { rerender } = await renderHook(
      ({ pictureSize, zoom }: { pictureSize: string; zoom: number }) =>
        useWebCameraStream(ref, 'back', { pictureSize, zoom }, {}),
      { initialProps: { pictureSize: '1920x1080', zoom: 0 } }
    );
    await waitFor(() => {
      expect(Utils.setVideoSource).toHaveBeenCalledWith(ref.current, stream);
    });

    await rerender({ pictureSize: '1280x720', zoom: 0 });
    // The size alone: Chromium would leave the size unchanged in a call with a camera setting.
    expect(applyConstraints).toHaveBeenLastCalledWith({
      width: { ideal: 1280 },
      height: { ideal: 720 },
    });
    await waitFor(() => {
      expect(Utils.syncTrackCapabilities).toHaveBeenLastCalledWith(
        'back',
        stream,
        expect.objectContaining({ zoom: 0 }),
        { width: { ideal: 1280 }, height: { ideal: 720 } }
      );
    });

    await rerender({ pictureSize: '1280x720', zoom: 0.5 });
    expect(Utils.syncTrackCapabilities).toHaveBeenLastCalledWith(
      'back',
      stream,
      { zoom: 0.5 },
      { width: { ideal: 1280 }, height: { ideal: 720 } }
    );
  });

  it('applies the size the stream opened with again when pictureSize changes back while a size change is pending', async () => {
    const pending: (() => void)[] = [];
    const applyConstraints = jest.fn(
      () => new Promise<void>((resolve) => pending.push(() => resolve()))
    );
    const track = { applyConstraints, getSettings: () => ({ deviceId: 'stream-5' }) };
    const stream = {
      id: 'stream-5',
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream;
    jest.mocked(Utils.getPreferredStreamDevice).mockResolvedValue(stream);

    const ref = { current: createVideo(HTMLMediaElement.HAVE_ENOUGH_DATA) };
    const { rerender } = await renderHook(
      ({ pictureSize }: { pictureSize?: string }) =>
        useWebCameraStream(ref, 'back', { pictureSize }, {}),
      { initialProps: {} as { pictureSize?: string } }
    );
    await waitFor(() => {
      expect(Utils.setVideoSource).toHaveBeenCalledWith(ref.current, stream);
    });

    await rerender({ pictureSize: '1280x720' });
    await rerender({ pictureSize: undefined });

    expect(applyConstraints).toHaveBeenLastCalledWith({
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    });
    await act(async () => {
      for (const resolve of pending) resolve();
    });
    expect(Utils.syncTrackCapabilities).toHaveBeenLastCalledWith(
      'back',
      stream,
      expect.anything(),
      { width: { ideal: 1920 }, height: { ideal: 1080 } }
    );
  });
});

describe(Utils.isVideoReadyForCapture, () => {
  it('requires a decoded frame with known dimensions', () => {
    expect(Utils.isVideoReadyForCapture(createVideo(HTMLMediaElement.HAVE_METADATA))).toBe(false);
    expect(Utils.isVideoReadyForCapture(createVideo(HTMLMediaElement.HAVE_CURRENT_DATA, 0))).toBe(
      false
    );
    expect(Utils.isVideoReadyForCapture(createVideo(HTMLMediaElement.HAVE_CURRENT_DATA))).toBe(
      true
    );
    expect(Utils.isVideoReadyForCapture(createVideo(HTMLMediaElement.HAVE_ENOUGH_DATA))).toBe(true);
  });
});
