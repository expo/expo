import spawnAsync from '@expo/spawn-async';
import type { Command } from 'commander';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import prompts from 'prompts';

import buildIos from '../../commands/build-ios';
import { resolveBuildConfigIos } from '../config';
import * as iosUtils from '../ios';
import { validatePrebuild } from '../prebuild';
import { readSwiftPMXCFrameworks } from '../swiftpm';
import type { IosConfig } from '../types';

jest.mock('@expo/spawn-async', () => jest.fn());
jest.mock('prompts', () => jest.fn());
let mockAppConfig: Record<string, unknown>;
jest.mock('expo/config', () => ({
  getPackageJson: () => ({ dependencies: { 'expo-brownfield': '*' } }),
  getConfig: () => ({ exp: mockAppConfig }),
}));

const mockSpawn = spawnAsync as jest.MockedFunction<typeof spawnAsync>;

let tmpDir: string;
let xcodeproj: string;
let exitSpies: ReturnType<typeof mockExit>;

const xcframeworksDir = () => path.join(tmpDir, 'ios/build/xcframeworks');

const makeConfig = (
  overrides: Partial<Omit<IosConfig, 'project' | 'workspace'>> = {}
): IosConfig => ({
  artifacts: path.join(tmpDir, 'artifacts'),
  buildConfiguration: 'Release',
  derivedDataPath: path.join(tmpDir, 'ios/build/DerivedData'),
  device: path.join(tmpDir, 'ios/build/DerivedData/Build/Products/release-iphoneos'),
  destinations: ['generic/platform=iphoneos', 'generic/platform=iphonesimulator'],
  dryRun: false,
  hostProvidedFrameworks: [],
  output: 'frameworks',
  project: xcodeproj,
  scheme: 'MyKit',
  simulator: path.join(tmpDir, 'ios/build/DerivedData/Build/Products/release-iphonesimulator'),
  swiftPM: true,
  usePrebuilds: false,
  verbose: false,
  ...overrides,
});

const writeXCFramework = (xcframework: string) => {
  fs.mkdirSync(path.join(xcframework, 'ios-arm64'), { recursive: true });
  fs.writeFileSync(path.join(xcframework, 'Info.plist'), '');
};

/**
 * React Native's layout: one manifest, and one folder of xcframeworks per flavor. hermes is a
 * symlink into a cache folder, and its framework has an internal relative symlink.
 */
const writeFlavoredFrameworks = () => {
  const frameworks = [
    { frameworkName: 'React', artifactRelativePath: 'React.xcframework' },
    { frameworkName: 'hermesvm', artifactRelativePath: 'hermes-engine.xcframework' },
    {
      frameworkName: 'ExpoModulesCore',
      artifactRelativePath: 'plugins/expo-modules-core.xcframework',
    },
  ];
  fs.mkdirSync(xcframeworksDir(), { recursive: true });
  fs.writeFileSync(
    path.join(xcframeworksDir(), 'flavored-frameworks.json'),
    JSON.stringify({
      version: 1,
      frameworks: frameworks.map((framework) => ({
        id: framework.frameworkName,
        executableName: framework.frameworkName,
        linkage: 'dynamic',
        slices: [],
        ...framework,
      })),
    })
  );

  for (const flavor of ['debug', 'release']) {
    writeXCFramework(path.join(xcframeworksDir(), flavor, 'React.xcframework'));
    writeXCFramework(path.join(xcframeworksDir(), flavor, 'plugins/expo-modules-core.xcframework'));

    const cached = path.join(tmpDir, 'cache', flavor, 'hermes-engine.xcframework');
    const framework = path.join(cached, 'ios-arm64_x86_64-maccatalyst/hermesvm.framework');
    writeXCFramework(cached);
    fs.mkdirSync(path.join(framework, 'Versions/A'), { recursive: true });
    fs.writeFileSync(path.join(framework, 'Versions/A/hermesvm'), 'binary');
    fs.symlinkSync('A', path.join(framework, 'Versions/Current'));
    fs.symlinkSync(cached, path.join(xcframeworksDir(), flavor, 'hermes-engine.xcframework'));
  }
};

const mockExit = () => {
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit');
  });
  return { error, exit };
};

