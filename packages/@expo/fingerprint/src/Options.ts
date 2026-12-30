import fs from 'fs/promises';
import type { Minimatch } from 'minimatch';
import os from 'os';
import path from 'path';

import { loadConfigAsync } from './Config';
import { satisfyExpoVersion } from './ExpoResolver';
import type { Config, NormalizedOptions, Options, Platform } from './Fingerprint.types';
import { DEFAULT_PRESET, resolvePreset } from './Presets';
import { resolveProjectWorkflowAsync } from './ProjectWorkflow';
import { appendIgnorePath, buildDirMatchObjects, buildPathMatchObjects } from './utils/Path';

export const FINGERPRINT_IGNORE_FILENAME = '.fingerprintignore';

export const DEFAULT_IGNORE_PATHS = [
  FINGERPRINT_IGNORE_FILENAME,
  // Android
  '**/android/build/**/*',
  '**/android/.cxx/**/*',
  '**/android/.gradle/**/*',
  '**/android/app/build/**/*',
  '**/android/app/.cxx/**/*',
  '**/android/app/.gradle/**/*',
  '**/android-annotation/build/**/*',
  '**/android-annotation/.cxx/**/*',
  '**/android-annotation/.gradle/**/*',
  '**/android-annotation-processor/build/**/*',
  '**/android-annotation-processor/.cxx/**/*',
  '**/android-annotation-processor/.gradle/**/*',

  // Often has different line endings, thus we have to ignore it
  '**/android/gradlew.bat',

  // Android gradle plugins
  '**/*-gradle-plugin/build/**/*',
  '**/*-gradle-plugin/.cxx/**/*',
  '**/*-gradle-plugin/.gradle/**/*',

  // iOS
  '**/ios/Pods/**/*',
  '**/ios/build/**/*',
  '**/ios/.xcode.env.local',
  '**/ios/**/project.xcworkspace',
  '**/ios/*.xcworkspace/xcuserdata/**/*',
  '**/.swiftpm/**/*',

  // System files that differ from machine to machine
  '**/.DS_Store',

  // Ignore all expo configs because we will read expo config in a HashSourceContents already
  'app.config.ts',
  'app.config.js',
  'app.config.json',
  'app.json',

  // Ignore CocoaPods generated files
  // https://github.com/expo/expo/blob/d0e39858ead9a194d90990f89903e773b9d33582/packages/expo-sqlite/ios/ExpoSQLite.podspec#L25-L36
  // https://github.com/expo/expo/blob/d0e39858ead9a194d90990f89903e773b9d33582/packages/expo-updates/ios/EXUpdates.podspec#L51-L58
  '**/node_modules/expo-sqlite/ios/sqlite3.[ch]',
  '**/node_modules/expo-updates/ios/EXUpdates/BSPatch/bspatch.c',

  // expo-modules-jsi has build artifacts
  '**/node_modules/expo-modules-jsi/apple/{Products,.build,.DerivedData,.generated}/**/*',

  // Ignore node binaries that might be platform dependent
  '**/node_modules/**/*.node',
  '**/node_modules/@img/sharp-*/**/*',
  '**/node_modules/sharp/{build,vendor}/**/*',

  // Precompiled autolinking patches for external packages
  '**/node_modules/**/*.podspec.json',
  // Ignore known 3rd party binaries artifacts
  // It happens mostly on iOS because the autolinking root is the whole package root as its podspec
  '**/node_modules/@shopify/react-native-skia/libs/**/*',
  '**/node_modules/react-native-skia/libs/**/*',
];

export const DEFAULT_SOURCE_SKIPS = resolvePreset(DEFAULT_PRESET).sourceSkips;

export async function normalizeOptionsAsync(
  projectRoot: string,
  options?: Options
): Promise<NormalizedOptions> {
  const config = await loadConfigAsync(projectRoot, options?.silent ?? false);
  const preset = resolvePreset(options?.preset ?? config?.preset ?? DEFAULT_PRESET);
  const ignorePathMatchObjects = await collectIgnorePathsAsync(
    projectRoot,
    config?.ignorePaths,
    options
  );
  const useCNGForPlatforms = await resolveUseCNGAsync(projectRoot, options, ignorePathMatchObjects);
  if (useCNGForPlatforms.android) {
    appendIgnorePath(ignorePathMatchObjects, 'android/**/*');
  }
  if (useCNGForPlatforms.ios) {
    appendIgnorePath(ignorePathMatchObjects, 'ios/**/*');
  }
  return {
    // Defaults, derived from the resolved preset
    platforms: ['android', 'ios'],
    concurrentIoLimit: os.cpus().length,
    hashAlgorithm: 'sha1',
    sourceSkips: preset.sourceSkips,
    nativeModuleSourceType: preset.nativeModuleSourceType,
    configPluginSourceType: preset.configPluginSourceType,
    // Options from config
    ...config,
    // Explicit options (any explicitly provided value replaces the preset default)
    ...Object.fromEntries(Object.entries(options ?? {}).filter(([_, v]) => v != null)),
    // These options are computed by both default and explicit options, so we put them last.
    enableReactImportsPatcher:
      options?.enableReactImportsPatcher ??
      config?.enableReactImportsPatcher ??
      satisfyExpoVersion(projectRoot, '<52.0.0') ??
      false,
    ignorePathMatchObjects,
    ignoreDirMatchObjects: buildDirMatchObjects(ignorePathMatchObjects),
    useCNGForPlatforms,
  };
}

async function collectIgnorePathsAsync(
  projectRoot: string,
  pathsFromConfig: Config['ignorePaths'],
  options: Options | undefined
): Promise<Minimatch[]> {
  const ignorePaths = [
    ...DEFAULT_IGNORE_PATHS,
    ...(pathsFromConfig ?? []),
    ...(options?.ignorePaths ?? []),
    ...(options?.dirExcludes?.map((dirExclude) => `${dirExclude}/**/*`) ?? []),
  ];

  const fingerprintIgnorePath = path.join(projectRoot, FINGERPRINT_IGNORE_FILENAME);
  try {
    const fingerprintIgnore = await fs.readFile(fingerprintIgnorePath, 'utf8');
    const fingerprintIgnoreLines = fingerprintIgnore.split('\n');
    for (const line of fingerprintIgnoreLines) {
      const trimmedLine = line.trim();
      if (trimmedLine) {
        ignorePaths.push(trimmedLine);
      }
    }
  } catch {}

  // NOTE(@kitten): CVE-2026-118764 does not apply here: fingerprint creates ignore matchers with
  // { dot: true }, leaving optimizationLevel at its default of 1. The vulnerable preprocessing
  // requires optimizationLevel >= 2, which fingerprint config does not expose.
  // https://github.com/advisories/GHSA-g3hv-75wg-m249
  return buildPathMatchObjects(ignorePaths);
}

async function resolveUseCNGAsync(
  projectRoot: string,
  options: Options | undefined,
  ignorePathMatchObjects: Minimatch[]
): Promise<Record<Platform, boolean>> {
  const results: Record<Platform, boolean> = {
    android: false,
    ios: false,
  };
  const platforms = options?.platforms ?? ['android', 'ios'];
  for (const platform of platforms) {
    const projectWorkflow = await resolveProjectWorkflowAsync(
      projectRoot,
      platform,
      ignorePathMatchObjects
    );
    results[platform] = projectWorkflow === 'managed';
  }
  return results;
}
