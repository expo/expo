import type { ExpoConfig } from '@expo/config';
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
// Build phases that CocoaPods or Expo's CocoaPods integration add to the Xcode project. The bare
// template ships `[CP] Check Pods Manifest.lock` and `[CP] Copy Pods Resources` without CocoaPods
// being installed, so removing them here keeps a fresh SwiftPM project buildable when
// `--deintegrate` is not passed.
const COCOAPODS_BUILD_PHASE_NAMES = new Set([
  CONFIGURE_PROJECT_PHASE_NAME,
  '[CP] Check Pods Manifest.lock',
  '[CP] Copy Pods Resources',
  '[CP] Embed Pods Frameworks',
  '[CP] Copy XCFrameworks',
  '[CP] Copy dSYMs',
]);
const MODULES_PROVIDERS_GROUP_NAME = 'ExpoModulesProviders';
// CocoaPods writes no Swift files to `Pods/Target Support Files`, so any `.swift` file there is
// the modules provider, whatever the `providerName` autolinking option names it.
const PODS_MODULES_PROVIDER_PATH = /^(\.\.\/)*Pods\/Target Support Files\/[^/]+\/[^/]+\.swift$/;
// Mirrors `pbxprojUsesCocoaPods` in React Native's `scripts/setup-apple-spm.js`: `setup-apple-spm.js
// add` rejects a project whose `project.pbxproj` references `Pods-*.xcconfig` unless `--deintegrate`
// is passed.
const COCOAPODS_XCCONFIG_PATTERN = /\bPods[-/][^\n]*\.xcconfig\b/;
const COCOAPODS_LEFTOVER_PATTERN = new RegExp(
  `${[...COCOAPODS_BUILD_PHASE_NAMES].map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}|${MODULES_PROVIDERS_GROUP_NAME}|Pods/Target Support Files/[^/\\n]+/[^/\\n]+\\.swift`
);

/**
 * Returns whether prebuild sets up iOS with Swift Package Manager. Throws when the app config
 * enables Swift Package Manager (`ios.useCocoaPods: false`), the iOS project does not use Swift
 * Package Manager yet, and the project's React Native cannot set it up.
 */
export function shouldUseSwiftPM(
  projectRoot: string,
  exp: ExpoConfig,
  { install }: { install: boolean }
): boolean {
  // `experiments.swiftPackageManager` is not in the generated ExpoConfig schema.
  const experiments: (ExpoConfig['experiments'] & { swiftPackageManager?: unknown }) | undefined =
    exp.experiments;
  const swiftPMEnabled = IOSConfig.SwiftPackageManager.isSwiftPMEnabled(exp);
  if (experiments?.swiftPackageManager !== undefined) {
    Log.warn(
      swiftPMEnabled
        ? 'The app config sets experiments.swiftPackageManager, which was removed. Remove experiments.swiftPackageManager from the app config. ios.useCocoaPods: false enables Swift Package Manager for this project.'
        : 'The app config sets experiments.swiftPackageManager, which was removed and has no effect. Remove experiments.swiftPackageManager from the app config. To use Swift Package Manager, add "ios": { "useCocoaPods": false } to the app config.'
    );
  }
  if (!swiftPMEnabled) {
    return false;
  }
  if (!IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath(projectRoot)) {
    assertCanSetUpSwiftPM(projectRoot, exp, { install });
  }
  return true;
}

/**
 * Throws when the app config enables Swift Package Manager and the installed React Native cannot
 * set it up. Ignores the marker, so it can run before `--clean` deletes it. With `--no-install`, a
 * react-native that cannot be resolved is left to `setupSwiftPMAsync`, because the packages may
 * not be installed yet.
 */
