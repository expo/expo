import fs from 'node:fs';
import path from 'node:path';

import CLIError from './error';
import type { BuildConfiguration, IosConfig } from './types';

export interface SwiftPMXCFramework {
  /** Name the xcframework ships under (e.g. `hermesvm`). */
  name: string;
  /** Path of the xcframework in `ios/build/xcframeworks/<flavor>/`. It may be a symlink. */
  path: string;
}

export const getSwiftPMManifestPath = (projectRoot: string): string =>
  path.join(projectRoot, 'ios', 'build', 'xcframeworks', 'flavored-frameworks.json');

/**
 * Lists the React Native and Expo xcframeworks that the Swift Package Manager setup linked into
 * the app, from the `flavored-frameworks.json` manifest that React Native writes.
 */
export const readSwiftPMXCFrameworks = (
  projectRoot: string,
  buildConfiguration: BuildConfiguration
): SwiftPMXCFramework[] => {
  const manifestPath = getSwiftPMManifestPath(projectRoot);
  const xcframeworksDir = path.dirname(manifestPath);
  if (!fs.existsSync(manifestPath)) {
    CLIError.handle('ios-swiftpm-xcframeworks-not-found', manifestPath);
  }

  let manifest: unknown;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    CLIError.handle(
      'ios-swiftpm-manifest-invalid',
      `${manifestPath} (${(error as Error).message})`
    );
  }
  if (!isRecord(manifest) || !('version' in manifest)) {
    CLIError.handle('ios-swiftpm-manifest-invalid', `${manifestPath} (no format version)`);
    return [];
  }
  // The manifest is React Native's internal format, and React Native's own reader also rejects
  // every version except 1.
  if (manifest.version !== 1) {
    CLIError.handle(
      'ios-swiftpm-manifest-version-unsupported',
      `${manifestPath} (format version ${String(manifest.version)})`
    );
  }
  const { frameworks } = manifest;
  if (!Array.isArray(frameworks) || !frameworks.every(isManifestFramework)) {
    CLIError.handle(
      'ios-swiftpm-manifest-invalid',
      `${manifestPath} (no "frameworks" list with a name and a path for each framework)`
    );
    return [];
  }
  const flavorDir = path.join(xcframeworksDir, buildConfiguration.toLowerCase());

  return frameworks.map(({ frameworkName, artifactRelativePath }) => {
    const xcframeworkPath = path.join(flavorDir, artifactRelativePath);
    if (!fs.existsSync(xcframeworkPath)) {
      CLIError.handle('ios-swiftpm-xcframeworks-not-found', xcframeworkPath);
    }
    return { name: frameworkName, path: xcframeworkPath };
  });
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isManifestFramework = (
  value: unknown
): value is { frameworkName: string; artifactRelativePath: string } =>
  isRecord(value) &&
  typeof value.frameworkName === 'string' &&
  typeof value.artifactRelativePath === 'string';

const xcframeworksByConfig = new WeakMap<IosConfig, SwiftPMXCFramework[]>();

/**
 * Reads the manifest once for each `build:ios` run. React Native writes it during the Swift
 * Package Manager setup; the build phases only read it.
 */
export const getSwiftPMXCFrameworks = (config: IosConfig): SwiftPMXCFramework[] => {
  let xcframeworks = xcframeworksByConfig.get(config);
  if (!xcframeworks) {
    xcframeworks = readSwiftPMXCFrameworks(process.cwd(), config.buildConfiguration);
    xcframeworksByConfig.set(config, xcframeworks);
  }
  return xcframeworks;
};
