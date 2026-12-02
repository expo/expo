/**
 * @jest-environment jsdom
 */
import { getIdealConstraints, hasValidConstraints, parsePictureSize } from '../WebCameraUtils';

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
