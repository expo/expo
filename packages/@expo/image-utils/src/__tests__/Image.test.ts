import * as fs from 'fs';
import * as os from 'os';
import parsePng from 'parse-png';
import * as path from 'path';

import { generateImageAsync, getPngInfo, getMimeType } from '../Image';

describe(getMimeType, () => {
  (
    [
      ['https://example.com/image.png?query=1', 'image/png'],
      ['../foo.jpg', 'image/jpeg'],
      ['more.ios.jpeg', 'image/jpeg'],
      ['icon.PNG', 'image/png'],
      ['splash.JPG', 'image/jpeg'],
      ['https://example.com/Icon.Webp?query=1', 'image/webp'],
      // Invalid
      ['more.ios.jpeg?foo', null],
      // Unsupported
      ['more.ios.avif', null],
    ] as const
  ).forEach(([url, mimeType]) => {
    it(`returns mime type for URL: ${url}`, () => {
      expect(getMimeType(url)).toBe(mimeType);
    });
  });
});

describe('Image #getPngInfo', () => {
  it('returns false if the file does not exist', async () => {
    try {
      await getPngInfo('random/path');
    } catch (e) {
      expect((e as Error).message).toEqual("ENOENT: no such file or directory, open 'random/path'");
    }
  });

  it('returns false if the file is a jpg', async () => {
    try {
      await getPngInfo(path.join(__dirname, '/assets/icon.jpg'));
    } catch (e) {
      expect((e as Error).message).toEqual('Invalid file signature');
    }
  });

  it('returns false if the file is a svg', async () => {
    try {
      await getPngInfo(path.join(__dirname, '/assets/icon.svg'));
    } catch (e) {
      expect((e as Error).message).toEqual('Invalid file signature');
    }
  });

  it('returns false if the file is a pdf', async () => {
    try {
      await getPngInfo(path.join(__dirname, '/assets/icon.pdf'));
    } catch (e) {
      expect((e as Error).message).toEqual('Invalid file signature');
    }
  });

  it('returns false if the file is a jpg with the file exstention chaneg to png', async () => {
    try {
      await getPngInfo(path.join(__dirname, '/assets/fakePng.png'));
    } catch (e) {
      expect((e as Error).message).toEqual('Invalid file signature');
    }
  });

  it('returns true if the file is a png', async () => {
    expect(await getPngInfo(path.join(__dirname, '/assets/icon.png'))).toHaveProperty('width', 100);
  });
});

describe(generateImageAsync, () => {
  it('reads a relative src from the project root', async () => {
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'image-utils-'));

    try {
      fs.copyFileSync(path.join(__dirname, 'assets/icon.png'), path.join(projectRoot, 'icon.png'));

      const { source } = await generateImageAsync(
        { projectRoot, cacheType: 'icon' },
        { src: './icon.png', width: 16, height: 16, resizeMode: 'cover' }
      );

      expect(await parsePng(source)).toHaveProperty('width', 16);
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });
});
