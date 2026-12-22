import { IOSConfig } from '@expo/config-plugins';
import fs from 'fs';
import path from 'path';

import { hasRequiredIOSFilesAsync } from '../../prebuild/clearNativeFolder';
import type { ProjectInfo, XcodeConfiguration } from '../../run/ios/XcodeBuild.types';
import { resolveNativeSchemePropsAsync } from '../../run/ios/options/resolveNativeScheme';
import { resolveXcodeProject } from '../../run/ios/options/resolveXcodeProject';
import type { Device, OSType } from '../../start/platforms/ios/simctl';
import { isOSType } from '../../start/platforms/ios/simctl';
import { CommandError } from '../../utils/errors';
import type { ResolvedOptions } from '../resolveOptions';
import { resolveOutputDir } from '../resolveOptions';
import { resolveSimulatorAsync } from './resolveSimulator';

export type BuildProps = ResolvedOptions & {
  configuration: XcodeConfiguration;
  xcodeProject: ProjectInfo;
  scheme: string;
  osType: OSType;
  simulator?: Device;
};

export async function resolveOptionsAsync(
  projectRoot: string,
  options: ResolvedOptions
): Promise<BuildProps> {
  const configuration: XcodeConfiguration = options.mode === 'production' ? 'Release' : 'Debug';
  const xcodeProject = await resolveXcodeProject(projectRoot);
  if (!(await hasRequiredIOSFilesAsync(projectRoot))) {
    throw new CommandError(
      'IOS_MALFORMED',
      'The ios project is malformed. You can regenerate it with `npx expo prebuild`'
    );
  }
  if (
    fs.existsSync(path.join(projectRoot, 'ios', 'Podfile')) &&
    !fs.existsSync(path.join(projectRoot, 'ios', 'Pods')) &&
    !IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath(projectRoot)
  ) {
    throw new CommandError(
      'PODS_NOT_INSTALLED',
      'The ios project has no installed CocoaPods. Run `npx pod-install` to install them.'
    );
  }
  const { osType: schemeOsType, name: scheme } = await resolveNativeSchemePropsAsync(
    projectRoot,
    { configuration },
    xcodeProject
  ).catch((error) => {
    if (error.message === 'Could not find any signable targets in project.pbxproj') {
      throw new CommandError(
        'IOS_MALFORMED',
        'The ios project has no app target. You can regenerate it with `npx expo prebuild`'
      );
    }
    throw error;
  });
  const osType: OSType = isOSType(schemeOsType) ? (schemeOsType as OSType) : 'iOS';
  if (osType !== 'iOS') {
    throw new CommandError(
      'UNSUPPORTED_OS_TYPE',
      `The ${scheme} scheme builds a ${osType} app. compile:ios only supports iOS apps for now. Use \`npx expo run:ios\` to build it.`
    );
  }

  return {
    ...options,
    outputDir: resolveOutputDir(projectRoot, options.outputDir),
    configuration,
    xcodeProject,
    scheme,
    osType,
    simulator: options.device ? await resolveSimulatorAsync(options.device) : undefined,
  };
}
