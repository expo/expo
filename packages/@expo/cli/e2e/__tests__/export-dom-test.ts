import JsonFile from '@expo/json-file';
import fs from 'fs/promises';
import crypto from 'node:crypto';
import path from 'path';
import { globSync } from 'tinyglobby';

import { toPosixPath } from '../../src/utils/filePath';
import { executeExpoAsync } from '../utils/expo';
import { projectRoot, setupTestProjectWithOptionsAsync, findProjectFiles } from './utils';

const originalForceColor = process.env.FORCE_COLOR;
const originalCI = process.env.CI;

beforeAll(async () => {
  await fs.mkdir(projectRoot, { recursive: true });
  process.env.FORCE_COLOR = '0';
  process.env.CI = '1';
  process.env._EXPO_E2E_USE_PATH_ALIASES = '1';
});

afterAll(() => {
  process.env.FORCE_COLOR = originalForceColor;
  process.env.CI = originalCI;
  delete process.env._EXPO_E2E_USE_PATH_ALIASES;
});

interface ReplacedFile {
  oldFile: string;
  newFile: string;
}

describe('Export DOM Components', () => {
  let projectRoot: string;

  beforeAll(async () => {
    projectRoot = await setupTestProjectWithOptionsAsync('dom-export', 'with-dom', {
      // TODO(@hassankhan, @krystofwoldrich, @kitten): remove all linked after publishing
      linkExpoPackages: [
        // Without this, the hermes-parser install a version that is incompatible with flow Readonly / ReadonlyArray
        'babel-preset-expo',
      ],
    });
  });

  it('runs `npx expo export`', async () => {
    // `npx expo export`
    await executeExpoAsync(
      projectRoot,
      ['export', '--source-maps', '--dump-assetmap', '--platform', 'ios'],
      {
        env: {
          NODE_ENV: 'production',
          TEST_BABEL_PRESET_EXPO_MODULE_ID: require.resolve('babel-preset-expo'),
        },
      }
    );

    const outputDir = path.join(projectRoot, 'dist');

    // Native bundle should link to MD5 named DOM component HTML entry
    const nativeBundlePath = globSync('**/*.{hbc,js}', {
      cwd: path.join(outputDir, '_expo/static/js/ios'),
      absolute: true,
    })[0]!;
    const domEntry = await fs.readFile(
      globSync('www.bundle/**/*.html', {
        cwd: outputDir,
        absolute: true,
      })[0]!,
      'utf8'
    );
    const md5HtmlBundle = crypto.createHash('md5').update(domEntry).digest('hex');
    const nativeBundle = await fs.readFile(nativeBundlePath);
    expect(nativeBundle.indexOf(Buffer.from(`${md5HtmlBundle}.html`))).toBeGreaterThan(-1);

    // <script src> should link to MD5 named JS bundle
    const domJsBundleContent = await fs.readFile(
      globSync('www.bundle/**/*.js', {
        cwd: outputDir,
        absolute: true,
      })[0]!,
      'utf8'
    );
    const md5DomJsBundle = crypto.createHash('md5').update(domJsBundleContent).digest('hex');
    const sourceMapUrl = domJsBundleContent.match(/^\/\/# sourceMappingURL=(.*)$/m)?.[1];
    expect(sourceMapUrl).toMatch(/^[a-f0-9]{32}\.map$/);
    const domMap = JSON.parse(
      await fs.readFile(path.join(outputDir, 'www.bundle', sourceMapUrl!), 'utf8')
    );
    expect(domMap.debugId).toBe(domJsBundleContent.match(/^\/\/# debugId=(.*)$/m)?.[1]);
    expect(
      domEntry.indexOf(`<script src="./${md5DomJsBundle}.js" defer></script>`)
    ).toBeGreaterThan(-1);

    // <link href> should link to MD5 named CSS bundle
    const domCssContent = await fs.readFile(
      path.join(outputDir, 'www.bundle/f85bc9fc5dd55297c7f68763d859ab65.css'),
      'utf8'
    );
    const md5DomCss = crypto.createHash('md5').update(domCssContent).digest('hex');
    expect(
      domEntry.indexOf(`<link rel="preload" href="./${md5DomCss}.css" as="style">`)
    ).toBeGreaterThan(-1);

    // Linked assets should export MD5 filenames regardless of factory parameter names.
    expect(domJsBundleContent).toContain('.exports={uri:"fb960eb5e4eb49ec8786c7f6c4a57ce2.png",');
    expect(domJsBundleContent).toContain('.exports="3858f62230ac3c915f300c664312c63f.ttf"');

    // Because sourceMappingURL contains path info, we have to remove it and re-generate the MD5 hash files.
    const replacedFiles = await removeSourceMappingURLAsync(path.join(projectRoot, 'dist'));
    await updateMetadataForReplacedFilesAsync(outputDir, replacedFiles);

    const metadata = await JsonFile.readAsync(path.resolve(outputDir, 'metadata.json'));
    expect(metadata).toEqual({
      bundler: 'metro',
      fileMetadata: {
        ios: {
          assets: expect.arrayContaining([
            {
              ext: 'css',
              path: expect.stringMatching(/^www\.bundle\/(?<md5>[0-9a-fA-F]{32})\.css$/),
            },
            {
              ext: 'html',
              path: expect.stringMatching(/^www\.bundle\/(?<md5>[0-9a-fA-F]{32})\.html$/),
            },
            {
              ext: 'js',
              path: expect.stringMatching(/^www\.bundle\/(?<md5>[0-9a-fA-F]{32})\.js$/),
            },
            {
              ext: 'png',
              path: expect.pathMatching(/assets\/(?<md5>[0-9a-fA-F]{32})/),
            },
            {
              ext: 'ttf',
              path: expect.pathMatching(/assets\/(?<md5>[0-9a-fA-F]{32})/),
            },
          ]),
          bundle: expect.pathMatching(/_expo\/static\/js\/ios\/index-.*\.hbc$/),
        },
      },
      version: 0,
    });

    const assetmap = await JsonFile.readAsync(path.resolve(outputDir, 'assetmap.json'));
    expect(assetmap).toEqual({
      '3858f62230ac3c915f300c664312c63f': {
        __packager_asset: true,
        fileHashes: ['3858f62230ac3c915f300c664312c63f'],
        fileSystemLocation: expect.pathMatching(/\/.*\/dom-export\/assets$/),
        files: [expect.pathMatching(/\/.*\/dom-export\/assets\/font\.ttf$/)],
        hash: '3858f62230ac3c915f300c664312c63f',
        httpServerLocation: './assets/assets',
        name: 'font.3858f62230ac3c915f300c664312c63f',
        scales: [1],
        type: 'ttf',
      },
      fb960eb5e4eb49ec8786c7f6c4a57ce2: {
        __packager_asset: true,
        fileHashes: ['fb960eb5e4eb49ec8786c7f6c4a57ce2'],
        fileSystemLocation: expect.pathMatching(/\/.*\/assets$/),
        files: [expect.pathMatching(/\/.*\/assets\/icon\.png$/)],
        hash: 'fb960eb5e4eb49ec8786c7f6c4a57ce2',
        height: 1,
        httpServerLocation: './assets/assets',
        name: 'icon.fb960eb5e4eb49ec8786c7f6c4a57ce2',
        scales: [1],
        type: 'png',
        width: 1,
      },
    });

    // If this changes then everything else probably changed as well.
    const outputFiles = findProjectFiles(outputDir);
    // Remove maps because there are path info inside maps and they are not deterministic across machines.
    const outputFilesWithoutMap = outputFiles.filter(
      (file) => !(file.startsWith('www.bundle/') && file.endsWith('.map'))
    );
    expect(outputFilesWithoutMap).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/_expo\/static\/js\/ios\/index-(?<md5>[0-9a-fA-F]{32})\.hbc$/),
        expect.stringMatching(/_expo\/static\/js\/ios\/index-(?<md5>[0-9a-fA-F]{32})\.hbc\.map$/),
        'assetmap.json',

        // icon png
        'assets/fb960eb5e4eb49ec8786c7f6c4a57ce2',

        'metadata.json',

        expect.stringMatching(/^www\.bundle\/(?<md5>[0-9a-fA-F]{32})\.js$/),
        expect.stringMatching(/^www\.bundle\/(?<md5>[0-9a-fA-F]{32})\.html$/),
        expect.stringMatching(/^www\.bundle\/(?<md5>[0-9a-fA-F]{32})\.css$/),
      ])
    );
  });

  it('lists every DOM bundle in metadata when the serializers finish together', async () => {
    const app = path.join(projectRoot, 'App.android.js');
    const second = path.join(projectRoot, 'Second.js');
    const config = path.join(projectRoot, 'metro.config.js');
    const outputDir = path.join(projectRoot, 'dist-concurrent');
    try {
      await fs.writeFile(
        second,
        `'use dom'; export default function Second() { return <p>Two</p>; }`
      );
      await fs.writeFile(
        app,
        `import First from './DomView';
import Second from './Second';
export default function App() { return <><First /><Second /></>; }`
      );
      // Release the two real serializer results together so neither export gets a head start.
      await fs.writeFile(
        config,
        `const config = require('expo/metro-config').getDefaultConfig(__dirname);
const serialize = config.serializer.customSerializer;
const ready = Promise.withResolvers();
let count = 0;
config.serializer.customSerializer = async (...args) => {
  const result = await serialize(...args);
  if (args[2].transformOptions.platform === 'web') {
    if (++count === 1) setTimeout(ready.resolve, 30000).unref();
    if (count === 2) ready.resolve();
    await ready.promise;
  }
  return result;
};
module.exports = config;`
      );
      await executeExpoAsync(projectRoot, ['export', '-p', 'android', '--output-dir', outputDir], {
        env: {
          NODE_ENV: 'production',
          TEST_BABEL_PRESET_EXPO_MODULE_ID: require.resolve('babel-preset-expo'),
        },
      });
      const metadata = await JsonFile.readAsync<any>(path.join(outputDir, 'metadata.json'));
      const files = globSync('www.bundle/*.{html,js,css}', { cwd: outputDir });
      expect(files.filter((file) => file.endsWith('.html'))).toHaveLength(2);
      for (const file of files) {
        expect(metadata.fileMetadata.android.assets).toContainEqual({
          path: file,
          ext: path.extname(file).slice(1),
        });
      }
    } finally {
      await Promise.all([app, second, config].map((file) => fs.rm(file, { force: true })));
    }
  });

  it('compiles DOM embed output to Hermes bytecode', async () => {
    const outputDir = path.join(projectRoot, 'dist-embed');
    const bundlePath = path.join(outputDir, 'main.jsbundle');
    await executeExpoAsync(
      projectRoot,
      [
        'export:embed',
        '--entry-file',
        'index.js',
        '--bundle-output',
        bundlePath,
        '--assets-dest',
        outputDir,
        '--platform',
        'ios',
        '--dev',
        'false',
        '--bytecode',
        'true',
        '--reset-cache',
      ],
      {
        env: {
          NODE_ENV: 'production',
          TEST_BABEL_PRESET_EXPO_MODULE_ID: require.resolve('babel-preset-expo'),
        },
      }
    );
    const bytecode = await fs.readFile(bundlePath);
    expect(bytecode.subarray(0, 8).toString('hex')).toBe('c61fbc03c103191f');
    const reference = './DomView.js';
    const htmlFilename = `${crypto.createHash('md5').update(reference).digest('hex')}.html`;
    expect(bytecode.includes(Buffer.from(htmlFilename))).toBe(true);
    expect(await fs.readFile(path.join(outputDir, 'www.bundle', htmlFilename), 'utf8')).toContain(
      '<script'
    );
  });

  it.each(['ios', 'android'])('preserves overlapping Hermes strings on %s', async (platform) => {
    const reference = './DomView.js';
    const placeholder = crypto.createHash('md5').update(reference).digest('hex');
    const probe = `dom-overlap-probe-${placeholder.slice(0, 16)}`;
    const appPath = path.join(projectRoot, 'App.js');
    const originalApp = await fs.readFile(appPath, 'utf8');
    const outputDir = path.join(projectRoot, `dist-overlap-${platform}`);
    try {
      // Keep the probe observable so Hermes packs it next to the HTML placeholder.
      await fs.appendFile(
        appPath,
        `\nglobalThis.domOverlapProbe = ${JSON.stringify(probe)};\nglobalThis.domOverlapControl = 'dom-overlap-control';\n`
      );
      await executeExpoAsync(
        projectRoot,
        ['export', '--clear', '--platform', platform, '--output-dir', outputDir],
        {
          env: {
            NODE_ENV: 'production',
            TEST_BABEL_PRESET_EXPO_MODULE_ID: require.resolve('babel-preset-expo'),
          },
        }
      );
      const metadata = await JsonFile.readAsync<any>(path.join(outputDir, 'metadata.json'));
      const { bundle, assets } = metadata.fileMetadata[platform];
      const bytecode = await fs.readFile(path.join(outputDir, bundle));
      const htmlPath = assets.find((asset: { ext: string }) => asset.ext === 'html').path;
      const html = await fs.readFile(path.join(outputDir, htmlPath));
      const htmlHash = crypto.createHash('md5').update(html).digest('hex');

      expect(bundle).toMatch(/\.hbc$/);
      expect(bytecode.subarray(0, 8).toString('hex')).toBe('c61fbc03c103191f');
      expect(path.basename(htmlPath)).toBe(`${htmlHash}.html`);
      expect(bytecode.includes(Buffer.from(`${htmlHash}.html`))).toBe(true);
      expect(bytecode.includes(Buffer.from(`${placeholder}.html`))).toBe(false);
      expect(bytecode.includes(Buffer.from(probe))).toBe(true);
      expect(bytecode.includes(Buffer.from('dom-overlap-control'))).toBe(true);
    } finally {
      await fs.writeFile(appPath, originalApp);
    }
  });
});

