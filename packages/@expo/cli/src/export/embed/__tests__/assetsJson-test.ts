import { getConfig } from '@expo/config';
import * as output from '@expo/metro/metro/shared/output/bundle';
import fs from 'fs';
import { vol } from 'memfs';
import path from 'path';

import { DevServerManager } from '../../../start/server/DevServerManager';
import { MetroBundlerDevServer } from '../../../start/server/metro/MetroBundlerDevServer';
import { resolveCustomBooleanArgsAsync } from '../../../utils/resolveArgs';
import { persistMetroAssetsAsync } from '../../persistMetroAssets';
import {
  ASSETS_JSON_SCHEMA_VERSION,
  type ExportEmbedAssetsJson,
  exportEmbedAsync,
  exportEmbedInternalAsync,
  writeAssetsJsonAsync,
} from '../exportEmbedAsync';
import {
  getExportEmbedOptionsKey,
  resolveEagerOptionsAsync,
  resolveOptions,
} from '../resolveOptions';

jest.mock('@expo/config', () => ({
  getConfig: jest.fn(() => ({
    exp: { name: 'test', slug: 'test' },
    pkg: {},
  })),
}));
jest.mock('@expo/metro/metro/shared/output/bundle', () => ({
  save: jest.fn(async () => {}),
}));
jest.mock('../../persistMetroAssets', () => ({
  persistMetroAssetsAsync: jest.fn(async () => {}),
}));
jest.mock('../../exportHermes', () => ({
  isAndroidUsingHermes: () => true,
  isIosUsingHermes: () => true,
  isEnableHermesManaged: () => true,
}));
jest.mock('../../../utils/exit', () => ({
  ensureProcessExitsAfterDelay: jest.fn(),
}));
jest.mock('../../../utils/dir', () => {
  const actual = jest.requireActual('../../../utils/dir');
  return {
    ...actual,
    copyAsync: jest.fn(async (src: string, dest: string) => {
      await fs.promises.mkdir(path.dirname(dest), { recursive: true });
      await fs.promises.copyFile(src, dest);
    }),
  };
});

