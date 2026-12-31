import {
  createMetroServerAndBundleRequestAsync,
  exportEmbedAssetsAsync,
} from 'expo/internal/unstable-expo-updates-cli-exports';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { createManifestForBuildAsync } from '../createManifestForBuildAsync';

jest.mock('expo/config/paths', () => ({
  resolveEntryPoint: () => 'index.js',
}));
jest.mock('expo/internal/unstable-expo-updates-cli-exports', () => ({
  createMetroServerAndBundleRequestAsync: jest.fn(),
  exportEmbedAssetsAsync: jest.fn(),
}));

// An asset shipping scale variants outside the set iOS allows, as `react-native-ui-lib` icons do.
const assetWithNonIosScales = {
  name: 'checkSmall',
  type: 'png',
  httpServerLocation: '/assets/icons',
  width: 16,
  height: 16,
  scales: [1, 1.5, 2, 3, 4],
  fileHashes: ['hash-1x', 'hash-1.5x', 'hash-2x', 'hash-3x', 'hash-4x'],
};

// An asset shipping both `name.png` and `name@1x.png`, as `@react-navigation/elements` icons do.
const assetWithDuplicateScales = {
  ...assetWithNonIosScales,
  name: 'clear-icon',
  scales: [1, 1, 2, 3, 4],
  fileHashes: ['hash-1x', 'hash-1x-duplicate', 'hash-2x', 'hash-3x', 'hash-4x'],
};

let cwd: string;
let projectRoot: string;

beforeEach(() => {
  jest.clearAllMocks();
  cwd = process.cwd();
  projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'create-manifest-'));
  jest.mocked(createMetroServerAndBundleRequestAsync).mockResolvedValue({
    server: { end: jest.fn() },
    bundleRequest: {},
  } as any);
  jest.mocked(exportEmbedAssetsAsync).mockResolvedValue([assetWithNonIosScales] as any);
});

afterEach(() => {
  process.chdir(cwd);
  fs.rmSync(projectRoot, { recursive: true, force: true });
});

async function createManifestAsync(platform: 'ios' | 'android') {
  await createManifestForBuildAsync(platform, projectRoot, projectRoot);
  return JSON.parse(fs.readFileSync(path.join(projectRoot, 'app.manifest'), 'utf8'));
}