beforeEach(() => {
  mockAppConfig = { plugins: ['expo-brownfield'] };
  tmpDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'brownfield-swiftpm-')));
  xcodeproj = path.join(tmpDir, 'ios/App.xcodeproj');
  fs.mkdirSync(xcodeproj, { recursive: true });
  fs.writeFileSync(path.join(xcodeproj, 'project.pbxproj'), '');
  fs.writeFileSync(path.join(xcodeproj, '.spm-injected.json'), '{}');
  jest.spyOn(process, 'cwd').mockReturnValue(tmpDir);
  jest.spyOn(console, 'log').mockImplementation(() => {});
  exitSpies = mockExit();
  mockSpawn.mockReset();
  mockSpawn.mockRejectedValue(new Error('spawnAsync not stubbed'));
  (prompts as unknown as jest.Mock).mockReset();
  (prompts as unknown as jest.Mock).mockResolvedValue({});
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  jest.restoreAllMocks();
});

describe('readSwiftPMXCFrameworks', () => {
  it('lists every framework of the requested flavor under its framework name', () => {
    writeFlavoredFrameworks();
    expect(readSwiftPMXCFrameworks(tmpDir, 'Debug')).toEqual([
      { name: 'React', path: path.join(xcframeworksDir(), 'debug/React.xcframework') },
      { name: 'hermesvm', path: path.join(xcframeworksDir(), 'debug/hermes-engine.xcframework') },
      {
        name: 'ExpoModulesCore',
        path: path.join(xcframeworksDir(), 'debug/plugins/expo-modules-core.xcframework'),
      },
    ]);
  });

  it('fails with the next step when the manifest is missing', () => {
    const { error, exit } = exitSpies;
    expect(() => readSwiftPMXCFrameworks(tmpDir, 'Release')).toThrow('process.exit');
    expect(exit).toHaveBeenCalledWith(1);
    const message = error.mock.calls.flat().join('\n');
    expect(message).toContain(path.join(xcframeworksDir(), 'flavored-frameworks.json'));
    expect(message).toContain('npx expo prebuild --platform ios');
  });

  it('fails with the next step when React Native wrote another manifest version', () => {
    writeFlavoredFrameworks();
    const manifestPath = path.join(xcframeworksDir(), 'flavored-frameworks.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, version: 2 }));
    const { error, exit } = exitSpies;

    expect(() => readSwiftPMXCFrameworks(tmpDir, 'Release')).toThrow('process.exit');

    expect(exit).toHaveBeenCalledWith(1);
    const message = error.mock.calls.flat().join('\n');
    expect(message).toContain('version 2');
    expect(message).toContain('Upgrade expo-brownfield');
    expect(message).toContain(manifestPath);
  });

  it.each([
    ['is not valid JSON', '{"version": 1, "frameworks": ['],
    ['has no frameworks list', JSON.stringify({ version: 1 })],
    ['is null', 'null'],
    ['is an empty object', '{}'],
    [
      'has a framework without a path',
      JSON.stringify({ version: 1, frameworks: [{ frameworkName: 'React' }] }),
    ],
    ['has a framework that is not an object', JSON.stringify({ version: 1, frameworks: [null] })],
  ])('fails with the next step when the manifest %s', (_, contents) => {
    fs.mkdirSync(xcframeworksDir(), { recursive: true });
    const manifestPath = path.join(xcframeworksDir(), 'flavored-frameworks.json');
    fs.writeFileSync(manifestPath, contents);
    const { error, exit } = exitSpies;

    expect(() => readSwiftPMXCFrameworks(tmpDir, 'Release')).toThrow('process.exit');

    expect(exit).toHaveBeenCalledWith(1);
    const message = error.mock.calls.flat().join('\n');
    expect(message).toContain(manifestPath);
    expect(message).toContain('npx expo prebuild --platform ios');
  });

  it('fails when an xcframework of the flavor is missing', () => {
    writeFlavoredFrameworks();
    fs.rmSync(path.join(xcframeworksDir(), 'release/React.xcframework'), { recursive: true });
    const { error, exit } = exitSpies;
    expect(() => readSwiftPMXCFrameworks(tmpDir, 'Release')).toThrow('process.exit');
    expect(exit).toHaveBeenCalledWith(1);
    expect(error.mock.calls.flat().join('\n')).toContain(
      path.join(xcframeworksDir(), 'release/React.xcframework')
    );
  });
});

describe('resolveBuildConfigIos with Swift Package Manager', () => {
  it('builds the Xcode project into ios/build/DerivedData', () => {
    const config = resolveBuildConfigIos({ scheme: 'MyKit' });
    expect(config.swiftPM).toBe(true);
    expect(config.project).toBe(xcodeproj);
    expect(config.workspace).toBeUndefined();
    expect(config.derivedDataPath).toBe(path.join(tmpDir, 'ios/build/DerivedData'));
    expect(config.device).toBe(
      path.join(tmpDir, 'ios/build/DerivedData/Build/Products/release-iphoneos')
    );
    expect(config.simulator).toBe(
      path.join(tmpDir, 'ios/build/DerivedData/Build/Products/release-iphonesimulator')
    );
  });

  it('ignores precompiled modules left in ios/Pods', () => {
    const podDir = path.join(tmpDir, 'ios/Pods/ExpoImage');
    fs.mkdirSync(path.join(podDir, 'ExpoImage.xcframework'), { recursive: true });
    fs.mkdirSync(path.join(podDir, 'artifacts'));
    fs.writeFileSync(path.join(podDir, 'artifacts/ExpoImage-release.tar.gz'), '');
    expect(resolveBuildConfigIos({ scheme: 'MyKit' }).usePrebuilds).toBe(false);
  });

  it('builds the workspace passed with --xcworkspace', () => {
    const config = resolveBuildConfigIos({ scheme: 'MyKit', xcworkspace: 'ios/App.xcworkspace' });
    expect(config.swiftPM).toBe(true);
    expect(config.workspace).toBe('ios/App.xcworkspace');
    expect(config.project).toBeUndefined();
  });

  it('names the Swift package after the build configuration', () => {
    const config = resolveBuildConfigIos({ scheme: 'MyKit', package: true });
    expect(config.output).toEqual({ packageName: 'MyKitArtifacts-release' });
  });
});

describe('printIosConfig with Swift Package Manager', () => {
  it('says the project uses Swift Package Manager', () => {
    const log = jest.spyOn(console, 'log');
    iosUtils.printIosConfig(makeConfig());
    expect(log.mock.calls.flat().join('\n')).toContain('Swift Package Manager: true');
  });
});

describe('validateHostProvided with Swift Package Manager', () => {
  it('fails because host-provided frameworks are not supported yet', () => {
    const { error, exit } = exitSpies;
    expect(() =>
      iosUtils.validateHostProvided(makeConfig({ hostProvidedFrameworks: ['SDWebImage'] }))
    ).toThrow('process.exit');
    expect(exit).toHaveBeenCalledWith(1);
    const message = error.mock.calls.flat().join('\n');
    expect(message).toContain('Swift Package Manager');
    expect(message).not.toContain('pod install');
  });
});

describe('validatePrebuild with Swift Package Manager', () => {
  it('does not ask to run pod install', async () => {
    const { exit } = exitSpies;
    await validatePrebuild('ios');
    expect(prompts).not.toHaveBeenCalled();
    expect(exit).not.toHaveBeenCalled();
  });

  it('fails without offering pod install when the project is not set up yet', async () => {
    fs.rmSync(path.join(xcodeproj, '.spm-injected.json'));
    mockAppConfig.experiments = { swiftPackageManager: true };
    const { error } = exitSpies;

    await expect(validatePrebuild('ios')).rejects.toThrow('process.exit');

    expect(prompts).not.toHaveBeenCalled();
    expect(mockSpawn).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('not set up for Swift Package Manager')
    );
  });

  it('continues a dry run when the project is not set up yet', async () => {
    fs.rmSync(path.join(xcodeproj, '.spm-injected.json'));
    mockAppConfig.experiments = { swiftPackageManager: true };
    const { exit } = exitSpies;

    await validatePrebuild('ios', { dryRun: true });

    expect(exit).not.toHaveBeenCalled();
    expect(prompts).not.toHaveBeenCalled();
    expect(mockSpawn).not.toHaveBeenCalled();
  });
});

