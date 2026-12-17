import { IOSConfig } from '@expo/config-plugins';
import spawnAsync from '@expo/spawn-async';
import { vol } from 'memfs';
import Module from 'module';
import path from 'path';

import { Log } from '../../log';
import { logNewSection } from '../../utils/ora';
import { assertNoSwiftPMMarker, setupSwiftPMAsync } from '../setupSwiftPM';

jest.mock('../../log');
jest.mock('../../utils/ora');

const projectRoot = '/app';
const localScript = `${projectRoot}/node_modules/react-native/scripts/setup-apple-spm.js`;
const configCommandJson =
  '["node","--no-warnings","--eval","require(\'expo/bin/autolinking\')","expo-modules-autolinking","react-native-config","--json","--platform","ios"]';
const quotedConfigCommand = `'["node","--no-warnings","--eval","require('\\''expo/bin/autolinking'\\'')","expo-modules-autolinking","react-native-config","--json","--platform","ios"]'`;
const addArgs = ['add', '--yes', '--config-command', configCommandJson];
const addDeintegrateArgs = ['add', '--deintegrate', '--yes', '--config-command', configCommandJson];
const updateArgs = ['update', '--yes', '--config-command', configCommandJson];
const printedNodeScript = 'node node_modules/react-native/scripts/setup-apple-spm.js';
const printedAddCommand = `${printedNodeScript} add --yes --config-command ${quotedConfigCommand}`;
const printedAddDeintegrateCommand = `${printedNodeScript} add --deintegrate --yes --config-command ${quotedConfigCommand}`;
const marker = `${projectRoot}/ios/App.xcodeproj/.spm-injected.json`;

const pbxprojPath = `${projectRoot}/ios/App.xcodeproj/project.pbxproj`;
const templatePbxproj = jest
  .requireActual<typeof import('fs')>('fs')
  .readFileSync(
    path.join(
      __dirname,
      '../../../../../../templates/expo-template-bare-minimum/ios/HelloWorld.xcodeproj/project.pbxproj'
    ),
    'utf8'
  );
const frameworkTargetsPbxproj = jest
  .requireActual<typeof import('fs')>('fs')
  .readFileSync(path.join(__dirname, 'fixtures/swiftpm-framework-targets.pbxproj'), 'utf8');
const podsModulesProvider = 'Pods/Target Support Files/Pods-HelloWorld/ExpoModulesProvider.swift';
const generatedModulesProvider = 'build/generated/autolinking/expo/ExpoModulesProvider.swift';

/**
 * Adds what Expo's CocoaPods integration leaves in the Xcode project of the template: the
 * `[Expo] Configure project` build phase and the provider file, which lives in
 * `ExpoModulesProviders` > `HelloWorld` under the main group.
 */
function withCocoaPodsLeftovers(
  pbxproj: string,
  providerFileName: string = 'ExpoModulesProvider.swift'
): string {
  const root = '/template';
  vol.fromJSON({ [`${root}/ios/HelloWorld.xcodeproj/project.pbxproj`]: pbxproj });
  const project = IOSConfig.XcodeUtils.getPbxproj(root);
  const target = project.getFirstTarget().uuid;
  project.addBuildPhase(
    [],
    'PBXShellScriptBuildPhase',
    '[Expo] Configure project',
    target,
    {
      shellPath: '/bin/sh',
      shellScript: '"${PODS_ROOT}/Target Support Files/Pods-HelloWorld/expo-configure-project.sh"',
    },
    ''
  );
  const templateGroup = project.findPBXGroupKey({ name: 'HelloWorld' })!;
  const providersGroup = project.pbxCreateGroup('ExpoModulesProviders', '');
  // The `xcode` typings only accept a file here, but a group uuid is a valid child too.
  project.addToPbxGroup(providersGroup as any, project.getFirstProject().firstProject.mainGroup);
  const targetGroup = project.pbxCreateGroup('HelloWorld', '');
  project.addToPbxGroup(targetGroup as any, providersGroup);
  project.addSourceFile(
    `Pods/Target Support Files/Pods-HelloWorld/${providerFileName}`,
    { target },
    targetGroup
  );
  project.addSourceFile(generatedModulesProvider, { target }, templateGroup);
  return project.writeSync();
}

