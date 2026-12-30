import type { XcodeProject } from 'expo/config-plugins';
import { readdirSync } from 'node:fs';

import type { Group, PbxGroup, PbxNativeTarget, PbxNativeTargetSection, Target } from '../types';
import { Constants } from './constants';

export const createFramework = (
  project: XcodeProject,
  targetName: string,
  bundleIdentifier: string
): Target => {
  return project.addTarget(
    targetName,
    Constants.Target.Framework,
    targetName,
    // @ts-expect-error: TODO(@kitten): This was untyped before, now this errors as an excessive argument
    bundleIdentifier
  ) as unknown as Target;
};

export const getGroupByUUID = (project: XcodeProject, uuid: string): PbxGroup => {
  return project.getPBXGroupByKey(uuid) as unknown as PbxGroup;
};

export const createGroup = (
  project: XcodeProject,
  name: string,
  path: string,
  files: string[] = []
): Group => {
  const group = project.addPbxGroup(files, name, path, '"<group>"') as unknown as Group;
  const mainGroup = getGroupByUUID(project, project.getFirstProject().firstProject.mainGroup);

  mainGroup.children = [...mainGroup.children, { value: group.uuid, comment: name }];

  return group;
};

export const configureBuildPhases = (
  project: XcodeProject,
  target: Target,
  targetName: string,
  projectName: string,
  files: string[] = [],
  embeddedBundle: boolean = false
) => {
  if (embeddedBundle) {
    project.addBuildPhase(
      [],
      Constants.BuildPhase.Script,
      'Bundle Expo brownfield code and images',
      target.uuid,
      {
        shellPath: '/bin/bash',
        shellScript: `set -e
for env_file in "$PROJECT_DIR/.xcode.env" "$PROJECT_DIR/.xcode.env.local"; do
  if [[ -f "$env_file" ]]; then
    source "$env_file"
  fi
done
export NODE_BINARY="\${NODE_BINARY:-node}"
export PROJECT_ROOT="\${PROJECT_ROOT:-$PROJECT_DIR/..}"
cd "$PROJECT_ROOT"
BROWNFIELD_DIR="$("$NODE_BINARY" --print "require('path').dirname(require.resolve('expo-brownfield/package.json'))")"
/bin/bash "$BROWNFIELD_DIR/scripts/ios/bundle.sh"
`,
      },
      Constants.Utils.XCEmptyString
    );
  } else {
    const mainTarget = findNativeTargetSection(
      project,
      (target) => target.productType === Constants.Target.ApplicationProductType
    );

    const bundlePhase = mainTarget.buildPhases.find((phase) =>
      phase.comment.includes(Constants.BuildPhase.RNBundlePhase)
    );
    if (!bundlePhase) {
      throw new Error(
        `'${Constants.BuildPhase.RNBundlePhase}' build phase cannot be found in main target build phases`
      );
    }

    target.pbxNativeTarget.buildPhases.push(bundlePhase);
  }

  project.addBuildPhase(
    files,
    Constants.BuildPhase.Sources,
    target.pbxNativeTarget.name,
    target.uuid,
    Constants.Target.Framework,
    Constants.Utils.XCEmptyString
  );
};

export const configureBuildSettings = (
  project: XcodeProject,
  targetName: string,
  currentProjectVersion: string,
  bundleIdentifier: string,
  version: string = '1.0'
) => {
  const commonBuildSettings = getCommonBuildSettings(
    targetName,
    currentProjectVersion,
    bundleIdentifier,
    version
  );

  const buildConfigurationList = [
    {
      name: 'Debug',
      isa: 'XCBuildConfiguration',
      buildSettings: {
        ...commonBuildSettings,
      },
    },
    {
      name: 'Release',
      isa: 'XCBuildConfiguration',
      buildSettings: {
        ...commonBuildSettings,
      },
    },
  ];

  const configurationList = project.addXCConfigurationList(
    buildConfigurationList,
    'Release',
    'Build configuration list for PBXNativeTarget'
  );

  const nativeTargetSection = project.pbxNativeTargetSection();

  const destTargetKey = Object.keys(nativeTargetSection).find(
    (key) =>
      !key.endsWith('_comment') &&
      nativeTargetSection[key]!.productType !== Constants.Target.ApplicationProductType
  );
  // TODO(@kitten): This was untyped before, so didn't catch `destTargetKey === undefined`, fix the non-null here
  const destTarget = nativeTargetSection[destTargetKey!]!;
  // TODO(@kitten): The uuid is typed as unknown in the typings
  destTarget.buildConfigurationList = configurationList.uuid as string;
};

