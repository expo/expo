import type { ExpoConfig } from '@expo/config-types';
import fs from 'fs';
import path from 'path';

const MARKER_FILE_NAME = '.spm-injected.json';

/** Returns whether the app config enables Swift Package Manager for iOS. */
export function isSwiftPMEnabled(config: Pick<ExpoConfig, 'experiments' | 'ios'>): boolean {
  // `experiments.swiftPackageManager` is not in the generated ExpoConfig schema yet.
  const experiments: (ExpoConfig['experiments'] & { swiftPackageManager?: unknown }) | undefined =
    config.experiments;
  return experiments?.swiftPackageManager === true;
}

/**
 * Returns the marker that React Native's `setup-apple-spm.js` writes into each Xcode project it
 * sets up for Swift Package Manager, for the projects directly in `xcodeProjectsDir` that have a
 * `project.pbxproj`, in name order.
 */
export function getSwiftPMMarkerPaths(xcodeProjectsDir: string): string[] {
  let entries: string[];
  try {
    entries = fs.readdirSync(xcodeProjectsDir);
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.endsWith('.xcodeproj'))
    .sort((a, b) => a.localeCompare(b))
    .map((entry) => path.join(xcodeProjectsDir, entry))
    .filter((project) => fs.existsSync(path.join(project, 'project.pbxproj')))
    .map((project) => path.join(project, MARKER_FILE_NAME))
    .filter((marker) => fs.existsSync(marker));
}

/**
 * Returns the marker of the first project in `ios/` that React Native set up for Swift Package
 * Manager, or `null` when the iOS project does not use Swift Package Manager.
 */
export function getSwiftPMMarkerPath(projectRoot: string): string | null {
  return getSwiftPMMarkerPaths(path.join(projectRoot, 'ios'))[0] ?? null;
}