/**
 * Adds a `Pods-*.xcconfig` base configuration reference like `pod install` does, which is what
 * React Native's `setup-apple-spm.js` checks to require `--deintegrate`.
 */
function withCocoaPodsXcconfig(pbxproj: string): string {
  const root = '/template';
  vol.fromJSON({ [`${root}/ios/HelloWorld.xcodeproj/project.pbxproj`]: pbxproj });
  const project = IOSConfig.XcodeUtils.getPbxproj(root);
  const xcconfig = project.addFile(
    'Target Support Files/Pods-HelloWorld/Pods-HelloWorld.debug.xcconfig',
    project.getFirstProject().firstProject.mainGroup,
    { lastKnownFileType: 'text.xcconfig' }
  )!;
  const target = project.getFirstTarget().firstTarget;
  const configurationList =
    project.hash.project.objects.XCConfigurationList[target.buildConfigurationList]!;
  const firstConfigUuid = configurationList.buildConfigurations[0].value;
  const firstConfig = project.hash.project.objects.XCBuildConfiguration[firstConfigUuid]!;
  firstConfig.baseConfigurationReference = xcconfig.fileRef;
  firstConfig.baseConfigurationReference_comment = 'Pods-HelloWorld.debug.xcconfig';
  return project.writeSync();
}

const swiftPMReferenceUuid = 'A1B2C3D4E5F60718293A4B5C';
const swiftPMProductUuid = 'B1C2D3E4F5061728394A5B6C';
const swiftPMBuildFileUuid = 'C1D2E3F405162738495A6B7C';

/** Adds a local Swift package, its product dependency and a build file that links the product. */
function withSwiftPMSections(pbxproj: string): string {
  const root = '/template';
  vol.fromJSON({ [`${root}/ios/HelloWorld.xcodeproj/project.pbxproj`]: pbxproj });
  const project = IOSConfig.XcodeUtils.getPbxproj(root);
  // The `xcode` typings do not know the Swift Package Manager sections.
  const objects: Record<string, any> = project.hash.project.objects;
  objects.XCLocalSwiftPackageReference = {
    [swiftPMReferenceUuid]: {
      isa: 'XCLocalSwiftPackageReference',
      relativePath: 'build/generated/autolinking',
    },
    [`${swiftPMReferenceUuid}_comment`]:
      'XCLocalSwiftPackageReference "build/generated/autolinking"',
  };
  objects.XCSwiftPackageProductDependency = {
    [swiftPMProductUuid]: {
      isa: 'XCSwiftPackageProductDependency',
      package: swiftPMReferenceUuid,
      package_comment: 'XCLocalSwiftPackageReference "build/generated/autolinking"',
      productName: 'ReactNative',
    },
    [`${swiftPMProductUuid}_comment`]: 'ReactNative',
  };
  objects.PBXBuildFile[swiftPMBuildFileUuid] = {
    isa: 'PBXBuildFile',
    productRef: swiftPMProductUuid,
    productRef_comment: 'ReactNative',
  };
  objects.PBXBuildFile[`${swiftPMBuildFileUuid}_comment`] = 'ReactNative in Frameworks';
  const firstProject: Record<string, any> = project.getFirstProject().firstProject;
  firstProject.packageReferences = [
    {
      value: swiftPMReferenceUuid,
      comment: 'XCLocalSwiftPackageReference "build/generated/autolinking"',
    },
  ];
  const firstTarget: Record<string, any> = project.getFirstTarget().firstTarget;
  firstTarget.packageProductDependencies = [{ value: swiftPMProductUuid, comment: 'ReactNative' }];
  const frameworks = Object.values<any>(objects.PBXFrameworksBuildPhase).find(
    (phase) => typeof phase === 'object'
  );
  frameworks.files.push({ value: swiftPMBuildFileUuid, comment: 'ReactNative in Frameworks' });
  return project.writeSync();
}

