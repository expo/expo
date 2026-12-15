import { IOSConfig } from '@expo/config-plugins';
import type { SpawnResult } from '@expo/spawn-async';
import spawnAsync from '@expo/spawn-async';
import chalk from 'chalk';
import fs from 'fs';
import Module from 'module';
import path from 'path';

import { Log } from '../log';
import { env } from '../utils/env';
import { CommandError } from '../utils/errors';
import { logNewSection } from '../utils/ora';
import { getSwiftPMPbxprojPath, parseSwiftPMPbxproj } from './swiftPMProject';
import {
  mentionsInheritAppWiring,
  wireSwiftPMFrameworkTargets,
} from './wireSwiftPMFrameworkTargets';

// The command the template Podfile passes to `use_native_modules!`. Without it, React Native
// falls back to `@react-native-community/cli config`, which Expo projects do not install.
const AUTOLINKING_CONFIG_COMMAND = JSON.stringify([
  'node',
  '--no-warnings',
  '--eval',
  "require('expo/bin/autolinking')",
  'expo-modules-autolinking',
  'react-native-config',
  '--json',
  '--platform',
  'ios',
]);

const FRAMEWORK_TARGETS_FOLLOW_UP =
  'Then run `npx expo prebuild --platform ios` again to wire the framework targets that set EXPO_SPM_INHERIT_APP_WIRING, such as the expo-brownfield target. The command above wires only the app target.';
const CONFIGURE_PROJECT_PHASE_NAME = '[Expo] Configure project';
const MODULES_PROVIDERS_GROUP_NAME = 'ExpoModulesProviders';
// CocoaPods writes no Swift files to `Pods/Target Support Files`, so any `.swift` file there is
// the modules provider, whatever the `providerName` autolinking option names it.
const PODS_MODULES_PROVIDER_PATH = /^(\.\.\/)*Pods\/Target Support Files\/[^/]+\/[^/]+\.swift$/;
const COCOAPODS_LEFTOVER_PATTERN = new RegExp(
  `${CONFIGURE_PROJECT_PHASE_NAME.replace(/[[\]]/g, '\\$&')}|${MODULES_PROVIDERS_GROUP_NAME}|Pods/Target Support Files/[^/\\n]+/[^/\\n]+\\.swift`
);

/**
 * Throws when the iOS project uses Swift Package Manager although the app config does not enable
 * it, so CocoaPods never runs against a Swift Package Manager project.
 */
export function assertNoSwiftPMMarker(projectRoot: string): void {
  const marker = IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath(projectRoot);
  if (marker) {
    throw new CommandError(
      'SWIFTPM_NOT_ENABLED',
      `The iOS project uses Swift Package Manager (${path.relative(projectRoot, marker)} exists), but experiments.swiftPackageManager is not enabled in the app config. To keep Swift Package Manager, add "experiments": { "swiftPackageManager": true } to the app config. To switch back to CocoaPods, run \`npx expo prebuild --clean\` to regenerate the iOS project.`
    );
  }
}

/**
 * Sets up the iOS project with Swift Package Manager instead of CocoaPods, or updates an existing
 * setup, with React Native's `setup-apple-spm.js`. Prints the command instead when it cannot run here.
 */