describe('export:embed assetsJsonOutput', () => {
  const originalEnv = process.env;
  const projectRoot = '/app';

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.__EXPO_EAGER_BUNDLE_OPTIONS;
    vol.reset();
    vol.fromJSON({}, projectRoot);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = originalEnv;
    vol.reset();
  });

  it('resolves --unstable-assets-json-output from CLI args', () => {
    const options = resolveOptions(
      projectRoot,
      {
        _: [],
        '--platform': 'android',
        '--entry-file': 'index.js',
        '--bundle-output': '/out/index.android.bundle',
        '--unstable-assets-json-output': '/cli/assets.json',
      } as any,
      { projectRoot, args: { '--dev': false } } as any
    );

    expect(options.assetsJsonOutput).toBe('/cli/assets.json');
  });

  it.each([false, true])(
    'rejects --unstable-assets-json-output colliding with --bundle-output (eager=%s)',
    (eager) => {
      expect(() =>
        resolveOptions(
          projectRoot,
          {
            _: [],
            '--platform': 'android',
            '--entry-file': 'index.js',
            '--bundle-output': '/out/index.android.bundle',
            '--unstable-assets-json-output': '/out/index.android.bundle',
          } as any,
          { projectRoot, args: { '--dev': false, '--eager': eager } } as any
        )
      ).toThrow(/cannot be the same path as --bundle-output/);
    }
  );

  it.each([
    [['--unstable-assets-json-output', '/tmp/assets.json']],
    [['--unstable-assets-json-output=/tmp/assets.json']],
  ])(
    'accepts %j through resolveCustomBooleanArgsAsync without unknown-arg errors',
    async (argv) => {
      const parsed = await resolveCustomBooleanArgsAsync(
        argv,
        {
          '--unstable-assets-json-output': String,
          '--dev': Boolean,
        },
        { '--dev': Boolean }
      );
      expect(parsed.args['--unstable-assets-json-output']).toBe('/tmp/assets.json');
    }
  );

  it('assigns a temp assetsJsonOutput in eager mode and excludes it from the eager options key', () => {
    const eagerA = resolveEagerOptionsAsync(projectRoot, {
      platform: 'android',
      dev: false,
      entryFile: 'index.js',
    });
    const eagerB = resolveEagerOptionsAsync(projectRoot, {
      platform: 'android',
      dev: false,
      entryFile: 'index.js',
      assetsJsonOutput: path.join(projectRoot, 'different', 'assets.json'),
    });

    expect(eagerA.assetsJsonOutput).toBeTruthy();
    expect(getExportEmbedOptionsKey(eagerA)).toBe(getExportEmbedOptionsKey(eagerB));
  });

  it('writes versioned assets JSON atomically', async () => {
    const outputPath = path.join(projectRoot, 'nested', 'assets.json');
    const payload: ExportEmbedAssetsJson = {
      schemaVersion: ASSETS_JSON_SCHEMA_VERSION,
      platform: 'android',
      dev: false,
      assets: [
        {
          name: 'icon',
          type: 'png',
          scales: [1, 2],
          fileHashes: ['aaa', 'bbb'],
          httpServerLocation: '/assets/images',
        },
      ],
    };

    await writeAssetsJsonAsync(outputPath, payload);

    expect(JSON.parse(fs.readFileSync(outputPath, 'utf8'))).toEqual(payload);
    expect(fs.readdirSync(path.dirname(outputPath))).toEqual(['assets.json']);
  });

  describe('exportEmbedInternalAsync lifecycle', () => {
    const baseOptions = {
      platform: 'android',
      dev: false,
      minify: false,
      resetCache: false,
      entryFile: 'index.js',
      bundleOutput: '/app/out/index.android.bundle',
      assetsDest: '/app/out/res',
      assetsJsonOutput: '/app/intermediates/assets.json',
      sourcemapUseAbsolutePath: false,
      verbose: false,
      skipServer: true,
    };

    function mockMetroExport(assets: any[]) {
      const devServer = Object.create(MetroBundlerDevServer.prototype);
      devServer.isReactServerComponentsEnabled = false;
      devServer.nativeExportBundleAsync = jest.fn(async () => ({
        artifacts: [{ type: 'js', source: 'console.log("ok")', metadata: {} }],
        assets,
      }));
      jest.spyOn(DevServerManager, 'startMetroAsync').mockResolvedValueOnce({
        getDefaultDevServer: () => devServer,
        stopAsync: jest.fn(async () => {}),
      } as any);
      jest.mocked(getConfig).mockReturnValue({
        exp: { name: 'test', slug: 'test' },
        pkg: {},
      } as any);
    }

    it('writes stripped HashedAssetData payload after bundle and asset persistence succeed', async () => {
      mockMetroExport([
        {
          __packager_asset: true,
          name: 'logo',
          type: 'png',
          scales: [1, 2],
          files: ['/app/assets/logo.png', '/app/assets/logo@2x.png'],
          fileHashes: ['hash-1', 'hash-2'],
          hash: 'combined',
          httpServerLocation: '/assets/images',
          width: 32,
          height: 32,
        },
      ]);

      await exportEmbedInternalAsync(projectRoot, baseOptions);

      expect(output.save).toHaveBeenCalledTimes(1);
      expect(persistMetroAssetsAsync).toHaveBeenCalledTimes(1);
      expect(JSON.parse(fs.readFileSync(baseOptions.assetsJsonOutput, 'utf8'))).toEqual({
        schemaVersion: ASSETS_JSON_SCHEMA_VERSION,
        platform: 'android',
        dev: false,
        assets: [
          {
            name: 'logo',
            type: 'png',
            scales: [1, 2],
            fileHashes: ['hash-1', 'hash-2'],
            httpServerLocation: '/assets/images',
          },
        ],
      });
    });

    it('removes a stale sidecar at export start and leaves it absent when asset persistence rejects', async () => {
      vol.fromJSON({ [baseOptions.assetsJsonOutput]: '{"stale":true}' });
      mockMetroExport([]);
      jest.mocked(persistMetroAssetsAsync).mockRejectedValueOnce(new Error('disk full'));

      await expect(exportEmbedInternalAsync(projectRoot, baseOptions)).rejects.toThrow('disk full');
      expect(fs.existsSync(baseOptions.assetsJsonOutput)).toBe(false);
    });

    it('does not recursively delete an existing directory when assetsJsonOutput points at one', async () => {
      const existingDir = '/app/existing-dir';
      const sentinelFile = path.join(existingDir, 'keep.txt');
      vol.fromJSON({ [sentinelFile]: 'important' });

      await expect(
        exportEmbedInternalAsync(projectRoot, {
          ...baseOptions,
          assetsJsonOutput: existingDir,
        })
      ).rejects.toThrow();

      expect(fs.readFileSync(sentinelFile, 'utf8')).toBe('important');
    });
  });

  describe('exportEmbedAsync eager cache hit', () => {
    it('copies eager sidecar to destination on cache hit', async () => {
      const eagerBundle = '/tmp/eager/index.js';
      const eagerAssetsJson = '/tmp/eager/assets.json';
      const destBundle = '/app/out/index.android.bundle';
      const destAssetsJson = '/app/intermediates/assets.json';
      const payload = JSON.stringify({
        schemaVersion: 1,
        platform: 'android',
        dev: false,
        assets: [],
      });
      vol.fromJSON({
        [eagerBundle]: 'bundle-bytes',
        [eagerAssetsJson]: payload,
        [destAssetsJson]: '{"stale":true}',
      });

      const eagerOptions = {
        platform: 'android',
        dev: false,
        minify: false,
        resetCache: false,
        entryFile: 'index.js',
        bundleOutput: eagerBundle,
        assetsJsonOutput: eagerAssetsJson,
        sourcemapUseAbsolutePath: false,
        verbose: false,
      };
      process.env.__EXPO_EAGER_BUNDLE_OPTIONS = JSON.stringify({
        options: eagerOptions,
        key: getExportEmbedOptionsKey(eagerOptions),
      });

      await exportEmbedAsync(projectRoot, {
        ...eagerOptions,
        bundleOutput: destBundle,
        assetsJsonOutput: destAssetsJson,
      });

      expect(fs.readFileSync(destBundle, 'utf8')).toBe('bundle-bytes');
      expect(fs.readFileSync(destAssetsJson, 'utf8')).toBe(payload);
    });

    it('removes stale destination sidecar on eager cache hit when eager sidecar is absent', async () => {
      const eagerBundle = '/tmp/eager/index.js';
      const destBundle = '/app/out/index.android.bundle';
      const destAssetsJson = '/app/intermediates/assets.json';
      vol.fromJSON({
        [eagerBundle]: 'bundle-bytes',
        [destAssetsJson]: '{"stale":true}',
      });

      const eagerOptions = {
        platform: 'android',
        dev: false,
        minify: false,
        resetCache: false,
        entryFile: 'index.js',
        bundleOutput: eagerBundle,
        sourcemapUseAbsolutePath: false,
        verbose: false,
      };
      process.env.__EXPO_EAGER_BUNDLE_OPTIONS = JSON.stringify({
        options: eagerOptions,
        key: getExportEmbedOptionsKey(eagerOptions),
      });

      await exportEmbedAsync(projectRoot, {
        ...eagerOptions,
        bundleOutput: destBundle,
        assetsJsonOutput: destAssetsJson,
      });

      expect(fs.readFileSync(destBundle, 'utf8')).toBe('bundle-bytes');
      expect(fs.existsSync(destAssetsJson)).toBe(false);
    });
  });
});