/** The parts of the Xcode project that Swift Package Manager owns. */
function readSwiftPMSections() {
  const project = IOSConfig.XcodeUtils.getPbxproj(projectRoot);
  const objects: Record<string, any> = project.hash.project.objects;
  const firstProject: Record<string, any> = project.getFirstProject().firstProject;
  const firstTarget: Record<string, any> = project.getFirstTarget().firstTarget;
  return {
    references: objects.XCLocalSwiftPackageReference,
    products: objects.XCSwiftPackageProductDependency,
    buildFile: objects.PBXBuildFile[swiftPMBuildFileUuid],
    packageReferences: firstProject.packageReferences,
    packageProductDependencies: firstTarget.packageProductDependencies,
    frameworksFiles: Object.values<any>(objects.PBXFrameworksBuildPhase).find(
      (phase) => typeof phase === 'object'
    ).files,
  };
}

const loggedOutput = () =>
  jest
    .mocked(Log.log)
    .mock.calls.map((args) => args.join(' '))
    .join('\n');

const expectSpawnedScriptWith = (args: string[]) =>
  expect(jest.mocked(spawnAsync).mock.calls).toEqual([
    [process.execPath, [localScript, ...args], expect.objectContaining({ cwd: projectRoot })],
  ]);

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!;
const setPlatform = (platform: NodeJS.Platform) =>
  Object.defineProperty(process, 'platform', { ...originalPlatform, value: platform });

const spinner = { succeed: jest.fn(), fail: jest.fn() };

let createRequire: jest.SpyInstance;

function mockReactNativeAt(reactNativeDir: string | null) {
  createRequire.mockReturnValue({
    resolve: (id: string) => {
      if (reactNativeDir && id === 'react-native/package.json') {
        return path.join(reactNativeDir, 'package.json');
      }
      throw new Error(`Cannot find module '${id}'`);
    },
  });
}

beforeEach(() => {
  setPlatform('darwin');
  createRequire = jest.spyOn(Module, 'createRequire');
  mockReactNativeAt(`${projectRoot}/node_modules/react-native`);
  vol.fromJSON({
    [`${projectRoot}/package.json`]: '{}',
    [pbxprojPath]: templatePbxproj,
    [localScript]: '',
  });
  jest.mocked(spawnAsync).mockReset();
  jest.mocked(logNewSection).mockReturnValue(spinner as any);
  spinner.succeed.mockClear();
  spinner.fail.mockClear();
});

afterEach(() => {
  Object.defineProperty(process, 'platform', originalPlatform);
  createRequire.mockRestore();
  vol.reset();
});

describe(assertNoSwiftPMMarker, () => {
  it(`does nothing when the iOS project has no marker`, () => {
    expect(() => assertNoSwiftPMMarker(projectRoot)).not.toThrow();
  });

  it(`throws when the iOS project uses Swift Package Manager`, () => {
    vol.writeFileSync(marker, '{}');

    expect(() => assertNoSwiftPMMarker(projectRoot)).toThrow(
      expect.objectContaining({
        name: 'CommandError',
        code: 'COCOAPODS_CONFIG_SWIFTPM_PROJECT',
        message:
          'The iOS project uses Swift Package Manager (ios/App.xcodeproj/.spm-injected.json exists), but the app config does not set "ios": { "useCocoaPods": false }. To keep Swift Package Manager, set "ios": { "useCocoaPods": false } in the app config. To switch to CocoaPods, run `npx expo prebuild --clean` to regenerate the iOS project.',
      })
    );
  });
});

