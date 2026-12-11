import { IOSConfig, type XcodeProject } from '@expo/config-plugins';
import path from 'path';

/**
 * Returns the `project.pbxproj` that React Native set up for Swift Package Manager, which is the
 * one next to the marker, or the first project in `ios/` before the setup writes a marker.
 */
export function getSwiftPMPbxprojPath(projectRoot: string): string {
  const marker = IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath(projectRoot);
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