describe('build:ios --dry-run with Swift Package Manager', () => {
  it('prints the commands for the first Xcode project when the project is not set up yet', async () => {
    fs.rmSync(path.join(xcodeproj, '.spm-injected.json'));
    fs.mkdirSync(path.join(tmpDir, 'ios/Zeta.xcodeproj'));
    mockAppConfig.experiments = { swiftPackageManager: true };
    const log = jest.spyOn(console, 'log');
    const command = { opts: () => ({ dryRun: true, scheme: 'MyKit' }) } as unknown as Command;

    await buildIos(command);

    expect(exitSpies.exit).not.toHaveBeenCalled();
    expect(log.mock.calls.flat().join(' ')).toContain(`-project ${xcodeproj}`);
  });
});

describe('xcodebuild with Swift Package Manager', () => {
  it('builds the framework with -project', async () => {
    const log = jest.spyOn(console, 'log');
    await iosUtils.buildFramework(makeConfig({ dryRun: true }));
    const command = log.mock.calls.flat().join(' ');
    expect(command).toContain(`-project ${xcodeproj}`);
    expect(command).not.toContain('-workspace');
  });

  it('reads the deployment target with -project', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await iosUtils.getSupportedPlatforms(makeConfig());
    expect(mockSpawn).toHaveBeenCalledWith('xcodebuild', [
      '-project',
      xcodeproj,
      '-scheme',
      'MyKit',
      '-showBuildSettings',
    ]);
  });
});

