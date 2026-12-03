/**
 * @jest-environment jsdom
 */
import type { CameraPictureOptions } from '../../Camera.types';
import { captureAsync } from '../WebCameraUtils';

const photoCapabilities = {
  imageWidth: { min: 640, max: 3264, step: 1 },
  imageHeight: { min: 480, max: 2448, step: 1 },
};

function createVideo(width = 1920, height = 1080): HTMLVideoElement {
  const video = document.createElement('video');
  const track = { readyState: 'live' };
  Object.defineProperty(video, 'videoWidth', { value: width, configurable: true });
  Object.defineProperty(video, 'videoHeight', { value: height, configurable: true });
  Object.defineProperty(video, 'srcObject', {
    value: {
      getVideoTracks: () => [track],
    },
    configurable: true,
  });
  return video;
}

function createPhoto(): Blob {
  return new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
}

function mockImageCapture(
  takePhoto: jest.Mock,
  capabilities: Partial<PhotoCapabilities> = photoCapabilities
) {
  Object.defineProperty(globalThis, 'ImageCapture', {
    configurable: true,
    value: class FakeImageCapture {
      getPhotoCapabilities = jest.fn().mockResolvedValue(capabilities);
      takePhoto = takePhoto;
    },
  });
}

function mockCanvasContext() {
  const drawImage = jest.fn();
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
    setTransform: jest.fn(),
  } as unknown as CanvasRenderingContext2D);
  return drawImage;
}

function mockToDataURL() {
  return jest
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockReturnValue('data:image/jpeg;base64,/9j/');
}

