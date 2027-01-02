'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

jest.mock('child_process', () => ({ execFileSync: jest.fn(() => ''), spawnSync: jest.fn() }));

const { execFileSync, spawnSync } = require('child_process');
const {
  generateModulesProvider,
  prebuiltMetadata,
  resolveExpoModules,
  runDumpPackages,
} = require('../cli');

function argvFor(options) {
  execFileSync.mockClear();
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-spm-cli-'));
  generateModulesProvider({
    appRoot: path.join(os.tmpdir(), 'app'),
    outDir,
    moduleNames: ['expo', 'expo-font'],
    ...options,
  });
  return execFileSync.mock.calls[0][1];
}

function valueOf(argv, flag) {
  const index = argv.indexOf(flag);
  return index === -1 ? null : argv[index + 1];
}

describe('generateModulesProvider', () => {
  it('always passes the target, app root and platforms', () => {
    const argv = argvFor({});
    expect(argv[1]).toBe('generate-modules-provider');
    expect(valueOf(argv, '--target')).toMatch(/ExpoModulesProvider\.swift$/);
    expect(valueOf(argv, '--app-root')).toBe(path.join(os.tmpdir(), 'app'));
    expect(valueOf(argv, '--platform')).toBe('apple');
    expect(valueOf(argv, '--target-platform')).toBe('ios');
  });

  it('asks the generator to refuse an unusable Podfile properties file', () => {
    expect(argvFor({})).toContain('--strict-podfile-properties');
  });

  it('passes the app target name, entitlements and Podfile properties when resolved', () => {
    const argv = argvFor({
      targetName: 'minimalswiftpm',
      entitlementPath: '/app/ios/minimalswiftpm/minimalswiftpm.entitlements',
      podfilePropertiesPath: '/app/ios/Podfile.properties.json',
    });
    expect(valueOf(argv, '--target-name')).toBe('minimalswiftpm');
    expect(valueOf(argv, '--entitlement')).toBe(
      '/app/ios/minimalswiftpm/minimalswiftpm.entitlements'
    );
    expect(valueOf(argv, '--podfile-properties-file-path')).toBe(
      '/app/ios/Podfile.properties.json'
    );
  });

  it('omits each flag the app does not provide', () => {
    const argv = argvFor({
      targetName: null,
      entitlementPath: null,
      podfilePropertiesPath: null,
    });
    expect(argv).not.toContain('--target-name');
    expect(argv).not.toContain('--entitlement');
    expect(argv).not.toContain('--podfile-properties-file-path');
  });

  // `--packages` is variadic, so anything after it is swallowed as a package name.
  it('keeps the variadic package list last', () => {
    const argv = argvFor({ targetName: 'minimalswiftpm' });
    expect(argv.slice(-3)).toEqual(['--packages', 'expo', 'expo-font']);
  });

  it('passes the Swift module name of each pod not named after its module', () => {
    const argv = argvFor({
      swiftModuleNamesByPod: new Map([
        ['ProviderPod', 'PublicKit'],
        ['expo-ui', 'ExpoUI'],
      ]),
    });
    expect(argv.slice(argv.indexOf('--swift-module-name'), argv.indexOf('--packages'))).toEqual([
      '--swift-module-name',
      'ProviderPod=PublicKit',
      '--swift-module-name',
      'expo-ui=ExpoUI',
    ]);
  });

  // Commander rejects a variadic option with no value, so an app that excludes
  // every Expo module would fail the sync rather than generate an empty registry.
  it('does not run the generator when no packages are autolinked', () => {
    execFileSync.mockClear();
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-spm-cli-'));
    const appRoot = path.join(os.tmpdir(), 'app');

    expect(generateModulesProvider({ appRoot, outDir, moduleNames: [] })).toBeNull();
    expect(execFileSync).not.toHaveBeenCalled();
  });
});