describe(setupSwiftPMAsync, () => {
  it(`adds Swift Package Manager without --deintegrate and strips template CocoaPods build phases on a fresh project`, async () => {
    vol.writeFileSync(`${projectRoot}/ios/Podfile`, '');

    await setupSwiftPMAsync(projectRoot, { install: true });

    expectSpawnedScriptWith(addArgs);
    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj).not.toContain('[CP] Check Pods Manifest.lock');
    expect(pbxproj).not.toContain('[CP] Copy Pods Resources');
    expect(pbxproj).toContain('Bundle React Native code and images');
    expect(pbxproj).toContain('AppDelegate.swift');
  });

  it(`does not pass --deintegrate when only Podfile and xcworkspace exist`, async () => {
    vol.writeFileSync(`${projectRoot}/ios/Podfile`, '');
    vol.mkdirSync(`${projectRoot}/ios/App.xcworkspace`, { recursive: true });

    await setupSwiftPMAsync(projectRoot, { install: true });

    expectSpawnedScriptWith(addArgs);
  });

  it(`passes --deintegrate when project.pbxproj references a Pods xcconfig`, async () => {
    vol.writeFileSync(pbxprojPath, withCocoaPodsXcconfig(templatePbxproj));

    await setupSwiftPMAsync(projectRoot, { install: true });

    expectSpawnedScriptWith(addDeintegrateArgs);
  });

  it(`passes --deintegrate when ios/Pods exists`, async () => {
    vol.mkdirSync(`${projectRoot}/ios/Pods`, { recursive: true });

    await setupSwiftPMAsync(projectRoot, { install: true });

    expectSpawnedScriptWith(addDeintegrateArgs);
  });

  it(`updates without --deintegrate when the marker exists even if CocoaPods files are present`, async () => {
    vol.writeFileSync(marker, '{}');
    vol.writeFileSync(pbxprojPath, withCocoaPodsXcconfig(templatePbxproj));
    vol.mkdirSync(`${projectRoot}/ios/Pods`, { recursive: true });

    await setupSwiftPMAsync(projectRoot, { install: true });

    expectSpawnedScriptWith(updateArgs);
  });

  it(`removes the CocoaPods items that Expo added to the Xcode project`, async () => {
    vol.writeFileSync(pbxprojPath, withCocoaPodsLeftovers(templatePbxproj));

    await setupSwiftPMAsync(projectRoot, { install: true });

    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj).not.toContain('[Expo] Configure project');
    expect(pbxproj).not.toContain(podsModulesProvider);
    expect(pbxproj).toContain(generatedModulesProvider);
    expect(pbxproj).toContain('AppDelegate.swift');
  });

  it(`removes a provider file that has a custom name`, async () => {
    vol.writeFileSync(
      pbxprojPath,
      withCocoaPodsLeftovers(templatePbxproj, 'CustomModulesProvider.swift')
    );

    await setupSwiftPMAsync(projectRoot, { install: true });

    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj).not.toContain('CustomModulesProvider.swift');
    expect(pbxproj).toContain(generatedModulesProvider);
  });

  it(`removes the empty ExpoModulesProviders groups`, async () => {
    vol.writeFileSync(pbxprojPath, withCocoaPodsLeftovers(templatePbxproj));

    await setupSwiftPMAsync(projectRoot, { install: true });

    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj).not.toContain('ExpoModulesProviders');
    const groups = IOSConfig.XcodeUtils.getPbxproj(projectRoot).hash.project.objects.PBXGroup;
    expect(Object.values(groups).filter((group) => group.name === 'HelloWorld')).toHaveLength(1);
  });

  it(`keeps the Swift Package Manager sections unchanged`, async () => {
    vol.writeFileSync(pbxprojPath, withSwiftPMSections(withCocoaPodsLeftovers(templatePbxproj)));
    const before = readSwiftPMSections();

    await setupSwiftPMAsync(projectRoot, { install: true });

    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj).not.toContain('[Expo] Configure project');
    expect(pbxproj).toContain('/* Begin XCLocalSwiftPackageReference section */');
    expect(pbxproj).toContain('/* Begin XCSwiftPackageProductDependency section */');
    expect(pbxproj).toContain(`productRef = ${swiftPMProductUuid}`);
    expect(readSwiftPMSections()).toEqual(before);
  });

  it(`does not parse an Xcode project that has no CocoaPods leftovers`, async () => {
    vol.writeFileSync(marker, '{}');
    vol.writeFileSync(pbxprojPath, '// !$*UTF8*$!\n{ archiveVersion = ');

    await expect(setupSwiftPMAsync(projectRoot, { install: true })).resolves.toBeUndefined();

    expect(spinner.succeed).toHaveBeenCalledTimes(1);
  });

  it(`fails the spinner and throws when the Xcode project cannot be cleaned`, async () => {
    vol.writeFileSync(pbxprojPath, '// !$*UTF8*$!\n{ "[Expo] Configure project" = ');

    const result = setupSwiftPMAsync(projectRoot, { install: true });
    await expect(result).rejects.toMatchObject({ name: 'CommandError' });
    await expect(result).rejects.toThrow(/npx expo prebuild --clean/);
    expect(spawnAsync).toHaveBeenCalledTimes(1);
    expect(spinner.fail).toHaveBeenCalledTimes(1);
    expect(spinner.succeed).not.toHaveBeenCalled();
  });

  it(`wires the framework targets that inherit the app wiring`, async () => {
    vol.writeFileSync(pbxprojPath, frameworkTargetsPbxproj);

    await setupSwiftPMAsync(projectRoot, { install: true });

    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj.split('/* Build ExpoModulesJSI */ = {')).toHaveLength(3);
    expect(spinner.succeed).toHaveBeenCalledTimes(1);
  });

  it(`wires the framework targets with --no-install`, async () => {
    vol.writeFileSync(pbxprojPath, frameworkTargetsPbxproj);

    await setupSwiftPMAsync(projectRoot, { install: false });

    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj.split('/* Build ExpoModulesJSI */ = {')).toHaveLength(3);
  });

  it(`fails the spinner and throws when a framework target cannot be wired`, async () => {
    vol.writeFileSync(
      pbxprojPath,
      frameworkTargetsPbxproj.replace(/\t\t\t\tECB98CA00B6D45549880350B \/\* Sources \*\/,\n/, '')
    );

    const result = setupSwiftPMAsync(projectRoot, { install: true });
    await expect(result).rejects.toMatchObject({ name: 'CommandError' });
    await expect(result).rejects.toThrow(/"Brownfield" has no Sources build phase/);
    expect(spinner.fail).toHaveBeenCalledTimes(1);
    expect(spinner.succeed).not.toHaveBeenCalled();
  });

  it(`cleans and wires the project that React Native set up when ios/ has two projects`, async () => {
    const firstPbxprojPath = `${projectRoot}/ios/Aaa.xcodeproj/project.pbxproj`;
    const firstPbxproj = withCocoaPodsLeftovers(templatePbxproj);
    vol.writeFileSync(pbxprojPath, withCocoaPodsLeftovers(frameworkTargetsPbxproj));
    vol.writeFileSync(marker, JSON.stringify({ target: 'HelloWorld' }));
    vol.mkdirSync(path.dirname(firstPbxprojPath), { recursive: true });
    vol.writeFileSync(firstPbxprojPath, firstPbxproj);

    await setupSwiftPMAsync(projectRoot, { install: true });

    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj).not.toContain('[Expo] Configure project');
    expect(pbxproj.split('/* Build ExpoModulesJSI */ = {')).toHaveLength(3);
    expect(vol.readFileSync(firstPbxprojPath, 'utf8')).toBe(firstPbxproj);
  });

  it(`mentions EXPO_SPM_INHERIT_APP_WIRING with --no-install only when a target sets it`, async () => {
    mockReactNativeAt(null);
    await setupSwiftPMAsync(projectRoot, { install: false });
    expect(loggedOutput()).not.toContain('EXPO_SPM_INHERIT_APP_WIRING');

    vol.writeFileSync(pbxprojPath, frameworkTargetsPbxproj);
    await setupSwiftPMAsync(projectRoot, { install: false });
    expect(loggedOutput()).toContain('EXPO_SPM_INHERIT_APP_WIRING');
  });

  it(`mentions EXPO_SPM_INHERIT_APP_WIRING in the setup error only when a target sets it`, async () => {
    const scriptError = Object.assign(new Error('node exited with non-zero code: 1'), {
      stderr: 'xcodeproj is broken',
    });
    jest.mocked(spawnAsync).mockRejectedValue(scriptError);

    await expect(setupSwiftPMAsync(projectRoot, { install: true })).rejects.not.toThrow(
      /EXPO_SPM_INHERIT_APP_WIRING/
    );

    vol.writeFileSync(pbxprojPath, frameworkTargetsPbxproj);
    await expect(setupSwiftPMAsync(projectRoot, { install: true })).rejects.toThrow(
      /EXPO_SPM_INHERIT_APP_WIRING/
    );
  });

  it(`updates Swift Package Manager when the marker exists`, async () => {
    vol.writeFileSync(marker, '{}');

    await setupSwiftPMAsync(projectRoot, { install: true });

    expectSpawnedScriptWith(updateArgs);
  });

  it(`resolves React Native from the project`, async () => {
    await setupSwiftPMAsync(projectRoot, { install: true });

    expect(createRequire).toHaveBeenCalledWith(path.join(projectRoot, 'package.json'));
  });

  it(`throws when React Native does not ship the setup script`, async () => {
    vol.unlinkSync(localScript);

    const result = setupSwiftPMAsync(projectRoot, { install: true });
    await expect(result).rejects.toMatchObject({ name: 'CommandError' });
    await expect(result).rejects.toThrow(/React Native 0\.88 or later/);
    await expect(result).rejects.toThrow(/"ios": \{ "useCocoaPods": true \}/);
    await expect(result).rejects.not.toThrow(/experiments\.swiftPackageManager/);
    await expect(result).rejects.not.toThrow(/--swiftpm/);
    expect(spawnAsync).not.toHaveBeenCalled();
  });

  it(`throws when React Native cannot be resolved`, async () => {
    mockReactNativeAt(null);

    await expect(setupSwiftPMAsync(projectRoot, { install: true })).rejects.toThrow(
      /React Native 0\.88 or later/
    );
    expect(spawnAsync).not.toHaveBeenCalled();
  });

  it(`throws with the output and the command to re-run when the script fails`, async () => {
    jest.mocked(spawnAsync).mockRejectedValueOnce(
      Object.assign(new Error('node exited with non-zero code: 1'), {
        status: 1,
        stderr: 'xcodeproj is broken',
      })
    );

    const result = setupSwiftPMAsync(projectRoot, { install: true });
    await expect(result).rejects.toMatchObject({ name: 'CommandError' });
    await expect(result).rejects.toThrow(/xcodeproj is broken/);
    await expect(result).rejects.toThrow(printedAddCommand);
    await expect(result).rejects.toThrow(/"ios": \{ "useCocoaPods": true \}/);
  });

  it(`includes --deintegrate in the retry command when the script fails on a CocoaPods-integrated project`, async () => {
    vol.writeFileSync(pbxprojPath, withCocoaPodsXcconfig(templatePbxproj));
    jest.mocked(spawnAsync).mockRejectedValueOnce(
      Object.assign(new Error('node exited with non-zero code: 1'), {
        status: 1,
        stderr: 'xcodeproj is broken',
      })
    );

    const result = setupSwiftPMAsync(projectRoot, { install: true });
    await expect(result).rejects.toMatchObject({ name: 'CommandError' });
    await expect(result).rejects.toThrow(printedAddDeintegrateCommand);
  });

  it(`says it could not sync, with the update command, when the script fails and the marker exists`, async () => {
    vol.writeFileSync(marker, '{}');
    jest.mocked(spawnAsync).mockRejectedValueOnce(
      Object.assign(new Error('node exited with non-zero code: 1'), {
        status: 1,
        stderr: 'Package.swift is missing',
      })
    );

    const result = setupSwiftPMAsync(projectRoot, { install: true });
    await expect(result).rejects.toThrow(
      /Could not sync the Swift Package Manager packages for iOS/
    );
    await expect(result).rejects.toThrow(`${printedNodeScript} update --yes`);
    await expect(result).rejects.not.toThrow(/set up/);
  });

  it(`asks to install dependencies when the marker exists but the setup script is missing`, async () => {
    vol.writeFileSync(marker, '{}');
    vol.unlinkSync(localScript);

    const result = setupSwiftPMAsync(projectRoot, { install: true });
    await expect(result).rejects.toMatchObject({ name: 'CommandError' });
    await expect(result).rejects.toThrow(/install dependencies/i);
    await expect(result).rejects.not.toThrow(/React Native 0\.88 or later/);
    expect(spawnAsync).not.toHaveBeenCalled();
  });

  it(`runs the setup script with --no-install`, async () => {
    await setupSwiftPMAsync(projectRoot, { install: false });

    expectSpawnedScriptWith(addArgs);
    expect(spinner.succeed).toHaveBeenCalledTimes(1);
  });

  it(`throws with --no-install when React Native does not ship the setup script`, async () => {
    vol.unlinkSync(localScript);

    await expect(setupSwiftPMAsync(projectRoot, { install: false })).rejects.toMatchObject({
      code: 'SWIFTPM_UNSUPPORTED',
    });
    expect(spawnAsync).not.toHaveBeenCalled();
  });

  it(`removes the CocoaPods items and prints the command with --no-install when React Native cannot be resolved`, async () => {
    mockReactNativeAt(null);
    vol.writeFileSync(pbxprojPath, withCocoaPodsLeftovers(templatePbxproj));

    await setupSwiftPMAsync(projectRoot, { install: false });

    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj).not.toContain('[Expo] Configure project');
    expect(pbxproj).not.toContain(podsModulesProvider);
    expect(pbxproj).not.toContain('ExpoModulesProviders');
    expect(spawnAsync).not.toHaveBeenCalled();
    expect(loggedOutput()).toContain('react-native was not found');
    expect(loggedOutput()).toContain(printedAddCommand);
  });

  it(`removes the CocoaPods items before printing the command outside macOS`, async () => {
    setPlatform('linux');
    vol.writeFileSync(pbxprojPath, withCocoaPodsLeftovers(templatePbxproj));

    await setupSwiftPMAsync(projectRoot, { install: true });

    const pbxproj = vol.readFileSync(pbxprojPath, 'utf8') as string;
    expect(pbxproj).not.toContain('[Expo] Configure project');
    expect(spawnAsync).not.toHaveBeenCalled();
  });

  it(`throws when the Xcode project cannot be cleaned with --no-install and React Native cannot be resolved`, async () => {
    mockReactNativeAt(null);
    vol.writeFileSync(pbxprojPath, '// !$*UTF8*$!\n{ "[Expo] Configure project" = ');

    const result = setupSwiftPMAsync(projectRoot, { install: false });
    await expect(result).rejects.toMatchObject({ code: 'SWIFTPM_COCOAPODS_CLEANUP_FAILED' });
    await expect(result).rejects.toThrow(/npx expo prebuild --clean/);
    expect(spawnAsync).not.toHaveBeenCalled();
  });

  it(`updates Swift Package Manager with --no-install when the marker exists`, async () => {
    vol.writeFileSync(marker, '{}');

    await setupSwiftPMAsync(projectRoot, { install: false });

    expectSpawnedScriptWith(updateArgs);
  });

  it(`prints the command instead of running it outside macOS`, async () => {
    setPlatform('linux');

    await setupSwiftPMAsync(projectRoot, { install: true });

    expect(spawnAsync).not.toHaveBeenCalled();
    expect(loggedOutput()).toContain(`${printedNodeScript} add --yes`);
    expect(loggedOutput()).not.toContain('--deintegrate');
    expect(loggedOutput()).toMatch(/macOS/);
  });

  it(`prints the command instead of running it outside macOS with --no-install`, async () => {
    setPlatform('linux');

    await setupSwiftPMAsync(projectRoot, { install: false });

    expect(spawnAsync).not.toHaveBeenCalled();
    expect(loggedOutput()).toContain(printedAddCommand);
    expect(loggedOutput()).toMatch(/requires macOS/);
  });

  it(`includes --deintegrate in the printed command outside macOS and with --no-install on a CocoaPods-integrated project`, async () => {
    vol.writeFileSync(pbxprojPath, withCocoaPodsXcconfig(templatePbxproj));
    setPlatform('linux');

    await setupSwiftPMAsync(projectRoot, { install: true });

    expect(loggedOutput()).toContain(printedAddDeintegrateCommand);

    jest.mocked(Log.log).mockClear();
    setPlatform('darwin');
    mockReactNativeAt(null);

    await setupSwiftPMAsync(projectRoot, { install: false });

    expect(loggedOutput()).toContain(printedAddDeintegrateCommand);
  });

  it(`prints a hoisted script relative to the project`, async () => {
    const hoisted = '/node_modules/react-native/scripts/setup-apple-spm.js';
    vol.unlinkSync(localScript);
    vol.mkdirSync(path.dirname(hoisted), { recursive: true });
    vol.writeFileSync(hoisted, '');
    mockReactNativeAt('/node_modules/react-native');
    setPlatform('linux');

    await setupSwiftPMAsync(projectRoot, { install: false });

    expect(loggedOutput()).toContain(
      'node ../node_modules/react-native/scripts/setup-apple-spm.js add --yes'
    );
    expect(loggedOutput()).not.toContain('--deintegrate');
  });
});