export function assertCanSetUpSwiftPM(
  projectRoot: string,
  exp: ExpoConfig,
  { install }: { install: boolean }
): void {
  if (!IOSConfig.SwiftPackageManager.isSwiftPMEnabled(exp)) {
    return;
  }
  const reactNativeDir = resolveReactNativeDir(projectRoot);
  if (!reactNativeDir) {
    if (install) {
      throw new CommandError(
        'SWIFTPM_UNSUPPORTED_REACT_NATIVE',
        'Prebuild stopped because it could not set up Swift Package Manager for iOS: react-native is not installed. Install dependencies (for example, `npm install`), then run prebuild again. To use CocoaPods instead, add "ios": { "useCocoaPods": true } to the app config.'
      );
    }
    return;
  }
  if (!resolveSetupAppleSpmScript(reactNativeDir)) {
    throw new CommandError(
      'SWIFTPM_UNSUPPORTED_REACT_NATIVE',
      'Prebuild stopped because it could not set up Swift Package Manager for iOS. The installed react-native does not include scripts/setup-apple-spm.js. Swift Package Manager requires React Native 0.88 or later, and the app config sets "ios": { "useCocoaPods": false }. Upgrade react-native to 0.88 or later. If package.json already requires it, install dependencies and run prebuild again. To use CocoaPods instead, add "ios": { "useCocoaPods": true } to the app config.'
    );
  }
}

/**
 * Throws when CocoaPods is installed in the iOS project and it has no Swift Package Manager marker,
 * so prebuild never converts an installed CocoaPods project without `--clean`. A Podfile alone, as
 * in a fresh template, is converted: `create-expo` relies on that.
 */
export function assertNoCocoaPodsProject(projectRoot: string): void {
  const iosDir = path.join(projectRoot, 'ios');
  const hasCocoaPodsInstalled =
    fs.existsSync(path.join(iosDir, 'Podfile.lock')) || fs.existsSync(path.join(iosDir, 'Pods'));
  if (hasCocoaPodsInstalled && !IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath(projectRoot)) {
    throw new CommandError(
      'SWIFTPM_DEFAULT_COCOAPODS_PROJECT',
      'Prebuild stopped because CocoaPods is installed in the iOS project (ios/Podfile.lock or ios/Pods exists), and the app config sets "ios": { "useCocoaPods": false }. Prebuild does not convert an installed CocoaPods project in place. To switch to Swift Package Manager, run `npx expo prebuild --clean` to regenerate the iOS project. To keep CocoaPods, add "ios": { "useCocoaPods": true } to the app config.'
    );
  }
}

/**
 * Throws when the iOS project uses Swift Package Manager although the app config uses CocoaPods,
 * so CocoaPods never runs against a Swift Package Manager project.
 */
