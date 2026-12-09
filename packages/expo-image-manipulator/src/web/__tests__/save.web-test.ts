import { SaveFormat } from '../../ImageManipulator.types';
import ImageManipulatorImageRef from '../ImageManipulatorImageRef.web';

function createImage(): ImageManipulatorImageRef {
  const canvas = {
    width: 100,
    height: 50,
    toBlob: (callback: BlobCallback, type?: string) => callback(new Blob(['image'], { type })),
  } as HTMLCanvasElement;
  return new ImageManipulatorImageRef('data:image/png;base64,example', canvas);
}

describe('saveAsync', () => {
  const originalFileReader = globalThis.FileReader;
  const originalCreateObjectURL = URL.createObjectURL;

  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: jest.fn(() => 'blob:saved'),
    });
  });

  afterEach(() => {
    globalThis.FileReader = originalFileReader;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: originalCreateObjectURL,
    });
  });

  it('rejects when FileReader is unavailable', async () => {
    // WebKit removes FileReader in Lockdown Mode.
    delete (globalThis as Partial<typeof globalThis>).FileReader;

    await expect(
      createImage().saveAsync({ format: SaveFormat.JPEG, base64: true })
    ).rejects.toThrow();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('rejects when reading the blob fails', async () => {
    globalThis.FileReader = class {
      onloadend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      error = new Error('read failed');
      readAsDataURL() {
        setTimeout(() => this.onerror?.(), 0);
      }
    } as unknown as typeof FileReader;

    await expect(
      createImage().saveAsync({ format: SaveFormat.JPEG, base64: true })
    ).rejects.toThrow('Unable to convert blob to base64 string');
  });
});
