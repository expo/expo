import spawnAsync from '@expo/spawn-async';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import * as iosUtils from '../ios';
import type { IosConfig } from '../types';

jest.mock('@expo/spawn-async', () => jest.fn());

const mockSpawn = spawnAsync as jest.MockedFunction<typeof spawnAsync>;

let tmpDir: string;

const makeConfig = (
  overrides: Partial<Omit<IosConfig, 'project' | 'workspace'>> = {}
): IosConfig => ({
  artifacts: path.join(tmpDir, 'artifacts'),
  buildConfiguration: 'Release',
  derivedDataPath: path.join(tmpDir, 'ios/build'),
  device: path.join(tmpDir, 'ios/build/Build/Products/release-iphoneos'),
  destinations: ['generic/platform=iphoneos', 'generic/platform=iphonesimulator'],
  dryRun: false,
  hostProvidedFrameworks: [],
  output: 'frameworks',
  scheme: 'MyKit',
  simulator: path.join(tmpDir, 'ios/build/Build/Products/release-iphonesimulator'),
  swiftPM: false,
  usePrebuilds: false,
  verbose: false,
  workspace: path.join(tmpDir, 'ios/App.xcworkspace'),
  ...overrides,
});

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brownfield-ios-'));
  mockSpawn.mockReset();
  mockSpawn.mockRejectedValue(new Error('spawnAsync not stubbed'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  jest.restoreAllMocks();
});

describe('createXCframework', () => {
  it('resolves the scheme framework under XCFrameworkIntermediates/ when it is not at the slice root', async () => {
    const config = makeConfig({ dryRun: true });
    const deviceFramework = path.join(
      config.device,
      'XCFrameworkIntermediates',
      'MyKit',
      'MyKit.framework'
    );
    const simulatorFramework = path.join(
      config.simulator,
      'XCFrameworkIntermediates',
      'MyKit',
      'MyKit.framework'
    );
    fs.mkdirSync(deviceFramework, { recursive: true });
    fs.mkdirSync(simulatorFramework, { recursive: true });

    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    await iosUtils.createXCframework(config, config.artifacts);

    const command = log.mock.calls.map((args) => args.join(' ')).join('\n');
    expect(command).toContain(deviceFramework);
    expect(command).toContain(simulatorFramework);
  });

  it('uses the slice root when the framework is there', async () => {
    const config = makeConfig({ dryRun: true });
    const deviceFramework = path.join(config.device, 'MyKit.framework');
    const simulatorFramework = path.join(config.simulator, 'MyKit.framework');
    fs.mkdirSync(deviceFramework, { recursive: true });
    fs.mkdirSync(simulatorFramework, { recursive: true });

    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    await iosUtils.createXCframework(config, config.artifacts);

    const command = log.mock.calls.map((args) => args.join(' ')).join('\n');
    expect(command).toContain(deviceFramework);
    expect(command).toContain(simulatorFramework);
  });

  it('fails with a clear error when the built framework cannot be found', async () => {
    const config = makeConfig();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });

    await expect(iosUtils.createXCframework(config, config.artifacts)).rejects.toThrow(
      'process.exit'
    );
    expect(exit).toHaveBeenCalledWith(1);
  });
});

describe('the nested frameworks check', () => {
  const nestFrameworks = (config: IosConfig) => {
    for (const slice of [config.device, config.simulator]) {
      fs.mkdirSync(path.join(slice, 'MyKit.framework', 'Frameworks', 'ExpoModulesJSI.framework'), {
        recursive: true,
      });
    }
  };

  const expectNestedFrameworksError = async (ship: () => Promise<void>) => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    await expect(ship()).rejects.toThrow('process.exit');
    expect(exit).toHaveBeenCalledWith(1);
    const message = error.mock.calls.map((args) => args.join(' ')).join('\n');
    expect(message).toContain('ExpoModulesJSI.framework');
    expect(message).toContain(path.join(config.device, 'MyKit.framework', 'Frameworks'));
    expect(mockSpawn).not.toHaveBeenCalled();
  };

  let config: IosConfig;
  let previousArtifact: string;

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    previousArtifact = path.join(tmpDir, 'artifacts', 'MyKit.xcframework');
    fs.mkdirSync(previousArtifact, { recursive: true });
  });

  it('fails before shipFrameworks deletes the previous artifacts', async () => {
    config = makeConfig({ verbose: true });
    nestFrameworks(config);

    await expectNestedFrameworksError(() => iosUtils.shipFrameworks(config));
    expect(fs.existsSync(previousArtifact)).toBe(true);
  });

  it('fails before shipSwiftPackage deletes the previous artifacts or writes Package.swift', async () => {
    config = makeConfig({ verbose: true, output: { packageName: 'MyKitPackage' } });
    nestFrameworks(config);

    await expectNestedFrameworksError(() => iosUtils.shipSwiftPackage(config));
    expect(fs.existsSync(previousArtifact)).toBe(true);
    expect(fs.existsSync(path.join(config.artifacts, 'MyKitPackage', 'Package.swift'))).toBe(false);
  });
});

