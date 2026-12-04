import commander from 'commander';
import { vol } from 'memfs';

import { findModulesAsync } from '../../autolinking/findModules';
import { generateModulesProviderAsync } from '../../autolinking/generatePackageList';
import { resolveModulesAsync } from '../../autolinking/resolveModules';
import { PodfilePropertiesError } from '../../platforms/apple/podfileProperties';
import type { ModuleDescriptorIos, SearchResults } from '../../types';
import {
  findPackagesMissingScannedModules,
  generateModulesProviderCommand,
  parseSwiftModuleName,
} from '../generateModulesProviderCommand';

jest.mock('../../autolinking/findModules');
jest.mock('../../autolinking/resolveModules');
jest.mock('../../autolinking/generatePackageList');

function descriptor(partial: Partial<ModuleDescriptorIos>): ModuleDescriptorIos {
  return {
    packageName: 'expo-haptics',
    pods: [],
    flags: undefined,
    modules: [],
    swiftModuleNames: [],
    appDelegateSubscribers: [],
    reactDelegateHandlers: [],
    debugOnly: false,
    ...partial,
  };
}

function searchResultsFor(
  packages: Record<string, { declaresAppleModules?: boolean }>
): SearchResults {
  return Object.fromEntries(
    Object.entries(packages).map(([packageName, { declaresAppleModules = false }]) => [
      packageName,
      {
        path: `/app/node_modules/${packageName}`,
        version: '1.0.0',
        config: { declaresAppleModules: () => declaresAppleModules },
      },
    ])
  ) as unknown as SearchResults;
}

const annotatedSource = '@ExpoModule("ExpoHaptics")\npublic class HapticsModule: Module {}\n';

afterEach(() => {
  vol.reset();
});

describe(findPackagesMissingScannedModules, () => {
  it('returns nothing when every expected package is present in the resolution', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    expect(
      findPackagesMissingScannedModules(
        ['expo-haptics', 'expo-dev-menu'],
        [
          descriptor({ modules: [{ name: null, class: 'HapticsModule' }] }),
          descriptor({
            packageName: 'expo-dev-menu',
            reactDelegateHandlers: ['DevMenuHandler'],
          }),
        ],
        true,
        searchResultsFor({ 'expo-haptics': {}, 'expo-dev-menu': {} })
      )
    ).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('accepts a package that resolves with nothing to link after a successful scan', () => {
    // Every package whose pods support the target is passed here, so the ones carrying no modules
    // at all are expected members of the list rather than a sign of stale state.
    vol.fromJSON({ '/app/node_modules/expo-haptics/ios/HapticsModule.swift': annotatedSource });
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    expect(
      findPackagesMissingScannedModules(
        ['expo-haptics'],
        [descriptor({})],
        true,
        searchResultsFor({ 'expo-haptics': {} })
      )
    ).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns an annotated package left empty by a failed scan', () => {
    vol.fromJSON({ '/app/node_modules/expo-haptics/ios/HapticsModule.swift': annotatedSource });
    expect(
      findPackagesMissingScannedModules(
        ['expo-haptics'],
        [descriptor({})],
        false,
        searchResultsFor({ 'expo-haptics': {} })
      )
    ).toEqual(['expo-haptics']);
  });

  it('ignores a package without annotated classes after a failed scan', () => {
    vol.fromJSON({
      '/app/node_modules/expo-modules-core/ios/ModuleHolder.swift': '/// See `@ExpoModule`.\n',
    });
    expect(
      findPackagesMissingScannedModules(
        ['expo-modules-core'],
        [descriptor({ packageName: 'expo-modules-core' })],
        false,
        searchResultsFor({ 'expo-modules-core': {} })
      )
    ).toEqual([]);
  });

  it('ignores a package that declares its modules after a failed scan', () => {
    // A declared list, even an empty one, opts the package out of scanning, so the failed scan
    // took nothing from it.
    vol.fromJSON({ '/app/node_modules/expo-haptics/ios/HapticsModule.swift': annotatedSource });
    expect(
      findPackagesMissingScannedModules(
        ['expo-haptics'],
        [descriptor({})],
        false,
        searchResultsFor({ 'expo-haptics': { declaresAppleModules: true } })
      )
    ).toEqual([]);
  });

  it('warns when an expected package is missing from the resolution', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    expect(
      findPackagesMissingScannedModules(['expo-haptics'], [], true, searchResultsFor({}))
    ).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^warning: .*expo-haptics/));
  });

  it('ignores resolved packages that were not expected', () => {
    expect(
      findPackagesMissingScannedModules([], [descriptor({})], false, searchResultsFor({}))
    ).toEqual([]);
  });
});

