import type { HashedAssetData } from '@expo/metro-config/build/transform-worker/getAssets';
import { drawableFileTypes, getAndroidResourceIdentifier } from '@react-native/asset-utils';
import crypto from 'crypto';
import type { EmbeddedManifest } from 'expo-manifests';
import { resolveEntryPoint } from 'expo/config/paths';
import fs from 'fs';
import path from 'path';

import { filterPlatformAssetScales } from './filterPlatformAssetScales';

// Keep in sync with `ASSETS_JSON_SCHEMA_VERSION` in `packages/@expo/cli/src/export/embed/exportEmbedAsync.ts`.
const ASSETS_JSON_SCHEMA_VERSION = 1;

type ManifestAssetInput = Pick<
  HashedAssetData,
  'name' | 'type' | 'scales' | 'fileHashes' | 'httpServerLocation'
>;

interface PrecomputedAssetsJson {
  schemaVersion: number;
  platform: string;
  dev: boolean;
  assets: unknown[];
}

function isValidPrecomputedAsset(asset: unknown): asset is ManifestAssetInput {
  if (!asset || typeof asset !== 'object') {
    return false;
  }
  const candidate = asset as Record<string, unknown>;
  return (
    typeof candidate.name === 'string' &&
    typeof candidate.type === 'string' &&
    typeof candidate.httpServerLocation === 'string' &&
    Array.isArray(candidate.scales) &&
    candidate.scales.length > 0 &&
    candidate.scales.every(
      (scale) => typeof scale === 'number' && Number.isFinite(scale) && scale > 0
    ) &&
    Array.isArray(candidate.fileHashes) &&
    candidate.fileHashes.every((hash) => typeof hash === 'string' && hash.length > 0) &&
    candidate.scales.length === candidate.fileHashes.length
  );
}

function readPrecomputedAssets(
  assetsJsonPath: string | undefined,
  platform: 'ios' | 'android',
  dev: boolean
): ManifestAssetInput[] | null {
  if (!assetsJsonPath || !fs.existsSync(assetsJsonPath)) {
    return null;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(assetsJsonPath, 'utf8')) as PrecomputedAssetsJson;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.schemaVersion !== ASSETS_JSON_SCHEMA_VERSION ||
      parsed.platform !== platform ||
      parsed.dev !== dev ||
      !Array.isArray(parsed.assets) ||
      !parsed.assets.every(isValidPrecomputedAsset)
    ) {
      console.warn(
        `[expo-updates] Ignoring invalid or mismatched precomputed assets JSON at ${assetsJsonPath}; falling back to Metro.`
      );
      return null;
    }
    return parsed.assets;
  } catch (error: any) {
    console.warn(
      `[expo-updates] Failed to read precomputed assets JSON at ${assetsJsonPath} (${error?.message ?? error}); falling back to Metro.`
    );
    return null;
  }
}

export async function createManifestForBuildAsync(
  platform: 'ios' | 'android',
  projectRoot: string,
  destinationDir: string,
  entryFileArg?: string,
  assetsJsonPath?: string
): Promise<void> {
  const resolvedAssetsJsonPath = assetsJsonPath ? path.resolve(assetsJsonPath) : undefined;
  process.chdir(projectRoot);

  const dev = process.env.CONFIGURATION === 'Debug'; // ensures debug assets packaged correctly for iOS and native debug

  let assets: ManifestAssetInput[] | null = readPrecomputedAssets(
    resolvedAssetsJsonPath,
    platform,
    dev
  );

  if (!assets) {
    const entryFile =
      entryFileArg ||
      process.env.ENTRY_FILE ||
      resolveEntryPoint(projectRoot, { platform }) ||
      'index.js';

    const options = {
      platform,
      entryFile,
      minify: false,
      dev,
      sourcemapUseAbsolutePath: false,
      resetCache: false,
    };

    // Lazy-load the Metro bridge so the precomputed assets sidecar fast path never imports Metro.
    const {
      createMetroServerAndBundleRequestAsync,
      exportEmbedAssetsAsync,
    }: typeof import('expo/internal/unstable-expo-updates-cli-exports') = require('expo/internal/unstable-expo-updates-cli-exports');

    const { server, bundleRequest } = await createMetroServerAndBundleRequestAsync(
      projectRoot,
      options
    );

    try {
      assets = await exportEmbedAssetsAsync(server, bundleRequest, projectRoot, options);
    } catch (e: any) {
      throw new Error(
        "Error loading assets JSON from Metro. Ensure you've followed all expo-updates installation steps correctly. " +
          e.message
      );
    } finally {
      server.end();
    }
  }

  const manifest: EmbeddedManifest = {
    id: crypto.randomUUID(),
    commitTime: new Date().getTime(),
    assets: [],
  };

  assets.forEach(function (asset) {
    if (!asset.fileHashes) {
      throw new Error(
        'The hashAssetFiles Metro plugin is not configured. You need to add a metro.config.js to your project that configures Metro to use this plugin. See https://github.com/expo/expo/blob/main/packages/expo-updates/README.md#metroconfigjs for an example.'
      );
    }
    const platformScales = new Set(filterPlatformAssetScales(platform, asset.scales));
    asset.scales.forEach(function (scale, index) {
      if (!platformScales.has(scale)) {
        return;
      }
      const baseAssetInfoForManifest = {
        name: asset.name,
        type: asset.type,
        scale,
        packagerHash: asset.fileHashes[index],
        subdirectory: asset.httpServerLocation,
      };
      if (platform === 'ios') {
        manifest.assets.push({
          ...baseAssetInfoForManifest,
          nsBundleDir: getIosDestinationDir(asset),
          nsBundleFilename: scale === 1 ? asset.name : asset.name + '@' + scale + 'x',
        });
      } else if (platform === 'android') {
        manifest.assets.push({
          ...baseAssetInfoForManifest,
          scales: asset.scales,
          resourcesFilename: getAndroidResourceIdentifier(asset),
          resourcesFolder: getAndroidResourceFolderName(asset),
        });
      }
    });
  });

  fs.writeFileSync(path.join(destinationDir, 'app.manifest'), JSON.stringify(manifest));
}

function getAndroidResourceFolderName(asset: ManifestAssetInput) {
  return drawableFileTypes.has(asset.type) ? 'drawable' : 'raw';
}

function getIosDestinationDir(asset: ManifestAssetInput) {
  // react-native-cli replaces `..` with `_` when embedding assets in the iOS app bundle
  // https://github.com/react-native-community/cli/blob/0a93be1a42ed1fb05bb0ebf3b82d58b2dd920614/packages/cli/src/commands/bundle/getAssetDestPathIOS.ts
  return getBasePath(asset).replace(/\.\.\//g, '_');
}

function getBasePath(asset: ManifestAssetInput) {
  const basePath = asset.httpServerLocation;
  return basePath.startsWith('/') ? basePath.slice(1) : basePath;
}