export async function setupSwiftPMAsync(
  projectRoot: string,
  { install }: { install: boolean }
): Promise<void> {
  const reactNativeDir = resolveReactNativeDir(projectRoot);
  const script = reactNativeDir && resolveSetupAppleSpmScript(reactNativeDir);
  const args = [
    ...(IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath(projectRoot)
      ? ['update']
      : ['add', '--deintegrate']),
    '--yes',
    '--config-command',
    AUTOLINKING_CONFIG_COMMAND,
  ];
  const retryCommand = formatShellCommand([
    'node',
    script
      ? path.relative(projectRoot, script).split(path.sep).join('/')
      : 'node_modules/react-native/scripts/setup-apple-spm.js',
    ...args,
  ]);
  const hasFrameworkTargetsToWire = mentionsInheritAppWiring(getSwiftPMPbxprojPath(projectRoot));

  const isMacOS = process.platform === 'darwin';
  // With `--no-install`, the packages may not be installed yet, so a missing react-native is not an error.
  if (!isMacOS || (!install && !reactNativeDir)) {
    // Removing these items does not need macOS, and a later `pod install` adds them back if the
    // project stays on CocoaPods.
    removeExpoCocoaPodsIntegrationOrThrow(projectRoot);
    Log.log(
      !isMacOS
        ? 'Skipped setting up Swift Package Manager for iOS because it requires macOS. On a Mac, run this command in the project directory:'
        : 'Skipped setting up Swift Package Manager for iOS because react-native was not found. Install the packages, then run this command in the project directory:'
    );
    Log.log(chalk.bold(`  ${retryCommand}`));
    if (hasFrameworkTargetsToWire) {
      Log.log(FRAMEWORK_TARGETS_FOLLOW_UP);
    }
    return;
  }

  if (!script) {
    throw new CommandError(
      'SWIFTPM_UNSUPPORTED',
      `Could not set up Swift Package Manager for iOS because this project's React Native version does not include react-native/scripts/setup-apple-spm.js. Swift Package Manager requires React Native 0.88 or later. Upgrade react-native, or remove experiments.swiftPackageManager from the app config and run \`npx expo prebuild --clean\` to use CocoaPods.`
    );
  }

  const step = logNewSection('Setting up Swift Package Manager for iOS');
  try {
    await spawnAsync(process.execPath, [script, ...args], {
      cwd: projectRoot,
      stdio: env.EXPO_DEBUG ? 'inherit' : 'pipe',
    });
  } catch (error) {
    step.fail('Failed to set up Swift Package Manager for iOS');
    const { stderr, stdout } = error as Partial<SpawnResult>;
    const output = (stderr || stdout || (error as Error).message).trim();
    throw new CommandError(
      'SWIFTPM_SETUP_FAILED',
      [
        `Could not set up Swift Package Manager for iOS because React Native's setup-apple-spm.js failed:`,
        output,
        '',
        `Fix the error above, then run this command in the project directory to finish the setup:`,
        `  ${retryCommand}`,
        ...(hasFrameworkTargetsToWire ? [FRAMEWORK_TARGETS_FOLLOW_UP] : []),
      ].join('\n')
    );
  }
  removeExpoCocoaPodsIntegrationOrThrow(projectRoot, step);
  try {
    wireSwiftPMFrameworkTargets(projectRoot);
  } catch (error) {
    step.fail('Failed to wire Swift Package Manager into the framework targets');
    throw new CommandError(
      'SWIFTPM_FRAMEWORK_WIRING_FAILED',
      [
        `Swift Package Manager is set up for the iOS app target, but its dependencies could not be copied to the framework targets that set EXPO_SPM_INHERIT_APP_WIRING:`,
        (error as Error).message,
        '',
        `Fix the error above, then run \`npx expo prebuild --platform ios\` again.`,
      ].join('\n')
    );
  }
  step.succeed('Set up Swift Package Manager for iOS');
}

function removeExpoCocoaPodsIntegrationOrThrow(
  projectRoot: string,
  step?: { fail(text: string): unknown }
): void {
  try {
    removeExpoCocoaPodsIntegration(projectRoot);
  } catch (error) {
    step?.fail('Failed to remove the CocoaPods integration from the Xcode project');
    throw new CommandError(
      'SWIFTPM_COCOAPODS_CLEANUP_FAILED',
      [
        `${step ? 'Swift Package Manager is set up for iOS, but the' : 'Could not set up Swift Package Manager for iOS because the'} CocoaPods items that Expo added to the Xcode project could not be removed because reading or writing the project failed:`,
        (error as Error).message,
        '',
        `Remove the "${CONFIGURE_PROJECT_PHASE_NAME}" build phase and the ${MODULES_PROVIDERS_GROUP_NAME} group from the Xcode project, or run \`npx expo prebuild --clean\` to regenerate the iOS project.`,
      ].join('\n')
    );
  }
}