describe(captureAsync, () => {
  const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const createObjectURL = jest.fn();
  const bitmap = { width: 3264, height: 1836, close: jest.fn() };
  const createImageBitmap = jest.fn();

  beforeEach(() => {
    createObjectURL.mockReset().mockReturnValue('blob:mock-1');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    createImageBitmap.mockReset().mockResolvedValue(bitmap);
    Object.defineProperty(globalThis, 'createImageBitmap', {
      configurable: true,
      value: createImageBitmap,
    });
  });

  afterEach(() => {
    if (originalCreateObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
    } else {
      delete (URL as { createObjectURL?: unknown }).createObjectURL;
    }
    delete (globalThis as { ImageCapture?: unknown }).ImageCapture;
    delete (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
    jest.restoreAllMocks();
  });

  it('returns a blob URL via canvas.toBlob without base64 when base64 is false', async () => {
    const blob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
    mockCanvasContext();
    const toBlob = jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(blob);
    });
    const toDataURL = jest.spyOn(HTMLCanvasElement.prototype, 'toDataURL');

    const result = await captureAsync(
      createVideo(1920, 1080),
      { width: 1920, height: 1080 },
      { imageType: 'jpg', quality: 0.95, base64: false }
    );

    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.95);
    expect(toDataURL).not.toHaveBeenCalled();
    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(result.uri).toBe('blob:mock-1');
    expect(result.base64).toBeUndefined();
    expect(result.width).toBe(1920);
    expect(result.height).toBe(1080);
  });

  it('reports the pixel size of the encoded canvas for a fractional scale', async () => {
    mockCanvasContext();
    jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }));
    });

    const result = await captureAsync(
      createVideo(1921, 1081),
      { width: 1921, height: 1081 },
      { imageType: 'jpg', base64: false, scale: 0.5 }
    );

    expect(result.width).toBe(960);
    expect(result.height).toBe(540);
  });

  it('reports the pixel size of the encoded canvas for a fractional scale in a data URI', async () => {
    mockCanvasContext();
    mockToDataURL();

    const result = await captureAsync(
      createVideo(1921, 1081),
      { width: 1921, height: 1081 },
      { imageType: 'jpg', scale: 0.5 }
    );

    expect(result.width).toBe(960);
    expect(result.height).toBe(540);
  });

  it('encodes the same canvas as a data URI without base64 when toBlob returns null', async () => {
    const drawImage = mockCanvasContext();
    jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(null);
    });
    const toDataURL = mockToDataURL();

    const result = await captureAsync(
      createVideo(1920, 1080),
      { width: 1920, height: 1080 },
      { imageType: 'jpg', quality: 0.95, base64: false }
    );

    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.95);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(result.uri).toBe('data:image/jpeg;base64,/9j/');
    expect(result.base64).toBeUndefined();
  });

  it('returns a data URI without base64 when base64 is false and object URLs are unavailable', async () => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: undefined });
    mockCanvasContext();
    const toBlob = jest.spyOn(HTMLCanvasElement.prototype, 'toBlob');
    jest
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/jpeg;base64,/9j/');
    const onPictureSaved = jest.fn();

    const result = await captureAsync(
      createVideo(1920, 1080),
      { width: 1920, height: 1080 },
      { imageType: 'jpg', quality: 0.95, base64: false, onPictureSaved }
    );

    expect(toBlob).not.toHaveBeenCalled();
    expect(result.uri).toBe('data:image/jpeg;base64,/9j/');
    expect(result.base64).toBeUndefined();
    expect(onPictureSaved).toHaveBeenCalledWith(result);
  });

  it('preserves the default data URL behavior when base64 is omitted', async () => {
    mockCanvasContext();
    mockToDataURL();

    const result = await captureAsync(
      createVideo(1920, 1080),
      { width: 1920, height: 1080 },
      { imageType: 'jpg', quality: 0.95 }
    );

    expect(result.uri).toBe('data:image/jpeg;base64,/9j/');
    expect(result.base64).toBe('data:image/jpeg;base64,/9j/');
  });

  it('requests the largest photo size with the aspect ratio of the video', async () => {
    const takePhoto = jest.fn().mockResolvedValue(createPhoto());
    mockImageCapture(takePhoto);

    const result = await captureAsync(
      createVideo(1920, 1080),
      { width: 1920, height: 1080 },
      { imageType: 'jpg' }
    );

    expect(takePhoto).toHaveBeenCalledWith({ imageWidth: 3264, imageHeight: 1836 });
    expect(result.uri).toMatch(/^data:image\/jpeg;base64,/);
    expect(result.base64).toBe(result.uri);
    expect(result.format).toBe('jpg');
    expect(result.width).toBe(3264);
    expect(result.height).toBe(1836);
  });

  it('requests a sensor-oriented photo size for a portrait video', async () => {
    const takePhoto = jest.fn().mockResolvedValue(createPhoto());
    mockImageCapture(takePhoto);
    createImageBitmap.mockResolvedValue({ width: 1836, height: 3264, close: jest.fn() });

    const result = await captureAsync(
      createVideo(1080, 1920),
      { width: 1080, height: 1920 },
      { imageType: 'jpg' }
    );

    expect(takePhoto).toHaveBeenCalledWith({ imageWidth: 3264, imageHeight: 1836 });
    expect(result.width).toBe(1836);
    expect(result.height).toBe(3264);
  });

  it('limits the photo size by the shorter side when the video is less wide than the sensor', async () => {
    const takePhoto = jest.fn().mockResolvedValue(createPhoto());
    mockImageCapture(takePhoto, {
      imageWidth: { min: 640, max: 3840, step: 1 },
      imageHeight: { min: 480, max: 2160, step: 1 },
    });
    createImageBitmap.mockResolvedValue({ width: 2880, height: 2160, close: jest.fn() });

    await captureAsync(
      createVideo(1600, 1200),
      { width: 1600, height: 1200 },
      { imageType: 'jpg' }
    );

    expect(takePhoto).toHaveBeenCalledWith({ imageWidth: 2880, imageHeight: 2160 });
  });

  it('returns the photo as a blob URL when base64 is false', async () => {
    const photo = createPhoto();
    mockImageCapture(jest.fn().mockResolvedValue(photo));

    const result = await captureAsync(
      createVideo(),
      { width: 1920, height: 1080 },
      { imageType: 'jpg', base64: false }
    );

    expect(createObjectURL).toHaveBeenCalledWith(photo);
    expect(result.uri).toBe('blob:mock-1');
    expect(result.base64).toBeUndefined();
  });

  it('returns the photo as a data URI without base64 when base64 is false and object URLs are unavailable', async () => {
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: undefined });
    mockImageCapture(jest.fn().mockResolvedValue(createPhoto()));
    const onPictureSaved = jest.fn();

    const result = await captureAsync(
      createVideo(),
      { width: 1920, height: 1080 },
      { imageType: 'jpg', base64: false, onPictureSaved }
    );

    expect(result.uri).toMatch(/^data:image\/jpeg;base64,/);
    expect(result.base64).toBeUndefined();
    expect(result.width).toBe(3264);
    expect(onPictureSaved).toHaveBeenCalledWith(result);
  });

  it('compares the photo with the video of its own camera when the camera is switched during the capture', async () => {
    const video = createVideo(1920, 1080);
    const firstCamera = video.srcObject;
    const showCamera = (srcObject: unknown, width: number, height: number) => {
      Object.defineProperty(video, 'srcObject', { value: srcObject, configurable: true });
      Object.defineProperty(video, 'videoWidth', { value: width, configurable: true });
      Object.defineProperty(video, 'videoHeight', { value: height, configurable: true });
    };
    const takePhoto = jest.fn().mockImplementationOnce(async () => {
      showCamera({ getVideoTracks: () => [{ readyState: 'live' }] }, 640, 480);
      return createPhoto();
    });
    mockImageCapture(takePhoto);
    mockCanvasContext();
    jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(createPhoto());
    });

    const result = await captureAsync(
      video,
      { width: 1920, height: 1080 },
      { imageType: 'jpg', base64: false }
    );

    expect(takePhoto).toHaveBeenCalledWith({ imageWidth: 3264, imageHeight: 1836 });
    expect(result.uri).toBe('blob:mock-1');
    expect(result.width).toBe(3264);
    expect(result.height).toBe(1836);

    // Back to the first camera: its photos still come from `ImageCapture`.
    showCamera(firstCamera, 1920, 1080);
    takePhoto.mockResolvedValue(createPhoto());
    await captureAsync(video, { width: 1920, height: 1080 }, { imageType: 'jpg', base64: false });

    expect(takePhoto).toHaveBeenCalledTimes(2);
  });

  it.each<CameraPictureOptions>([
    {},
    { imageType: 'png' },
    { imageType: 'jpg', isImageMirror: true },
    { imageType: 'jpg', scale: 0.5 },
  ])('captures the video frame for %j', async (options) => {
    const takePhoto = jest.fn().mockResolvedValue(createPhoto());
    mockImageCapture(takePhoto);
    const drawImage = mockCanvasContext();
    mockToDataURL();

    const result = await captureAsync(createVideo(), { width: 1920, height: 1080 }, options);

    const width = 1920 * (options.scale ?? 1);
    const height = 1080 * (options.scale ?? 1);
    expect(takePhoto).not.toHaveBeenCalled();
    expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 0, 0, width, height);
    expect(result.format).toBe(options.imageType ?? 'png');
    expect(result.width).toBe(width);
    expect(result.height).toBe(height);
  });

  it('encodes the photo again when a quality below 1 is requested', async () => {
    mockImageCapture(jest.fn().mockResolvedValue(createPhoto()));
    const drawImage = mockCanvasContext();
    const toDataURL = mockToDataURL();

    const result = await captureAsync(
      createVideo(),
      { width: 1920, height: 1080 },
      { imageType: 'jpg', quality: 0.5 }
    );

    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.5);
    expect(result.uri).toBe('data:image/jpeg;base64,/9j/');
    expect(result.width).toBe(3264);
    expect(result.height).toBe(1836);
  });

  it('retries without settings, falls back to canvas capture and skips takePhoto afterwards', async () => {
    const takePhoto = jest.fn().mockRejectedValue(new Error('OperationError'));
    mockImageCapture(takePhoto);
    const drawImage = mockCanvasContext();
    mockToDataURL();
    const video = createVideo(1920, 1080);
    const options: CameraPictureOptions = { imageType: 'jpg', quality: 0.95 };

    const result = await captureAsync(video, { width: 1920, height: 1080 }, options);

    expect(takePhoto).toHaveBeenCalledTimes(2);
    expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 0, 0, 1920, 1080);
    expect(result.uri).toBe('data:image/jpeg;base64,/9j/');
    expect(result.width).toBe(1920);
    expect(result.height).toBe(1080);

    await captureAsync(video, { width: 1920, height: 1080 }, options);

    expect(takePhoto).toHaveBeenCalledTimes(2);
  });

  it('falls back to canvas capture when the photo cannot be decoded', async () => {
    mockImageCapture(jest.fn().mockResolvedValue(createPhoto()));
    createImageBitmap.mockRejectedValue(new Error('InvalidStateError'));
    const drawImage = mockCanvasContext();
    mockToDataURL();

    const result = await captureAsync(
      createVideo(1920, 1080),
      { width: 1920, height: 1080 },
      { imageType: 'jpg' }
    );

    expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 0, 0, 1920, 1080);
    expect(result.uri).toBe('data:image/jpeg;base64,/9j/');
    expect(result.width).toBe(1920);
    expect(result.height).toBe(1080);
  });

  it.each([
    { name: '640x480', video: [640, 480], photo: [640, 480] },
    { name: '1920x1080', video: [1920, 1080], photo: [1280, 720] },
  ])(
    'captures the video frame when the camera offers no photo larger than a $name video',
    async ({ video: [videoWidth, videoHeight], photo: [photoWidth, photoHeight] }) => {
      const takePhoto = jest.fn().mockResolvedValue(createPhoto());
      mockImageCapture(takePhoto, {
        imageWidth: { min: photoWidth, max: photoWidth, step: 0 },
        imageHeight: { min: photoHeight, max: photoHeight, step: 0 },
      });
      const drawImage = mockCanvasContext();
      mockToDataURL();

      const result = await captureAsync(
        createVideo(videoWidth, videoHeight),
        { width: videoWidth, height: videoHeight },
        { imageType: 'jpg' }
      );

      expect(takePhoto).not.toHaveBeenCalled();
      expect(drawImage).toHaveBeenCalledWith(
        expect.any(HTMLVideoElement),
        0,
        0,
        videoWidth,
        videoHeight
      );
      expect(result.width).toBe(videoWidth);
      expect(result.height).toBe(videoHeight);
    }
  );

  it('captures the video frame when the camera reports no photo sizes', async () => {
    const takePhoto = jest.fn().mockResolvedValue(createPhoto());
    mockImageCapture(takePhoto, {});
    const drawImage = mockCanvasContext();
    mockToDataURL();

    await captureAsync(createVideo(), { width: 1920, height: 1080 }, { imageType: 'jpg' });

    expect(takePhoto).not.toHaveBeenCalled();
    expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 0, 0, 1920, 1080);
  });

  it('falls back to the video frame when the photo has another aspect ratio and skips takePhoto afterwards', async () => {
    const takePhoto = jest.fn().mockResolvedValue(createPhoto());
    mockImageCapture(takePhoto);
    const squareBitmap = { width: 1552, height: 1552, close: jest.fn() };
    createImageBitmap.mockResolvedValue(squareBitmap);
    const drawImage = mockCanvasContext();
    mockToDataURL();
    const video = createVideo(640, 480);

    const result = await captureAsync(video, { width: 640, height: 480 }, { imageType: 'jpg' });

    expect(takePhoto).toHaveBeenCalledTimes(1);
    expect(squareBitmap.close).toHaveBeenCalled();
    expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 0, 0, 640, 480);
    expect(result.uri).toBe('data:image/jpeg;base64,/9j/');
    expect(result.width).toBe(640);
    expect(result.height).toBe(480);

    await captureAsync(video, { width: 640, height: 480 }, { imageType: 'jpg' });

    expect(takePhoto).toHaveBeenCalledTimes(1);
  });

  it('falls back to the video frame when the photo is not larger than the video and skips takePhoto afterwards', async () => {
    // The driver rejects the requested size and takes its default size, which is smaller than the video.
    const takePhoto = jest
      .fn()
      .mockRejectedValueOnce(new Error('OperationError'))
      .mockResolvedValue(createPhoto());
    mockImageCapture(takePhoto);
    const smallBitmap = { width: 640, height: 360, close: jest.fn() };
    createImageBitmap.mockResolvedValue(smallBitmap);
    const drawImage = mockCanvasContext();
    mockToDataURL();
    const video = createVideo(1920, 1080);

    const result = await captureAsync(video, { width: 1920, height: 1080 }, { imageType: 'jpg' });

    expect(takePhoto).toHaveBeenCalledTimes(2);
    expect(smallBitmap.close).toHaveBeenCalled();
    expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 0, 0, 1920, 1080);
    expect(result.uri).toBe('data:image/jpeg;base64,/9j/');
    expect(result.width).toBe(1920);
    expect(result.height).toBe(1080);

    await captureAsync(video, { width: 1920, height: 1080 }, { imageType: 'jpg' });

    expect(takePhoto).toHaveBeenCalledTimes(2);
  });

  it('calls onPictureSaved once when the callback throws', async () => {
    mockImageCapture(jest.fn().mockResolvedValue(createPhoto()));
    mockCanvasContext();
    mockToDataURL();
    const onPictureSaved = jest.fn().mockImplementationOnce(() => {
      throw new Error('callback failed');
    });

    await expect(
      captureAsync(
        createVideo(),
        { width: 1920, height: 1080 },
        { imageType: 'jpg', onPictureSaved }
      )
    ).rejects.toThrow('callback failed');
    expect(onPictureSaved).toHaveBeenCalledTimes(1);
  });
});
