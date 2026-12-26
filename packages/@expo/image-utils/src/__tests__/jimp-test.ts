// @ts-ignore
import Jimp from 'jimp-compact';

import { resize } from '../jimp';

describe(resize, () => {
  it(`preserves the color of semi-transparent pixels with contain`, async () => {
    const input = await new Jimp(8, 4, 0xe6f2ff80).getBufferAsync(Jimp.MIME_PNG);

    const image = await resize(
      { input, originalInput: 'icon.png' },
      { fit: 'contain', width: 4, height: 4 }
    );

    // The resized image is 4x2, centered between two transparent rows
    const colors = [0, 1, 2, 3].map((y) => Jimp.intToRGBA(image.getPixelColor(0, y)));
    const transparent = { r: 0, g: 0, b: 0, a: 0 };
    const semiTransparent = { r: 0xe6, g: 0xf2, b: 0xff, a: 0x80 };
    expect(colors).toEqual([transparent, semiTransparent, semiTransparent, transparent]);
  });
});
