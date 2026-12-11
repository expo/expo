import fs from 'node:fs';
import path from 'node:path';

import CLIError from './error';
import type { BuildConfiguration } from './types';

export interface SwiftPMXCFramework {
  /** Name the xcframework ships under (e.g. `hermesvm`). */
  name: string;
  /** Path of the xcframework in `ios/build/xcframeworks/<flavor>/`. It may be a symlink. */
  path: string;
}

/**
 * Lists the React Native and Expo xcframeworks that the Swift Package Manager setup linked into
 * the app, from the `flavored-frameworks.json` manifest that React Native writes.
 */
export const getSwiftPMManifestPath = (projectRoot: string): string =>
  path.join(projectRoot, 'ios', 'build', 'xcframeworks', 'flavored-frameworks.json');

export const readSwiftPMXCFrameworks = (
  projectRoot: string,
  buildConfiguration: BuildConfiguration
): SwiftPMXCFramework[] => {
  const manifestPath = getSwiftPMManifestPath(projectRoot);
  const xcframeworksDir = path.dirname(manifestPath);
  if (!fs.existsSync(manifestPath)) {
    CLIError.handle('ios-swiftpm-xcframeworks-not-found', manifestPath);
  }

  const manifest: {
    version: unknown;
    frameworks: { frameworkName: string; artifactRelativePath: string }[];
  } = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  // The manifest is React Native's internal format, and React Native's own reader also rejects
  // every version except 1.
  if (manifest.version !== 1) {
    CLIError.handle(
      'ios-swiftpm-manifest-version-unsupported',
      `${manifestPath} (format version ${String(manifest.version)})`
    );
  }
  const flavorDir = path.join(xcframeworksDir, buildConfiguration.toLowerCase());

  return manifest.frameworks.map(({ frameworkName, artifactRelativePath }) => {
    const xcframeworkPath = path.join(flavorDir, artifactRelativePath);
    if (!fs.existsSync(xcframeworkPath)) {
      CLIError.handle('ios-swiftpm-xcframeworks-not-found', xcframeworkPath);
    }
    return { name: frameworkName, path: xcframeworkPath };
  });
};
