import { IOSConfig, type XcodeProject } from '@expo/config-plugins';
import fs from 'fs';
import path from 'path';

/**
 * Returns the marker React Native writes to `ios/<name>.xcodeproj` when it sets up Swift Package
 * Manager, or `null` when the iOS project does not use Swift Package Manager.
 */
export function getSwiftPMMarkerPath(projectRoot: string): string | null {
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
      .map((entry) => path.join(iosDir, entry, '.spm-injected.json'))
      .find((marker) => fs.existsSync(marker)) ?? null
  );
}

/**
 * Returns the `project.pbxproj` that React Native set up for Swift Package Manager, which is the
 * one next to the marker, or the first project in `ios/` before the setup writes a marker.
 */
export function getSwiftPMPbxprojPath(projectRoot: string): string {
  const marker = getSwiftPMMarkerPath(projectRoot);
  return marker
    ? path.join(path.dirname(marker), 'project.pbxproj')
    : IOSConfig.Paths.getPBXProjectPath(projectRoot);
}

export function parseSwiftPMPbxproj(projectRoot: string, pbxprojPath: string): XcodeProject {
  const project = IOSConfig.XcodeUtils.getPbxproj(projectRoot);
  if (project.filepath !== pbxprojPath) {
    // @expo/config-plugins parses only the first project in ios/, and @expo/cli does not depend
    // on `xcode` to parse another one directly.
    project.filepath = pbxprojPath;
    project.parseSync();
  }
  return project;
}