describe('copyXCFrameworks with Swift Package Manager', () => {
  it('copies the flavored frameworks as real files under their framework names', async () => {
    writeFlavoredFrameworks();
    const dest = path.join(tmpDir, 'artifacts');
    fs.mkdirSync(dest);

    await iosUtils.copyXCFrameworks(makeConfig(), dest);

    expect(fs.readdirSync(dest).sort()).toEqual([
      'ExpoModulesCore.xcframework',
      'React.xcframework',
      'hermesvm.xcframework',
    ]);
    const hermes = path.join(dest, 'hermesvm.xcframework');
    expect(fs.lstatSync(hermes).isSymbolicLink()).toBe(false);
    expect(
      fs.readlinkSync(
        path.join(hermes, 'ios-arm64_x86_64-maccatalyst/hermesvm.framework/Versions/Current')
      )
    ).toBe('A');
  });

  it('does not bundle a copied framework again from the build products', async () => {
    writeFlavoredFrameworks();
    const config = makeConfig();
    const dest = path.join(tmpDir, 'artifacts');
    fs.mkdirSync(dest);
    const framework = path.join(config.simulator, 'MyKit.framework');
    fs.mkdirSync(framework, { recursive: true });
    fs.writeFileSync(path.join(framework, 'MyKit'), 'binary');
    mockSpawn.mockResolvedValue({
      stdout: [
        '\t@rpath/React.framework/React (compatibility version 1.0.0)',
        '\t@rpath/ExpoModulesCore.framework/ExpoModulesCore (compatibility version 1.0.0)',
      ].join('\n'),
    } as Awaited<ReturnType<typeof spawnAsync>>);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await iosUtils.copyXCFrameworks(config, dest);

    expect(mockSpawn).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('generatePackageMetadataFile with Swift Package Manager', () => {
  it('declares a binary target for every flavored framework', async () => {
    writeFlavoredFrameworks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    await iosUtils.generatePackageMetadataFile(
      makeConfig({ output: { packageName: 'MyKitArtifacts' } }),
      tmpDir
    );

    const manifest = fs.readFileSync(path.join(tmpDir, 'Package.swift'), 'utf8');
    for (const name of ['MyKit', 'React', 'hermesvm', 'ExpoModulesCore']) {
      expect(manifest).toContain(`path: "xcframeworks/${name}.xcframework"`);
    }
  });

  it('exposes every framework through one library named after the package', async () => {
    writeFlavoredFrameworks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    await iosUtils.generatePackageMetadataFile(
      makeConfig({ output: { packageName: 'MyKitArtifacts-release' } }),
      tmpDir
    );

    const manifest = fs.readFileSync(path.join(tmpDir, 'Package.swift'), 'utf8');
    expect(manifest.match(/\.library\(/g)).toHaveLength(1);
    expect(manifest).toContain('targets: ["MyKit", "React", "hermesvm", "ExpoModulesCore"]');
  });
});

describe('validateSchemeCollision with Swift Package Manager', () => {
  it('fails when the scheme name collides with a flavored framework', () => {
    writeFlavoredFrameworks();
    const { exit } = exitSpies;
    expect(() =>
      iosUtils.validateSchemeCollision(makeConfig({ scheme: 'ExpoModulesCore' }))
    ).toThrow('process.exit');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('fails in a dry run when the manifest exists', () => {
    writeFlavoredFrameworks();
    const { exit } = exitSpies;
    expect(() =>
      iosUtils.validateSchemeCollision(makeConfig({ scheme: 'ExpoModulesCore', dryRun: true }))
    ).toThrow('process.exit');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('passes in a dry run before the setup wrote the manifest', () => {
    expect(() =>
      iosUtils.validateSchemeCollision(makeConfig({ scheme: 'ExpoModulesCore', dryRun: true }))
    ).not.toThrow();
  });
});