/**
 * Replace the DOM component HTML entry with MD5 by its contents
 */
async function replaceDomEntryWithMd5Async({
  distDir,
  domEntry,
  origJsFile,
  newJsFile,
}: {
  distDir: string;
  domEntry: string;
  origJsFile: string;
  newJsFile: string;
}): Promise<ReplacedFile> {
  let htmlContent = await fs.readFile(path.join(distDir, domEntry), 'utf8');
  htmlContent = htmlContent.replaceAll(origJsFile, newJsFile);
  await fs.writeFile(path.join(distDir, domEntry), htmlContent);
  const md5 = crypto.createHash('md5').update(htmlContent).digest('hex');
  const newFile = path.join(path.dirname(domEntry), `${md5}.html`);
  await fs.rename(path.join(distDir, domEntry), path.join(distDir, newFile));
  return {
    oldFile: toPosixPath(domEntry),
    newFile: toPosixPath(newFile),
  };
}

/**
 * Remove sourceMappingURL/debugId from JS files and recalculate their MD5 file names
 */
async function removeSourceMappingURLAsync(
  distDir: string
): Promise<{ oldFile: string; newFile: string }[]> {
  const replacedFiles: { oldFile: string; newFile: string }[] = [];

  const domEntries = globSync('www.bundle/**/*.html', {
    cwd: distDir,
  });
  const domJsFiles = globSync('www.bundle/**/*.js', {
    cwd: distDir,
  });
  for (const jsFile of domJsFiles) {
    let jsContent = await fs.readFile(path.join(distDir, jsFile), 'utf8');
    jsContent = jsContent
      .replace(/^\/\/# sourceMappingURL=.+\.map/m, '')
      .replace(/^\/\/# debugId=.*/m, '');

    await fs.writeFile(path.join(distDir, jsFile), jsContent);
    const md5 = crypto.createHash('md5').update(jsContent).digest('hex');
    const jsFileMd5 = `${md5}.js`;
    const newJsFile = path.join(path.dirname(jsFile), jsFileMd5);
    await fs.rename(path.join(distDir, jsFile), path.join(distDir, newJsFile));
    replacedFiles.push({
      oldFile: toPosixPath(jsFile),
      newFile: toPosixPath(newJsFile),
    });

    for (const domEntry of domEntries) {
      replacedFiles.push(
        await replaceDomEntryWithMd5Async({
          distDir,
          domEntry,
          origJsFile: path.basename(jsFile),
          newJsFile: jsFileMd5,
        })
      );
    }
  }

  return replacedFiles;
}

/**
 * Update metadata.json with the replaced files
 */
async function updateMetadataForReplacedFilesAsync(
  distDir: string,
  replacedFiles: ReplacedFile[]
): Promise<void> {
  const metadata = JSON.parse(await fs.readFile(path.join(distDir, 'metadata.json'), 'utf8'));
  let assets = metadata.fileMetadata.ios.assets;
  const removedFiles = replacedFiles.map((replacedFile) => replacedFile.oldFile);
  const addedFiles = replacedFiles.map((replacedFile) => replacedFile.newFile);
  assets = assets.filter((asset: any) => !removedFiles.includes(toPosixPath(asset.path)));
  for (const addedFile of addedFiles) {
    assets.push({
      path: addedFile,
      ext: path.extname(addedFile).slice(1),
    });
  }
  // Use POSIX path for consistency for testing
  assets = assets.map((asset: any) => ({
    ext: asset.ext,
    path: toPosixPath(asset.path),
  }));
  metadata.fileMetadata.ios.assets = assets.sort((a: any, b: any) => {
    if (a.ext !== b.ext) {
      return a.ext.localeCompare(b.ext);
    }
    return a.path.localeCompare(b.path);
  });
  await fs.writeFile(path.join(distDir, 'metadata.json'), JSON.stringify(metadata));
}