export function assertNoSwiftPMMarker(projectRoot: string): void {
  const marker = IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath(projectRoot);
  if (marker) {
    throw new CommandError(
      'COCOAPODS_CONFIG_SWIFTPM_PROJECT',
      `The iOS project uses Swift Package Manager (${path.relative(projectRoot, marker)} exists), but the app config does not set "ios": { "useCocoaPods": false }. To keep Swift Package Manager, set "ios": { "useCocoaPods": false } in the app config. To switch to CocoaPods, run \`npx expo prebuild --clean\` to regenerate the iOS project.`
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
  const isSync = IOSConfig.SwiftPackageManager.getSwiftPMMarkerPath(projectRoot) !== null;
  const words = isSync
    ? {
        do: 'sync the Swift Package Manager packages for iOS',
        doing: 'Syncing the Swift Package Manager packages for iOS',
        done: 'Synced the Swift Package Manager packages for iOS',
        skipped: 'Skipped syncing the Swift Package Manager packages for iOS',
      }
    : {
        do: 'set up Swift Package Manager for iOS',
        doing: 'Setting up Swift Package Manager for iOS',
        done: 'Set up Swift Package Manager for iOS',
        skipped: 'Skipped setting up Swift Package Manager for iOS',
      };
  const pbxprojPath = getSwiftPMPbxprojPath(projectRoot);
  const needsDeintegrate = !isSync && isCocoaPodsIntegrated(projectRoot, pbxprojPath);
  const args = [
    ...(isSync ? ['update'] : needsDeintegrate ? ['add', '--deintegrate'] : ['add']),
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
  const hasFrameworkTargetsToWire = mentionsInheritAppWiring(pbxprojPath);

  const isMacOS = process.platform === 'darwin';
  // With `--no-install`, the packages may not be installed yet, so a missing react-native is not an error.
  if (!isMacOS || (!install && !reactNativeDir)) {
    // Removing these items does not need macOS, and a later `pod install` adds them back if the
    // project stays on CocoaPods.
    removeExpoCocoaPodsIntegrationOrThrow(projectRoot);
    Log.log(
      !isMacOS
        ? `${words.skipped} because it requires macOS. On a Mac, run this command in the project directory:`
        : `${words.skipped} because react-native was not found. Install the packages, then run this command in the project directory:`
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
      isSync
        ? `Could not ${words.do} because react-native/scripts/setup-apple-spm.js is missing. The iOS project already uses Swift Package Manager. Install dependencies (for example, \`npm install\`), then run the command again. If you changed react-native to a version older than 0.88, change it back.`
        : `Could not ${words.do} because this project's React Native version does not include react-native/scripts/setup-apple-spm.js. Swift Package Manager requires React Native 0.88 or later. Upgrade react-native, or add "ios": { "useCocoaPods": true } to the app config and run \`npx expo prebuild --clean\` to use CocoaPods.`
    );
  }

  const step = logNewSection(words.doing);
  try {
    await spawnAsync(process.execPath, [script, ...args], {
      cwd: projectRoot,
      stdio: env.EXPO_DEBUG ? 'inherit' : 'pipe',
    });
  } catch (error) {
    step.fail(`Failed to ${words.do}`);
    const { stderr, stdout } = error as Partial<SpawnResult>;
    const output = (stderr || stdout || (error as Error).message).trim();
    throw new CommandError(
      'SWIFTPM_SETUP_FAILED',
      [
        `Could not ${words.do} because React Native's setup-apple-spm.js failed:`,
        output,
        '',
        `Fix the error above, then run this command in the project directory:`,
        `  ${retryCommand}`,
        `To use CocoaPods instead, set "ios": { "useCocoaPods": true } in the app config and run \`npx expo prebuild --clean\`.`,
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
  step.succeed(words.done);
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
        `${step ? 'Swift Package Manager is set up for iOS, but the' : 'Could not set up Swift Package Manager for iOS because the'} CocoaPods items (\`[CP]\` build phases, "${CONFIGURE_PROJECT_PHASE_NAME}", or ${MODULES_PROVIDERS_GROUP_NAME}) could not be removed from the Xcode project because reading or writing the project failed:`,
        (error as Error).message,
        '',
        `Remove the CocoaPods \`[CP]\` build phases, the "${CONFIGURE_PROJECT_PHASE_NAME}" build phase, and the ${MODULES_PROVIDERS_GROUP_NAME} group from the Xcode project, or run \`npx expo prebuild --clean\` to regenerate the iOS project.`,
      ].join('\n')
    );
  }
}

/**
 * Returns whether CocoaPods is integrated into the iOS project and needs
 * `setup-apple-spm.js add --deintegrate` (which invokes `pod deintegrate` and requires `pod` on
 * `PATH`). A fresh template has a `Podfile` and unused `[CP]` build phases without `Pods/` or
 * `Pods-*.xcconfig`, so it does not need `--deintegrate`.
 */
function isCocoaPodsIntegrated(projectRoot: string, pbxprojPath: string): boolean {
  if (fs.existsSync(path.join(projectRoot, 'ios', 'Pods'))) {
    return true;
  }
  try {
    return COCOAPODS_XCCONFIG_PATTERN.test(fs.readFileSync(pbxprojPath, 'utf8'));
  } catch {
    return false;
  }
}

/**
 * Removes CocoaPods build phases (`[CP] ...`) and what Expo's CocoaPods integration added to the
 * Xcode project and points into `Pods/`: the `[Expo] Configure project` build phase, the modules
 * provider source file, and the `ExpoModulesProviders` groups that held it.
 * React Native's `setup-apple-spm.js` deletes `Pods/` when `--deintegrate` is passed, but does not
 * know about Expo's items or clean `[CP]` phases when `--deintegrate` is skipped on a fresh template.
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
    if (!COCOAPODS_BUILD_PHASE_NAMES.has(unquote(phase.name))) {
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
