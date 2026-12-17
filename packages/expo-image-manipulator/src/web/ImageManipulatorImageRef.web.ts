import { CodedError, SharedRef } from 'expo';

import type { ImageResult, SaveOptions } from '../ImageManipulator.types';
import { SaveFormat } from '../ImageManipulator.types';
import { blobToBase64String, releaseCanvas } from './utils.web';

export default class ImageManipulatorImageRef extends SharedRef<'image'> {
  readonly nativeRefType: string = 'image';
  private isReleased = false;

  readonly uri: string;
  readonly canvas: HTMLCanvasElement;

  constructor(uri: string, canvas: HTMLCanvasElement) {
    super();
    this.uri = uri;
    this.canvas = canvas;
  }

  get width() {
    this.ensureNotReleased();
    return this.canvas.width;
  }

  get height() {
    this.ensureNotReleased();
    return this.canvas.height;
  }

  async saveAsync(options: SaveOptions = { base64: false }): Promise<ImageResult> {
    this.ensureNotReleased();
    const width = this.width;
    const height = this.height;
    return new Promise((resolve, reject) => {
      const requestedType = `image/${options.format ?? SaveFormat.JPEG}`;
      this.canvas.toBlob(
        (blob) => {
          if (!blob) {
            return reject(new Error(`Unable to save image: ${this.uri}`));
          }
          if (blob.type !== requestedType) {
            return reject(
              new Error(
                `The browser does not support encoding "${requestedType}" images. Got "${blob.type}" instead. Try a different format like JPEG or PNG.`
              )
            );
          }
          // Chained rather than awaited: a rejection inside this callback would never reach `reject`.
          const base64Promise = options.base64
            ? blobToBase64String(blob)
            : Promise.resolve(undefined);
          base64Promise.then((base64) => {
            resolve({
              uri: URL.createObjectURL(blob),
              width,
              height,
              base64,
            });
          }, reject);
        },
        requestedType,
        options.compress
      );
    });
  }

  release(): void {
    if (this.isReleased) {
      return;
    }
    this.isReleased = true;

    if (this.uri.toLowerCase().startsWith('blob:')) {
      URL.revokeObjectURL(this.uri);
    }
    releaseCanvas(this.canvas);
    super.release();
  }

  private ensureNotReleased(): void {
    if (this.isReleased) {
      throw new CodedError(
        'ERR_IMAGE_MANIPULATOR_RELEASED',
        'This image was released by release(). Render a new image with ImageManipulatorContext.renderAsync().'
      );
    }
  }
}