const getCommonBuildSettings = (
  targetName: string,
  currentProjectVersion: string,
  bundleIdentifier: string,
  version: string
): Record<string, string> => {
  return {
    /* ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME = AccentColor;
    ASSETCATALOG_COMPILER_WIDGET_BACKGROUND_COLOR_NAME = WidgetBackground;
    CLANG_ANALYZER_NONNULL = YES;
    CLANG_ANALYZER_NUMBER_OBJECT_CONVERSION = YES_AGGRESSIVE;
    CLANG_CXX_LANGUAGE_STANDARD = "gnu++20";
    CLANG_ENABLE_OBJC_WEAK = YES;
    CLANG_WARN_DOCUMENTATION_COMMENTS = YES;
    CLANG_WARN_QUOTED_INCLUDE_IN_FRAMEWORK_HEADER = YES;
    CLANG_WARN_UNGUARDED_AVAILABILITY = YES_AGGRESSIVE;
    CODE_SIGN_STYLE = Automatic;
    DEBUG_INFORMATION_FORMAT = dwarf;
    DEVELOPMENT_TEAM = ;
    GCC_C_LANGUAGE_STANDARD = gnu11;
    MTL_ENABLE_DEBUG_INFO = INCLUDE_SOURCE;
    MTL_FAST_MATH = YES;
    SWIFT_ACTIVE_COMPILATION_CONDITIONS = DEBUG;
    SWIFT_EMIT_LOC_STRINGS = YES;
    SWIFT_OPTIMIZATION_LEVEL = "-Onone"; */
    PRODUCT_NAME: `"$(TARGET_NAME)"`,
    SWIFT_VERSION: '5.0',
    OTHER_SWIFT_FLAGS: '"$(inherited) -enable-upcoming-feature ImportObjcForwardDeclarations"',
    TARGETED_DEVICE_FAMILY: `"1,2"`,
    INFOPLIST_FILE: `${targetName}/Info.plist`,
    CURRENT_PROJECT_VERSION: `"${currentProjectVersion}"`,
    LD_RUNPATH_SEARCH_PATHS:
      '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
    DYLIB_INSTALL_NAME_BASE: '"@rpath"',
    // IPHONEOS_DEPLOYMENT_TARGET: `"${deploymentTarget}"`,
    PRODUCT_BUNDLE_IDENTIFIER: `"${bundleIdentifier}"`,
    GENERATE_INFOPLIST_FILE: `"YES"`,
    INFOPLIST_KEY_CFBundleDisplayName: targetName,
    INFOPLIST_KEY_NSHumanReadableCopyright: `""`,
    INFOPLIST_KEY_CFBundleShortVersionString: `"${version}"`,
    MARKETING_VERSION: `"${version}"`,
    SWIFT_OPTIMIZATION_LEVEL: `"-Onone"`,
    CODE_SIGN_ENTITLEMENTS: `"${targetName}/${targetName}.entitlements"`,
    // DEVELOPMENT_TEAM: `""`,
    DEFINES_MODULE: '"YES"',
    BUILD_LIBRARY_FOR_DISTRIBUTION: '"YES"',
    USER_SCRIPT_SANDBOXING: '"NO"',
    SKIP_INSTALL: '"NO"',
    ENABLE_MODULE_VERIFIER: '"NO"',
    GCC_SYMBOLS_PRIVATE_EXTERN: '"YES"',
    // Under Swift Package Manager, `expo prebuild` copies the app target's package wiring to
    // framework targets with this setting. CocoaPods ignores it.
    EXPO_SPM_INHERIT_APP_WIRING: 'YES',
  };
};

export const inferProjectName = (platformProjectRoot: string): string => {
  const files = readdirSync(platformProjectRoot);
  const xcodeproj = files.find((file) => file.endsWith('.xcodeproj'));

  if (!xcodeproj) {
    throw new Error(
      `Error: Failed to infer the Xcode project name
      \`config.modRequest.projectName\` is undefined and .xcodeproj cannot be found at \`platformProjectRoot\``
    );
  }

  return xcodeproj.replace('.xcodeproj', '');
};

const findNativeTargetSection = (
  project: XcodeProject,
  predicate: (target: PbxNativeTarget) => boolean
): PbxNativeTarget => {
  const nativeTargetSection = project.pbxNativeTargetSection() as unknown as PbxNativeTargetSection;
  const key = Object.keys(nativeTargetSection).find(
    (key) =>
      !key.endsWith('_comment') &&
      typeof nativeTargetSection[key] !== 'string' &&
      predicate(nativeTargetSection[key] as unknown as PbxNativeTarget)
  );

  if (!key) {
    throw new Error(
      'Native target key matching predicate cannot be found in native target section of PBXProj'
    );
  }

  return nativeTargetSection[key] as unknown as PbxNativeTarget;
};