describe(createManifestForBuildAsync, () => {
  it('assigns each iOS scale the hash of its own file when non-iOS scales are filtered out', async () => {
    const manifest = await createManifestAsync('ios');
    expect(manifest.assets.map((asset: any) => [asset.scale, asset.packagerHash])).toEqual([
      [1, 'hash-1x'],
      [2, 'hash-2x'],
      [3, 'hash-3x'],
    ]);
  });

  it('assigns each Android scale the hash of its own file', async () => {
    const manifest = await createManifestAsync('android');
    expect(manifest.assets.map((asset: any) => [asset.scale, asset.packagerHash])).toEqual([
      [1, 'hash-1x'],
      [1.5, 'hash-1.5x'],
      [2, 'hash-2x'],
      [3, 'hash-3x'],
      [4, 'hash-4x'],
    ]);
  });

  it('assigns each duplicate iOS scale the hash of its own file', async () => {
    jest.mocked(exportEmbedAssetsAsync).mockResolvedValue([assetWithDuplicateScales] as any);
    const manifest = await createManifestAsync('ios');
    expect(manifest.assets.map((asset: any) => [asset.scale, asset.packagerHash])).toEqual([
      [1, 'hash-1x'],
      [1, 'hash-1x-duplicate'],
      [2, 'hash-2x'],
      [3, 'hash-3x'],
    ]);
  });

  it('assigns each duplicate Android scale the hash of its own file', async () => {
    jest.mocked(exportEmbedAssetsAsync).mockResolvedValue([assetWithDuplicateScales] as any);
    const manifest = await createManifestAsync('android');
    expect(manifest.assets.map((asset: any) => [asset.scale, asset.packagerHash])).toEqual([
      [1, 'hash-1x'],
      [1, 'hash-1x-duplicate'],
      [2, 'hash-2x'],
      [3, 'hash-3x'],
      [4, 'hash-4x'],
    ]);
  });

  it('assigns the iOS fallback scale the hash of its own file', async () => {
    jest
      .mocked(exportEmbedAssetsAsync)
      .mockResolvedValue([
        { ...assetWithNonIosScales, scales: [1.5, 4], fileHashes: ['hash-1.5x', 'hash-4x'] },
      ] as any);
    const manifest = await createManifestAsync('ios');
    expect(manifest.assets.map((asset: any) => [asset.scale, asset.packagerHash])).toEqual([
      [4, 'hash-4x'],
    ]);
  });

  describe('precomputed assets JSON sidecar', () => {
    it('builds app.manifest without starting Metro when a valid sidecar is provided', async () => {
      const sidecarPath = path.join(projectRoot, 'assets.json');
      fs.writeFileSync(
        sidecarPath,
        JSON.stringify({
          schemaVersion: 1,
          platform: 'android',
          dev: false,
          assets: [assetWithDuplicateScales],
        })
      );

      await createManifestForBuildAsync(
        'android',
        projectRoot,
        projectRoot,
        undefined,
        sidecarPath
      );
      const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, 'app.manifest'), 'utf8'));

      expect(createMetroServerAndBundleRequestAsync).not.toHaveBeenCalled();
      expect(exportEmbedAssetsAsync).not.toHaveBeenCalled();
      expect(manifest.assets.map((asset: any) => [asset.scale, asset.packagerHash])).toEqual([
        [1, 'hash-1x'],
        [1, 'hash-1x-duplicate'],
        [2, 'hash-2x'],
        [3, 'hash-3x'],
        [4, 'hash-4x'],
      ]);
    });

    it('falls back to Metro when the sidecar file does not exist', async () => {
      const missingPath = path.join(projectRoot, 'missing-assets.json');
      await createManifestForBuildAsync(
        'android',
        projectRoot,
        projectRoot,
        undefined,
        missingPath
      );

      expect(createMetroServerAndBundleRequestAsync).toHaveBeenCalledTimes(1);
      expect(exportEmbedAssetsAsync).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['corrupt JSON', '{not-json'],
      [
        'unsupported schemaVersion',
        JSON.stringify({ schemaVersion: 99, platform: 'android', dev: false, assets: [] }),
      ],
      [
        'mismatched platform',
        JSON.stringify({ schemaVersion: 1, platform: 'ios', dev: false, assets: [] }),
      ],
      [
        'mismatched dev mode',
        JSON.stringify({ schemaVersion: 1, platform: 'android', dev: true, assets: [] }),
      ],
      [
        'mismatched scales/fileHashes lengths',
        JSON.stringify({
          schemaVersion: 1,
          platform: 'android',
          dev: false,
          assets: [{ ...assetWithNonIosScales, fileHashes: ['only-one'] }],
        }),
      ],
      [
        'non-positive scale',
        JSON.stringify({
          schemaVersion: 1,
          platform: 'android',
          dev: false,
          assets: [{ ...assetWithNonIosScales, scales: [0], fileHashes: ['hash-0'] }],
        }),
      ],
      [
        'empty fileHash',
        JSON.stringify({
          schemaVersion: 1,
          platform: 'android',
          dev: false,
          assets: [{ ...assetWithNonIosScales, scales: [1], fileHashes: [''] }],
        }),
      ],
    ])('warns and falls back to Metro on invalid sidecar (%s)', async (_label, contents) => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const sidecarPath = path.join(projectRoot, 'bad-assets.json');
      fs.writeFileSync(sidecarPath, contents);

      try {
        await createManifestForBuildAsync(
          'android',
          projectRoot,
          projectRoot,
          undefined,
          sidecarPath
        );
        expect(warnSpy).toHaveBeenCalledTimes(1);
      } finally {
        warnSpy.mockRestore();
      }

      expect(createMetroServerAndBundleRequestAsync).toHaveBeenCalledTimes(1);
      expect(exportEmbedAssetsAsync).toHaveBeenCalledTimes(1);
    });

    it('filters iOS scales and normalizes monorepo ../ paths from sidecar without starting Metro', async () => {
      const sidecarPath = path.join(projectRoot, 'ios-assets.json');
      fs.writeFileSync(
        sidecarPath,
        JSON.stringify({
          schemaVersion: 1,
          platform: 'ios',
          dev: false,
          assets: [
            {
              ...assetWithNonIosScales,
              httpServerLocation: '/assets/../../packages/ui/icons',
            },
          ],
        })
      );

      await createManifestForBuildAsync('ios', projectRoot, projectRoot, undefined, sidecarPath);
      const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, 'app.manifest'), 'utf8'));

      expect(createMetroServerAndBundleRequestAsync).not.toHaveBeenCalled();
      expect(
        manifest.assets.map((asset: any) => [asset.scale, asset.packagerHash, asset.nsBundleDir])
      ).toEqual([
        [1, 'hash-1x', 'assets/__packages/ui/icons'],
        [2, 'hash-2x', 'assets/__packages/ui/icons'],
        [3, 'hash-3x', 'assets/__packages/ui/icons'],
      ]);
    });

    it('never requires expo/internal/unstable-expo-updates-cli-exports on the sidecar fast path', async () => {
      const sidecarPath = path.join(projectRoot, 'lazy-assets.json');
      fs.writeFileSync(
        sidecarPath,
        JSON.stringify({
          schemaVersion: 1,
          platform: 'android',
          dev: false,
          assets: [assetWithNonIosScales],
        })
      );

      await jest.isolateModulesAsync(async () => {
        jest.doMock('expo/internal/unstable-expo-updates-cli-exports', () => {
          throw new Error('Metro bridge should not be loaded on sidecar fast path');
        });
        const {
          createManifestForBuildAsync: isolatedCreateManifest,
        } = require('../createManifestForBuildAsync');
        await isolatedCreateManifest('android', projectRoot, projectRoot, undefined, sidecarPath);
      });

      const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, 'app.manifest'), 'utf8'));
      expect(manifest.assets).toHaveLength(5);
    });
  });
});