describe('printFrameworksToEmbed', () => {
  it('lists every xcframework written to the artifacts folder', () => {
    const config = makeConfig();
    for (const name of ['MyKit', 'hermesvm', 'ExpoModulesJSI']) {
      fs.mkdirSync(path.join(config.artifacts, `${name}.xcframework`), { recursive: true });
    }
    fs.writeFileSync(path.join(config.artifacts, 'notes.txt'), '');

    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    iosUtils.printFrameworksToEmbed(config);

    const output = log.mock.calls.map((args) => args.join(' ')).join('\n');
    expect(output).toContain('Embed & Sign');
    for (const name of ['MyKit', 'hermesvm', 'ExpoModulesJSI']) {
      expect(output).toContain(`${name}.xcframework`);
    }
    expect(output).not.toContain('notes.txt');
  });
});

describe('enumerateSourceBuiltDeps', () => {
  it('finds the scheme binary under XCFrameworkIntermediates/ and reads its linked frameworks', async () => {
    const config = makeConfig();
    const frameworkDir = path.join(
      config.simulator,
      'XCFrameworkIntermediates',
      'MyKit',
      'MyKit.framework'
    );
    fs.mkdirSync(frameworkDir, { recursive: true });
    fs.writeFileSync(path.join(frameworkDir, 'MyKit'), 'binary');

    mockSpawn.mockResolvedValue({
      stdout: [
        `${path.join(frameworkDir, 'MyKit')}:`,
        '\t@rpath/MyKit.framework/MyKit (compatibility version 1.0.0, current version 1.0.0)',
        '\t@rpath/ExpoModulesJSI.framework/ExpoModulesJSI (compatibility version 1.0.0, current version 1.0.0)',
        '\t/usr/lib/libc++.1.dylib (compatibility version 1.0.0, current version 1800.101.0)',
      ].join('\n'),
    } as any);

    const deps = await iosUtils.enumerateSourceBuiltDeps(config, new Set());
    expect(deps).toEqual(['ExpoModulesJSI']);
  });
});

describe('generatePackageMetadataFile', () => {
  it('does not declare duplicate targets when the scheme name matches a bundled module', async () => {
    // Fake project: a precompiled pod named exactly like the brownfield scheme.
    const podDir = path.join(tmpDir, 'ios', 'Pods', 'TestKit');
    fs.mkdirSync(path.join(podDir, 'TestKit.xcframework'), { recursive: true });
    fs.mkdirSync(path.join(podDir, 'artifacts'), { recursive: true });
    fs.writeFileSync(path.join(podDir, 'artifacts', 'TestKit-release.tar.gz'), '');
    jest.spyOn(process, 'cwd').mockReturnValue(tmpDir);
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    const config = makeConfig({
      scheme: 'TestKit',
      usePrebuilds: true,
      output: { packageName: 'TestPackage-release' },
    });
    await iosUtils.generatePackageMetadataFile(config, tmpDir);

    const manifest = fs.readFileSync(path.join(tmpDir, 'Package.swift'), 'utf8');
    const targetDeclarations = manifest.match(/name: "TestKit"/g) ?? [];
    expect(targetDeclarations).toHaveLength(1);
  });
});

describe('validateSchemeCollision', () => {
  it('fails when the scheme name collides with a bundled framework name', () => {
    const podDir = path.join(tmpDir, 'ios', 'Pods', 'ExpoBrownfield');
    fs.mkdirSync(path.join(podDir, 'ExpoBrownfield.xcframework'), { recursive: true });
    fs.mkdirSync(path.join(podDir, 'artifacts'), { recursive: true });
    fs.writeFileSync(path.join(podDir, 'artifacts', 'ExpoBrownfield-release.tar.gz'), '');
    jest.spyOn(process, 'cwd').mockReturnValue(tmpDir);

    jest.spyOn(console, 'error').mockImplementation(() => {});
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });

    const config = makeConfig({ scheme: 'ExpoBrownfield', usePrebuilds: true });
    expect(() => (iosUtils as any).validateSchemeCollision(config)).toThrow('process.exit');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('passes for a unique scheme name', () => {
    jest.spyOn(process, 'cwd').mockReturnValue(tmpDir);
    const config = makeConfig({ scheme: 'MyKit' });
    expect(() => (iosUtils as any).validateSchemeCollision(config)).not.toThrow();
  });
});

describe('copyXCFrameworks', () => {
  it('keeps the relative symlinks of a versioned framework bundle', async () => {
    const frameworkDir = path.join(
      tmpDir,
      'ios/Pods/React-Core-prebuilt/React.xcframework/ios-arm64_x86_64-maccatalyst/React.framework'
    );
    fs.mkdirSync(path.join(frameworkDir, 'Versions/A'), { recursive: true });
    fs.writeFileSync(path.join(frameworkDir, 'Versions/A/React'), '');
    fs.symlinkSync('A', path.join(frameworkDir, 'Versions/Current'));
    fs.symlinkSync('Versions/Current/React', path.join(frameworkDir, 'React'));
    fs.mkdirSync(
      path.join(
        tmpDir,
        'ios/Pods/hermes-engine/destroot/Library/Frameworks/universal/hermesvm.xcframework'
      ),
      { recursive: true }
    );
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const dest = path.join(tmpDir, 'artifacts');
    const cwd = process.cwd();
    process.chdir(tmpDir);

    try {
      await iosUtils.copyXCFrameworks(makeConfig(), dest);
    } finally {
      process.chdir(cwd);
    }

    const copied = path.join(
      dest,
      'React.xcframework/ios-arm64_x86_64-maccatalyst/React.framework'
    );
    expect(fs.readlinkSync(path.join(copied, 'React'))).toBe('Versions/Current/React');
    expect(fs.readlinkSync(path.join(copied, 'Versions/Current'))).toBe('A');
  });
});