/**
 * Removes what Expo's CocoaPods integration added to the Xcode project and points into `Pods/`:
 * the `[Expo] Configure project` build phase, the modules provider source file, and the
 * `ExpoModulesProviders` groups that held it.
 * React Native's `setup-apple-spm.js` deletes `Pods/` but does not know about these items.
 */
function removeExpoCocoaPodsIntegration(projectRoot: string): void {
  const pbxprojPath = getSwiftPMPbxprojPath(projectRoot);
  if (!COCOAPODS_LEFTOVER_PATTERN.test(fs.readFileSync(pbxprojPath, 'utf8'))) {
    return;
  }
  const project = parseSwiftPMPbxproj(projectRoot, pbxprojPath);
  const objects: Record<string, Record<string, any>> = project.hash.project.objects;
  const unquote = (value: unknown) => String(value).replace(/^"(.*)"$/, '$1');
  // Sections pair each uuid with a `<uuid>_comment` string, which is not an object.
  const entriesOf = (section: Record<string, any> = {}): [string, any][] =>
    Object.entries(section).filter(([uuid]) => !uuid.endsWith('_comment'));
  const remove = (section: Record<string, any>, uuid: string) => {
    delete section[uuid];
    delete section[`${uuid}_comment`];
  };
  // Removes the group when it has no children left, after removing its empty subgroups first.
  const removeIfEmpty = (groupUuid: string): boolean => {
    const group = objects.PBXGroup![groupUuid];
    group.children = group.children?.filter(
      (ref: any) => !(objects.PBXGroup![ref.value] && removeIfEmpty(ref.value))
    );
    if (group.children?.length) {
      return false;
    }
    remove(objects.PBXGroup!, groupUuid);
    return true;
  };
  let changed = false;

  for (const [uuid, phase] of entriesOf(objects.PBXShellScriptBuildPhase)) {
    if (unquote(phase.name) !== CONFIGURE_PROJECT_PHASE_NAME) {
      continue;
    }
    remove(objects.PBXShellScriptBuildPhase!, uuid);
    for (const [, target] of entriesOf(objects.PBXNativeTarget)) {
      target.buildPhases = target.buildPhases?.filter((ref: any) => ref.value !== uuid);
    }
    changed = true;
  }

  for (const [fileUuid, fileReference] of entriesOf(objects.PBXFileReference)) {
    if (!PODS_MODULES_PROVIDER_PATH.test(unquote(fileReference.path))) {
      continue;
    }
    remove(objects.PBXFileReference!, fileUuid);
    for (const [buildFileUuid, buildFile] of entriesOf(objects.PBXBuildFile)) {
      if (buildFile.fileRef !== fileUuid) {
        continue;
      }
      remove(objects.PBXBuildFile!, buildFileUuid);
      for (const [, phase] of entriesOf(objects.PBXSourcesBuildPhase)) {
        phase.files = phase.files?.filter((ref: any) => ref.value !== buildFileUuid);
      }
    }
    for (const [, group] of entriesOf(objects.PBXGroup)) {
      group.children = group.children?.filter((ref: any) => ref.value !== fileUuid);
    }
    changed = true;
  }

  for (const [groupUuid, group] of entriesOf(objects.PBXGroup)) {
    if (unquote(group.name) === MODULES_PROVIDERS_GROUP_NAME && removeIfEmpty(groupUuid)) {
      for (const [, parent] of entriesOf(objects.PBXGroup)) {
        parent.children = parent.children?.filter((ref: any) => ref.value !== groupUuid);
      }
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(project.filepath, project.writeSync());
  }
}

function resolveReactNativeDir(projectRoot: string): string | null {
  try {
    return path.dirname(
      Module.createRequire(path.join(projectRoot, 'package.json')).resolve(
        'react-native/package.json'
      )
    );
  } catch {
    return null;
  }
}

function resolveSetupAppleSpmScript(reactNativeDir: string): string | null {
  const script = path.join(reactNativeDir, 'scripts', 'setup-apple-spm.js');
  return fs.existsSync(script) ? script : null;
}

function formatShellCommand(argv: string[]): string {
  return argv
    .map((arg) => (/^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`))
    .join(' ');
}
