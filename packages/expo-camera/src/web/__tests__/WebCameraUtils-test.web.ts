/**
 * @jest-environment jsdom
 */
import {
  capture,
  getIdealConstraints,
  hasValidConstraints,
  parsePictureSize,
  syncTrackCapabilities,
} from '../WebCameraUtils';

describe(parsePictureSize, () => {
  it('parses WxH strings into ideal dimension constraints', () => {
    expect(parsePictureSize('1920x1080')).toEqual({
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    });
    expect(parsePictureSize(' 3840X2160 ')).toEqual({
      width: { ideal: 3840 },
      height: { ideal: 2160 },
    });
  });

  it('returns null for missing or invalid sizes', () => {
    expect(parsePictureSize(undefined)).toBeNull();
    expect(parsePictureSize('0x1080')).toBeNull();
    expect(parsePictureSize('1080p')).toBeNull();
  });
});

describe(getIdealConstraints, () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getSupportedConstraints: () => ({ facingMode: true, width: true, height: true }),
      },
    });
  });

  it('includes width and height when provided alongside camera type', () => {
    expect(hasValidConstraints('back', { ideal: 1920 }, { ideal: 1080 })).toBe(true);
    expect(hasValidConstraints(undefined, undefined, undefined)).toBe(false);

    const constraints = getIdealConstraints('back', { ideal: 1920 }, { ideal: 1080 });
    expect(constraints).toEqual({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });
  });
});

describe(syncTrackCapabilities, () => {
  it('applies the requested size again with the camera settings', async () => {
    const applyConstraints = jest.fn().mockResolvedValue(undefined);
    const track = { getCapabilities: () => ({ zoom: { min: 1, max: 5 } }), applyConstraints };
    const stream = { getVideoTracks: () => [track] } as unknown as MediaStream;

    await syncTrackCapabilities(
      'back',
      stream,
      { zoom: 0.5 },
      { width: { ideal: 1280 }, height: { ideal: 720 } }
    );

    // `applyConstraints` replaces the size constraints; Firefox falls back to 640x480 without them.
    expect(applyConstraints).toHaveBeenCalledWith({
      width: { ideal: 1280 },
      height: { ideal: 720 },
      advanced: [{ zoom: 3 }],
    });
  });
});

describe(capture, () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports the size of the drawn frame, not the track settings', () => {
    const drawImage = jest.fn();
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ drawImage, setTransform: jest.fn() } as unknown as RenderingContext);
    jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,');
    // A portrait frame on a phone, whose track settings are landscape and of another size.
    const video = document.createElement('video');
    Object.defineProperty(video, 'videoWidth', { value: 480 });
    Object.defineProperty(video, 'videoHeight', { value: 640 });
    const settings = { width: 1920, height: 1080 };

    expect(capture(video, settings, { imageType: 'jpg' })).toMatchObject({
      width: 480,
      height: 640,
    });
    expect(drawImage).toHaveBeenLastCalledWith(video, 0, 0, 480, 640);
    expect(capture(video, settings, { imageType: 'jpg', scale: 0.5 })).toMatchObject({
      width: 240,
      height: 320,
    });
  });

  it('reports the whole pixels of the encoded image for a fractional scale', () => {
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({
        drawImage: jest.fn(),
        setTransform: jest.fn(),
      } as unknown as RenderingContext);
    jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,');
    const video = document.createElement('video');
    Object.defineProperty(video, 'videoWidth', { value: 1921 });
    Object.defineProperty(video, 'videoHeight', { value: 1081 });

    expect(capture(video, {}, { imageType: 'jpg', scale: 0.5 })).toMatchObject({
      width: 960,
      height: 540,
    });
  });
});