describe('prebuiltMetadata', () => {
  const document = {
    ExpoModulesCore: {
      type: 'internal',
      npmPackage: 'expo-modules-core',
      packageRoot: '/app/node_modules/expo-modules-core',
      podspecDir: '/app/node_modules/expo-modules-core/ios',
      productName: 'ExpoModulesCore',
    },
  };

  it('asks the autolinking CLI for the metadata document, from the app root', () => {
    execFileSync.mockClear();
    execFileSync.mockReturnValue(JSON.stringify(document));

    expect(prebuiltMetadata('/app')).toEqual(document);
    const [, argv, options] = execFileSync.mock.calls[0];
    expect(argv.slice(1)).toEqual(['prebuilt-metadata', '--json']);
    expect(options).toMatchObject({ cwd: '/app', encoding: 'utf8' });
  });
});

describe('resolveExpoModules', () => {
  const resolve = (payload) => {
    execFileSync.mockClear();
    execFileSync.mockReturnValue(JSON.stringify(payload));
    return resolveExpoModules('/app', '/app/ios');
  };

  it('returns the resolved modules and the extra pods declared beside them', () => {
    const modules = [{ packageName: 'expo-camera', pods: [] }];
    const extraDependencies = [{ name: 'MyLocalPod', path: '../vendor/MyLocalPod' }];

    expect(resolve({ modules, extraDependencies, coreFeatures: [] })).toEqual({
      modules,
      extraDependencies,
      buildFromSource: [],
    });
  });

  it('asks the resolver to refuse unusable extra pods', () => {
    resolve({ modules: [] });
    const [, argv] = execFileSync.mock.calls[0];
    expect(argv).toContain('--strict-podfile-properties');
  });

  it('reads Podfile.properties.json from the native project, not the app package root', () => {
    execFileSync.mockClear();
    execFileSync.mockReturnValue(JSON.stringify({ modules: [] }));
    resolveExpoModules('/app', '/app/ios');
    const [, argv, options] = execFileSync.mock.calls[0];
    expect(valueOf(argv, '--project-root')).toBe('/app/ios');
    expect(options).toMatchObject({ cwd: '/app' });
  });

  // Every caller reads `extraDependencies.length`, so it is an array in every shape
  // the CLI answers with.
  it('reports no extra pods when the app declares none', () => {
    expect(resolve({ modules: [] })).toEqual({
      modules: [],
      extraDependencies: [],
      buildFromSource: [],
    });
    expect(resolve({ modules: [], extraDependencies: null })).toEqual({
      modules: [],
      extraDependencies: [],
      buildFromSource: [],
    });
  });

  // The same option CocoaPods reads from this output, in autolinking_manager.rb.
  it("returns the app's buildFromSource patterns", () => {
    const configuration = { buildFromSource: ['expo-haptics', 'ExpoCamera.*'] };
    expect(resolve({ modules: [], configuration }).buildFromSource).toEqual([
      'expo-haptics',
      'ExpoCamera.*',
    ]);
  });

  it('reads the legacy top-level array as modules alone', () => {
    const modules = [{ packageName: 'expo-camera', pods: [] }];

    expect(resolve(modules)).toEqual({ modules, extraDependencies: [], buildFromSource: [] });
  });
});

describe('runDumpPackages', () => {
  const roots = ['/modules/expo-haptics', '/modules/expo-camera'];

  it('maps each root to the JSON its dump printed or to the error it failed with', () => {
    spawnSync.mockReturnValueOnce({
      status: 0,
      stdout: JSON.stringify([
        { root: roots[0], json: '{"name":"ExpoHaptics"}' },
        {
          root: roots[1],
          error: { code: 1, stderr: 'error: Invalid manifest', message: 'failed' },
        },
      ]),
    });
    const dumps = runDumpPackages(roots);
    expect(JSON.parse(spawnSync.mock.lastCall[2].input)).toEqual(roots);
    expect(dumps.get(roots[0])).toEqual({ json: '{"name":"ExpoHaptics"}' });
    const { error } = dumps.get(roots[1]);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ message: 'failed', code: 1, stderr: 'error: Invalid manifest' });
  });

  it('returns no dumps when the batch fails, so each manifest is dumped on its own', () => {
    spawnSync.mockReturnValueOnce({ status: 1, stdout: '' });
    expect(runDumpPackages(roots).size).toBe(0);
  });
});
