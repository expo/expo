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
 * Returns the `.xcodeproj` where React Native wrote its Swift Package Manager marker, or `null`
 * when the iOS project uses CocoaPods.
 */
export const findSwiftPMProject = (projectRoot: string): string | null => {
  const iosDir = path.join(projectRoot, 'ios');
  let entries: string[];
  try {
    entries = fs.readdirSync(iosDir);
  } catch {
    return null;
  }
  return (
    entries
      .filter((entry) => entry.endsWith('.xcodeproj'))
      .map((entry) => path.join(iosDir, entry))
      .find((project) => fs.existsSync(path.join(project, '.spm-injected.json'))) ?? null
  );
};

/**
 * Lists the React Native and Expo xcframeworks that the Swift Package Manager setup linked into
 * the app, from the `flavored-frameworks.json` manifest that React Native writes.
 */
export const readSwiftPMXCFrameworks = (
  projectRoot: string,
  buildConfiguration: BuildConfiguration
): SwiftPMXCFramework[] => {
  const xcframeworksDir = path.join(projectRoot, 'ios', 'build', 'xcframeworks');
  const manifestPath = path.join(xcframeworksDir, 'flavored-frameworks.json');
  if (!fs.existsSync(manifestPath)) {
    CLIError.handle('ios-swiftpm-xcframeworks-not-found', manifestPath);
  }

  const manifest: { frameworks: { frameworkName: string; artifactRelativePath: string }[] } =
    JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const flavorDir = path.join(xcframeworksDir, buildConfiguration.toLowerCase());

  return manifest.frameworks.map(({ frameworkName, artifactRelativePath }) => {
    const xcframeworkPath = path.join(flavorDir, artifactRelativePath);
    if (!fs.existsSync(xcframeworkPath)) {
      CLIError.handle('ios-swiftpm-xcframeworks-not-found', xcframeworkPath);
    }
    return { name: frameworkName, path: xcframeworkPath };
  });
};