describe(parseSwiftModuleName, () => {
  it('collects the repeated values into Swift module names by pod name', () => {
    const first = parseSwiftModuleName('ProviderPod=PublicKit', undefined);
    expect(parseSwiftModuleName('expo-ui=ExpoUI', first)).toEqual(
      new Map([
        ['ProviderPod', 'PublicKit'],
        ['expo-ui', 'ExpoUI'],
      ])
    );
  });

  it('takes everything after the first `=` as the target name', () => {
    expect(parseSwiftModuleName('ProviderPod=Public=Kit', undefined)).toEqual(
      new Map([['ProviderPod', 'Public=Kit']])
    );
  });

  it.each(['ProviderPod', '=PublicKit', 'ProviderPod=', '='])(
    'rejects %p, which is not in the <podName>=<targetName> form',
    (value) => {
      expect(() => parseSwiftModuleName(value, undefined)).toThrow('<podName>=<targetName>');
    }
  );
});

describe(generateModulesProviderCommand, () => {
  it('resolves the modules with the Swift module names given for the pods', async () => {
    vol.fromJSON({ '/app/package.json': '{}' });
    jest.mocked(findModulesAsync).mockResolvedValue({});
    jest.mocked(resolveModulesAsync).mockResolvedValue([]);
    const cli = new commander.Command().exitOverride() as commander.CommanderStatic;
    generateModulesProviderCommand(cli);

    await cli.parseAsync(
      [
        'generate-modules-provider',
        '--project-root',
        '/app',
        '--target',
        '/app/ExpoModulesProvider.swift',
        '--swift-module-name',
        'ProviderPod=PublicKit',
        '--swift-module-name',
        'expo-ui=ExpoUI',
      ],
      { from: 'user' }
    );

    expect(jest.mocked(resolveModulesAsync).mock.calls[0]?.[2]?.swiftModuleNamesByPod).toEqual(
      new Map([
        ['ProviderPod', 'PublicKit'],
        ['expo-ui', 'ExpoUI'],
      ])
    );
  });
});

describe('generate-modules-provider --strict-podfile-properties', () => {
  function runGenerate(...args: string[]) {
    const cli = new commander.Command().exitOverride() as commander.CommanderStatic;
    generateModulesProviderCommand(cli);
    return cli.parseAsync(
      [
        'generate-modules-provider',
        '--project-root',
        '/app/ios',
        '--target',
        '/app/ios/ExpoModulesProvider.swift',
        '--podfile-properties-file-path',
        '/app/ios/Podfile.properties.json',
        ...args,
      ],
      { from: 'user' }
    );
  }

  beforeEach(() => {
    jest.mocked(findModulesAsync).mockResolvedValue({});
    jest.mocked(resolveModulesAsync).mockResolvedValue([]);
    vol.fromJSON({
      '/app/package.json': '{"name": "app"}',
      '/app/ios/Podfile.properties.json': '{"expo.jsEngine": }',
    });
  });

  it('rejects a broken Podfile properties file when the flag is given', async () => {
    await expect(runGenerate('--strict-podfile-properties')).rejects.toThrow(
      PodfilePropertiesError
    );
    expect(generateModulesProviderAsync).not.toHaveBeenCalled();
  });
});
