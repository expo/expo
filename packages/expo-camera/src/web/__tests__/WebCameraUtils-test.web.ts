/**
 * @jest-environment jsdom
 */
import { captureAsync } from '../WebCameraUtils';

function createVideo(width = 1920, height = 1080): HTMLVideoElement {
  const video = document.createElement('video');
  Object.defineProperty(video, 'videoWidth', { value: width, configurable: true });
  Object.defineProperty(video, 'videoHeight', { value: height, configurable: true });
  return video;
}

function mockCanvasContext() {
  const drawImage = jest.fn();
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage,
    setTransform: jest.fn(),
  } as unknown as CanvasRenderingContext2D);
  return drawImage;
}

describe(captureAsync, () => {
  const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const createObjectURL = jest.fn();

  beforeEach(() => {
    createObjectURL.mockReset().mockReturnValue('blob:mock-1');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
  });

  afterEach(() => {
    if (originalCreateObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
    } else {
      delete (URL as { createObjectURL?: unknown }).createObjectURL;
    }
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

  it('encodes the same canvas as a data URI without base64 when toBlob returns null', async () => {
    const drawImage = mockCanvasContext();
    jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(null);
    });
    const toDataURL = jest
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/jpeg;base64,/9j/');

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
    jest
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/jpeg;base64,/9j/');

    const result = await captureAsync(
      createVideo(1920, 1080),
      { width: 1920, height: 1080 },
      { imageType: 'jpg', quality: 0.95 }
    );

    expect(result.uri).toBe('data:image/jpeg;base64,/9j/');
    expect(result.base64).toBe('data:image/jpeg;base64,/9j/');
  });
});
