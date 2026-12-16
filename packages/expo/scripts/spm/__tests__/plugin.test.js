'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

jest.mock('../cli', () => ({
  resolveExpoModules: jest.fn(),
  prebuiltMetadata: jest.fn(() => ({})),
  generateModulesProvider: jest.fn(() => null),
  runDumpPackage: jest.fn(),
}));
// The properties reader stays real, so a gated product is decided by a file on
// disk rather than by a stand-in for it.
jest.mock('../app-target', () => ({
  ...jest.requireActual('../app-target'),
  resolveAppTarget: jest.fn(() => ({
    targetName: null,
    entitlementPath: null,
    podfilePropertiesPath: null,
  })),
}));
// Only what touches the filesystem is faked; the pure helpers stay real, so the
// plugin is tested against the ordering and the collision check it really applies.
jest.mock('../flavored-frameworks', () => ({
  ...jest.requireActual('../flavored-frameworks'),
  resolveFlavoredFramework: jest.fn(({ frameworkName }) =>
    frameworkName === 'ExpoModulesCore' ? { id: 'ExpoModulesCore', name: 'ExpoModulesCore' } : null
  ),
  resolveSpmDependencyFrameworks: jest.fn(() => []),
  hasPrecompiledArtifact: jest.fn(() => false),
  resolveHeadersXCFramework: jest.fn(() => null),
  prepareCompileInterfaces: jest.fn(() => '/abs/interfaces'),
  frameworkSource: jest.fn(() => null),
  resolveHeadersXCFrameworkWithSource: jest.fn(({ productName }) => ({
    xcframework: `/abs/${productName}Headers.xcframework`,
    source: null,
  })),
}));
// The module-root walk stays real; it is spied on so a test can assert that a
// root React Native already resolved made the walk unnecessary.
jest.mock('../classify', () => {
  const actual = jest.requireActual('../classify');
  return { ...actual, findModuleRoot: jest.fn(actual.findModuleRoot) };
});
// The pure-Swift emitter stays real; it is spied on so a test can count its calls
// or stand in an outcome the real emitter has no fixture for.
jest.mock('../manifests', () => {
  const actual = jest.requireActual('../manifests');
  return { ...actual, emitPureSwiftSourcePackage: jest.fn(actual.emitPureSwiftSourcePackage) };
});
// The real direct emitter builds a compile-only xcframework with xcrun.
jest.mock('../direct', () => ({
  ...jest.requireActual('../direct'),
  emitDirectPackage: jest.fn(),
  emitCompanionPackage: jest.fn(),
}));

const {
  resolveExpoModules,
  prebuiltMetadata,
  generateModulesProvider,
  runDumpPackage,
} = require('../cli');
const { resolveAppTarget } = require('../app-target');
const { findModuleRoot } = require('../classify');
const { spmUpdateCommand } = require('../commands');
const {
  UnsupportedModulesError,
  isPluginError,
  pluginError,
  renderBuildFromSourceFallbackWarning,
  renderPodfileOnlySettingsWarning,
} = require('../diagnostics');
const { emitCompanionPackage, emitDirectPackage } = require('../direct');
const { emitPureSwiftSourcePackage } = require('../manifests');
const { SETTINGS_PACKAGES, settingsPackageFiles } = require('../settings-packages');
const {
  artifactBaseDirs,
  frameworkSource,
  prepareCompileInterfaces,
  resolveFlavoredFramework,
  resolveHeadersXCFramework,
  resolveHeadersXCFrameworkWithSource,
  resolveSpmDependencyFrameworks,
  hasPrecompiledArtifact,
} = require('../flavored-frameworks');
const {
  captureConsole,
  makeGitRepo,
  makeTempDir,
  metadataEntry,
  printed,
  printedWarnings,
  releaseStubMarker,
  removeTempDirs,
  rerunSpmUpdate,
  runPlugin,
  spec,
  thrownBy,
  writeXCFrameworkInfoPlist,
} = require('./helpers');

afterAll(removeTempDirs);

/**
 * A `resolve` result from `[packageName, [[podName, podspecDir], …], fields]` per module, where
 * the optional `fields`, such as `{ debugOnly: true }`, are added to the module.
 */
function modulesOf(modules, extraDependencies = []) {
  return {
    modules: modules.map(([packageName, pods, fields]) => ({
      packageName,
      pods: pods.map(([podName, podspecDir]) => ({ podName, podspecDir })),
      ...fields,
    })),
    extraDependencies,
  };
}

const coreAt = (podspecDir) => ['expo-modules-core', [['ExpoModulesCore', podspecDir]]];

function pureSwiftModule(root, podName, podspec) {
  const podspecDir = path.join(root, 'ios');
  fs.mkdirSync(podspecDir, { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"module"}');
  fs.writeFileSync(path.join(podspecDir, 'A.swift'), '// swift\n');
  fs.writeFileSync(path.join(podspecDir, `${podName}.podspec`), podspec);
  return podspecDir;
}

/** A module whose ios directory holds only its podspec, as expo-dev-client's does. */
function umbrellaModule(root, podName, podspec) {
  const podspecDir = path.join(root, 'ios');
  fs.mkdirSync(podspecDir, { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"module"}');
  fs.writeFileSync(path.join(podspecDir, `${podName}.podspec`), podspec);
  return podspecDir;
}

/** Writes `spm.config.json` at a module root: an object as JSON, or raw text. */
function writeSpmConfig(root, config) {
  fs.writeFileSync(
    path.join(root, 'spm.config.json'),
    typeof config === 'string' ? config : JSON.stringify(config)
  );
}

/**
 * `swift package dump-package` JSON for a checked-in manifest exporting `product`, whose
 * target depends on the ExpoModulesCoreHeaders product when `onCoreHeaders` is set.
 */
function dumpedManifest(name, product, { onCoreHeaders }) {
  return JSON.stringify({
    name,
    dependencies: onCoreHeaders ? [{ fileSystem: [{ identity: 'expomodulescoreheaders' }] }] : [],
    products: [{ name: product, type: { library: ['automatic'] }, targets: [product] }],
    targets: [
      {
        name: product,
        type: 'regular',
        path: 'ios',
        dependencies: onCoreHeaders
          ? [{ product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null] }]
          : [],
      },
    ],
  });
}

/** A module SwiftPM cannot build from source: ObjC++ sources and no manifest. */
function mixedModule(root, podName) {
  const podspecDir = path.join(root, 'ios');
  fs.mkdirSync(podspecDir, { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"module"}');
  fs.writeFileSync(path.join(podspecDir, `${podName}.mm`), '// objc++\n');
  fs.writeFileSync(path.join(podspecDir, `${podName}.podspec`), spec());
  return podspecDir;
}

/** A podspec outside any npm package: the module-root walk has nothing to find. */
function podspecOnly(tmp, podName) {
  const dir = path.join(tmp, 'podspecs', podName);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${podName}.podspec`), spec());
  return dir;
}

/** Makes the registry generator write a non-empty provider under `outDir`. */
function providerWrittenTo(outDir) {
  generateModulesProvider.mockReset();
  generateModulesProvider.mockImplementation(() => {
    const providerPath = path.join(outDir, 'expo', 'ExpoModulesProvider.swift');
    fs.mkdirSync(path.dirname(providerPath), { recursive: true });
    fs.writeFileSync(providerPath, 'ExpoModulesCore.self\n');
    return providerPath;
  });
}

/** Returns the module-level mocks to the defaults every describe starts from. */
function restoreModuleMocks() {
  prebuiltMetadata.mockReturnValue({});
  resolveAppTarget.mockReset();
  resolveAppTarget.mockReturnValue({
    targetName: null,
    entitlementPath: null,
    podfilePropertiesPath: null,
  });
  generateModulesProvider.mockReset();
  generateModulesProvider.mockReturnValue(null);
  resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
    frameworkName === 'ExpoModulesCore' ? { id: 'ExpoModulesCore', name: 'ExpoModulesCore' } : null
  );
  resolveSpmDependencyFrameworks.mockReset();
  resolveSpmDependencyFrameworks.mockReturnValue([]);
  hasPrecompiledArtifact.mockReset();
  hasPrecompiledArtifact.mockReturnValue(false);
  resolveHeadersXCFramework.mockReset();
  resolveHeadersXCFramework.mockReturnValue(null);
  prepareCompileInterfaces.mockImplementation(() => '/abs/interfaces');
  frameworkSource.mockImplementation(() => null);
  resolveHeadersXCFrameworkWithSource.mockImplementation(({ productName }) => ({
    xcframework: `/abs/${productName}Headers.xcframework`,
    source: null,
  }));
}

// The plugin reads these variables, so a value exported in the shell must not decide what a test
// sees.
const pluginEnvNames = ['EXPO_USE_PRECOMPILED_MODULES', 'EXPO_IMAGE_DISABLE_LIBDAV1D'];
const shellPluginEnv = Object.fromEntries(pluginEnvNames.map((name) => [name, process.env[name]]));
beforeEach(() => {
  for (const name of pluginEnvNames) delete process.env[name];
});
afterAll(() => {
  for (const name of pluginEnvNames) {
    if (shellPluginEnv[name] == null) delete process.env[name];
    else process.env[name] = shellPluginEnv[name];
  }
});

const barcodeGate = {
  podfileProperty: 'expo.camera.barcode-scanner-enabled',
  disabledValue: 'false',
};

/** Points the app target at a real Podfile.properties.json (an object, or raw text), or none. */
function withPodfileProperties(tmp, properties) {
  const appIosDir = path.join(tmp, 'app', 'ios');
  fs.mkdirSync(appIosDir, { recursive: true });
  let podfilePropertiesPath = null;
  if (properties != null) {
    podfilePropertiesPath = path.join(appIosDir, 'Podfile.properties.json');
    fs.writeFileSync(
      podfilePropertiesPath,
      typeof properties === 'string' ? properties : JSON.stringify(properties)
    );
  }
  resolveAppTarget.mockReset();
  resolveAppTarget.mockReturnValue({
    targetName: null,
    entitlementPath: null,
    podfilePropertiesPath,
  });
}

/** The warnings naming modules a buildFromSource pattern matched that were linked precompiled. */
const fallbackWarnings = (logs) =>
  printedWarnings(logs.warn).filter((text) => text.includes('buildFromSource'));

const coreFallback = (entry) => ({
  podName: 'ExpoModulesCore',
  packageName: 'expo-modules-core',
  entry,
});

/** The arguments the framework resolver was called with for one package. */
const resolvedFor = (packageName) =>
  resolveFlavoredFramework.mock.calls
    .map(([args]) => args)
    .find((args) => args.packageName === packageName);

describe('the pure-Swift branch', () => {
  const logs = captureConsole();
  let outDir;
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-plugin-');
    outDir = path.join(tmp, 'out');
    const dirs = {
      core: pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec()),
      good: pureSwiftModule(
        path.join(tmp, 'expo-asset'),
        'ExpoAsset',
        spec("  s.platforms = { :ios => '16.4' }")
      ),
      linked: pureSwiftModule(
        path.join(tmp, 'expo-media-library'),
        'ExpoMediaLibrary',
        spec("  s.platforms = { :ios => '16.4' }", "  s.frameworks = 'Photos', 'PhotosUI'")
      ),
      // podspecDir is the module root here: the podspec still lives in ios/.
      rootPodspecDir: path.join(tmp, 'expo-localization'),
      xcconfig: pureSwiftModule(
        path.join(tmp, 'expo-screen-capture'),
        'ExpoScreenCapture',
        spec(
          "  s.platforms = { :ios => '16.4' }",
          '  s.pod_target_xcconfig = {',
          "    'OTHER_LDFLAGS' => '$(inherited) -lc++'",
          '  }'
        )
      ),
    };
    pureSwiftModule(
      path.join(tmp, 'expo-localization'),
      'ExpoLocalization',
      spec('  s.pod_target_xcconfig = {', "    'OTHER_LDFLAGS' => '$(inherited) -lc++'", '  }')
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(dirs.core),
        ['expo-asset', [['ExpoAsset', dirs.good]]],
        ['expo-media-library', [['ExpoMediaLibrary', dirs.linked]]],
        ['expo-screen-capture', [['ExpoScreenCapture', dirs.xcconfig]]],
        ['expo-localization', [['ExpoLocalization', dirs.rootPodspecDir]]],
      ])
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  it('fails the sync for a module whose linkage only its podspec declares', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        reason: 'needs-manifest-for-linkage',
        podName: 'ExpoMediaLibrary',
        line: 3,
        snippet: "s.frameworks = 'Photos', 'PhotosUI'",
      }),
    ]);
    const report = printed(logs.error);
    expect(report).toContain('ExpoMediaLibrary.podspec:3');
    expect(report).toContain('linkerSettings');
  });

  it('emits no package for it, while the modules around it still render', () => {
    const emitted = (product) => path.join(outDir, 'expo', 'expo-source', product, 'Package.swift');
    expect(fs.existsSync(emitted('ExpoMediaLibrary'))).toBe(false);
    expect(fs.existsSync(emitted('ExpoAsset'))).toBe(true);
  });

  it('finds the podspec under ios/ when the pod points at the module root', () => {
    const report = printed(logs.warn);
    expect(report).toContain('ExpoLocalization.podspec:3');
    expect(
      fs.existsSync(path.join(outDir, 'expo', 'expo-source', 'ExpoLocalization', 'Package.swift'))
    ).toBe(true);
  });

  it('emits a module that links through its xcconfig, and warns about the flags', () => {
    const report = printed(logs.warn);
    expect(report).toContain('warning: Expo module "expo-screen-capture"');
    expect(report).toContain('ExpoScreenCapture.podspec:4');
    expect(report).toContain('-lc++');
    expect(
      fs.existsSync(path.join(outDir, 'expo', 'expo-source', 'ExpoScreenCapture', 'Package.swift'))
    ).toBe(true);
  });
});

describe('the expo-updates script phase', () => {
  captureConsole({ each: true });

  afterEach(() => {
    withPodfileProperties(makeTempDir('expo-spm-updates-phase-reset-'), null);
    restoreModuleMocks();
  });

  /** Syncs ExpoModulesCore and the modules in `packages`, with `properties` in the Podfile properties. */
  function updatesPhaseScript(packages, properties) {
    const tmp = makeTempDir('expo-spm-updates-phase-');
    const listed = [['expo-modules-core', 'ExpoModulesCore'], ...packages].map(
      ([packageName, podName]) => [
        packageName,
        [[podName, pureSwiftModule(path.join(tmp, packageName), podName, spec())]],
      ]
    );
    resolveExpoModules.mockReturnValue(modulesOf(listed));
    withPodfileProperties(tmp, properties);
    providerWrittenTo(path.join(tmp, 'out'));
    const { scriptPhases } = runPlugin(tmp);
    return scriptPhases.find((phase) => phase.id === 'expo-updates.resources')?.script ?? null;
  }

  it('forces bundling when the updatesNativeDebug Podfile property is on', () => {
    expect(updatesPhaseScript([['expo-updates', 'EXUpdates']], null)).not.toContain(
      'FORCE_BUNDLING=1'
    );
    expect(
      updatesPhaseScript([['expo-updates', 'EXUpdates']], { updatesNativeDebug: 'true' })
    ).toContain('export FORCE_BUNDLING=1');
  });

  it('is left out when the expo.updates.createUpdatesResources Podfile property is false', () => {
    expect(
      updatesPhaseScript([['expo-updates', 'EXUpdates']], {
        'expo.updates.createUpdatesResources': 'false',
      })
    ).toBeNull();
  });
});

describe('the @expo/log-box script phases', () => {
  captureConsole({ each: true });
  const savedEnv = process.env.EXPO_UNSTABLE_LOG_BOX;

  afterEach(() => {
    if (savedEnv === undefined) delete process.env.EXPO_UNSTABLE_LOG_BOX;
    else process.env.EXPO_UNSTABLE_LOG_BOX = savedEnv;
    restoreModuleMocks();
  });

  /** The ids of the @expo/log-box phases a sync emits, with `.bundle-on-demand` in its root or not. */
  function logBoxPhaseIds({ unstableLogBox, bundleOnDemand = false }) {
    if (unstableLogBox == null) delete process.env.EXPO_UNSTABLE_LOG_BOX;
    else process.env.EXPO_UNSTABLE_LOG_BOX = unstableLogBox;
    const tmp = makeTempDir('expo-spm-log-box-phases-');
    const logBoxRoot = path.join(tmp, '@expo', 'log-box');
    const listed = [
      ['expo-modules-core', 'ExpoModulesCore'],
      ['@expo/log-box', 'ExpoLogBox'],
    ].map(([packageName, podName]) => [
      packageName,
      [
        [
          podName,
          pureSwiftModule(
            packageName === '@expo/log-box' ? logBoxRoot : path.join(tmp, packageName),
            podName,
            spec()
          ),
        ],
      ],
    ]);
    if (bundleOnDemand) fs.writeFileSync(path.join(logBoxRoot, '.bundle-on-demand'), '');
    resolveExpoModules.mockReturnValue(modulesOf(listed));
    withPodfileProperties(tmp, null);
    providerWrittenTo(path.join(tmp, 'out'));
    return runPlugin(tmp)
      .scriptPhases.map((phase) => phase.id)
      .filter((id) => id.startsWith('expo-log-box.'));
  }

  it('adds them when EXPO_UNSTABLE_LOG_BOX is on, the bundle phase only for a root with .bundle-on-demand', () => {
    expect(logBoxPhaseIds({ unstableLogBox: 'true' })).toEqual(['expo-log-box.resources']);
    expect(logBoxPhaseIds({ unstableLogBox: '1', bundleOnDemand: true })).toEqual([
      'expo-log-box.bundle',
      'expo-log-box.resources',
    ]);
    expect(logBoxPhaseIds({ unstableLogBox: undefined, bundleOnDemand: true })).toEqual([]);
    expect(logBoxPhaseIds({ unstableLogBox: '0', bundleOnDemand: true })).toEqual([]);
  });
});

describe('the module registry', () => {
  const logs = captureConsole({ each: true });
  let tmp;
  let outDir;
  let appIosDir;
  let core;

  const run = () => runPlugin(tmp);

  const writesProvider = (body) => () => {
    const providerPath = path.join(outDir, 'expo', 'ExpoModulesProvider.swift');
    fs.mkdirSync(path.dirname(providerPath), { recursive: true });
    fs.writeFileSync(providerPath, body);
    return providerPath;
  };

  beforeEach(() => {
    tmp = makeTempDir('expo-spm-provider-');
    outDir = path.join(tmp, 'out');
    appIosDir = path.join(tmp, 'app', 'ios');
    // ExpoModulesCore is the only pod the framework resolver mock covers, so it
    // is emitted as precompiled and nothing is left unsupported.
    core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    resolveExpoModules.mockReturnValue(modulesOf([coreAt(core)]));
    generateModulesProvider.mockReset();
    generateModulesProvider.mockImplementation(writesProvider('ExpoModulesCore.self\n'));
    resolveAppTarget.mockReset();
    resolveAppTarget.mockReturnValue({
      targetName: null,
      entitlementPath: null,
      podfilePropertiesPath: null,
    });
  });

  it('generates the provider for the app target that compiles it', () => {
    resolveAppTarget.mockReturnValue({
      targetName: 'minimalswiftpm',
      entitlementPath: '/app/ios/minimalswiftpm/minimalswiftpm.entitlements',
      podfilePropertiesPath: '/app/ios/Podfile.properties.json',
    });
    const result = run();

    expect(resolveAppTarget).toHaveBeenCalledWith(appIosDir, expect.anything());
    expect(generateModulesProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        appRoot: path.dirname(appIosDir),
        moduleNames: ['expo-modules-core'],
        targetName: 'minimalswiftpm',
        entitlementPath: '/app/ios/minimalswiftpm/minimalswiftpm.entitlements',
        podfilePropertiesPath: '/app/ios/Podfile.properties.json',
      })
    );
    expect(result.generatedSources).toEqual([
      { path: path.join(outDir, 'expo', 'ExpoModulesProvider.swift') },
    ]);
  });

  it('resolves modules from the app package and Podfile properties from its ios dir', () => {
    run();

    expect(resolveExpoModules).toHaveBeenCalledWith(path.dirname(appIosDir), appIosDir);
  });

  it('reports a broken Podfile.properties.json before resolving modules', () => {
    withPodfileProperties(tmp, '[]');
    resolveExpoModules.mockClear();

    expect(run).toThrow(/so the plugin cannot tell which products this app links/);
    expect(resolveExpoModules).not.toHaveBeenCalled();
  });

  it('fails the sync when generation throws, instead of warning past it', () => {
    generateModulesProvider.mockImplementation(() => {
      throw new Error('expo-modules-autolinking exited with code 1');
    });

    expect(run).toThrow(/ExpoModulesProvider\.swift/);
    expect(run).toThrow(/expo-modules-autolinking exited with code 1/);
    expect(run).toThrow(spmUpdateCommand());
    expect(printed(logs.warn)).not.toContain('ExpoModulesProvider');
  });

  // Workspaces hoist react-native above the app, where node_modules/react-native is missing.
  it("names the update command through the app's react-native, relative to the app root", () => {
    generateModulesProvider.mockImplementation(() => {
      throw new Error('expo-modules-autolinking exited with code 1');
    });
    const hoistedApp = () =>
      runPlugin(tmp, {
        projectRoot: path.join(tmp, 'apps', 'mobile'),
        appRoot: path.join(tmp, 'apps', 'mobile', 'ios'),
        reactNativeRoot: path.join(tmp, 'node_modules', 'react-native'),
      });

    expect(hoistedApp).toThrow(
      '`node ../../node_modules/react-native/scripts/setup-apple-spm.js update`'
    );
  });

  it('resolves a hoisted react-native from the app root when the context names none', () => {
    generateModulesProvider.mockImplementation(() => {
      throw new Error('expo-modules-autolinking exited with code 1');
    });
    const reactNativeRoot = path.join(tmp, 'node_modules', 'react-native');
    fs.mkdirSync(reactNativeRoot, { recursive: true });
    fs.writeFileSync(path.join(reactNativeRoot, 'package.json'), '{"name":"react-native"}');
    const hoistedApp = () =>
      runPlugin(tmp, {
        projectRoot: path.join(tmp, 'apps', 'mobile'),
        appRoot: path.join(tmp, 'apps', 'mobile', 'ios'),
        reactNativeRoot: undefined,
      });

    expect(hoistedApp).toThrow(
      '`node ../../node_modules/react-native/scripts/setup-apple-spm.js update`'
    );
  });

  it('fails the sync when generation writes no provider although modules resolved', () => {
    generateModulesProvider.mockReturnValue(null);

    expect(run).toThrow(/wrote no ExpoModulesProvider\.swift/);
    expect(run).toThrow(/1 Expo module/);
  });

  // The registry's other inputs: app groups come from the entitlements file,
  // inline-module registration from Podfile.properties.json.
  it('watches the entitlements and Podfile properties files it generated against', () => {
    resolveAppTarget.mockReturnValue({
      targetName: 'minimalswiftpm',
      entitlementPath: '/app/ios/minimalswiftpm/minimalswiftpm.entitlements',
      podfilePropertiesPath: '/app/ios/Podfile.properties.json',
    });

    const { watchPaths } = run();
    expect(watchPaths).toEqual(
      expect.arrayContaining([
        '/app/ios/minimalswiftpm/minimalswiftpm.entitlements',
        '/app/ios/Podfile.properties.json',
      ])
    );
    // RN resolves nothing for the plugin: a relative watch path would be read
    // against whichever directory the sync happens to run from.
    expect(watchPaths.every((watched) => path.isAbsolute(watched))).toBe(true);
  });

  it('watches only absolute paths', () => {
    expect(run().watchPaths.every((watched) => path.isAbsolute(watched))).toBe(true);
  });

  // React Native re-syncs when a watched path that was absent appears, so creating the file
  // later still runs the gates that read it.
  it('watches Podfile.properties.json even when the app has none yet', () => {
    expect(run().watchPaths).toContain(path.join(appIosDir, 'Podfile.properties.json'));
  });

  // Excluding every Expo module is a legitimate configuration, not a failure.
  it('generates nothing, and fails nothing, when no modules are autolinked', () => {
    resolveExpoModules.mockReturnValue(modulesOf([]));
    generateModulesProvider.mockReturnValue(null);

    expect(run().generatedSources).toEqual([]);
  });

  // A regex heuristic over the generated Swift must never gate a build.
  it('only warns when the generated provider registers nothing', () => {
    generateModulesProvider.mockImplementation(writesProvider('// no modules\n'));

    expect(run).not.toThrow();
    expect(printed(logs.warn)).toContain('ExpoModulesProvider.swift is EMPTY');
  });

  it('prints every warning of a sync in one block', () => {
    generateModulesProvider.mockImplementation(writesProvider('// no modules\n'));
    run();

    expect(logs.warn).toHaveBeenCalledTimes(1);
    const [block] = logs.warn.mock.calls[0];
    expect(block).toContain('do not link React');
    expect(block).toContain('ExpoModulesProvider.swift is EMPTY');
  });

  it('says what to do next when React Native passes no React dependency', () => {
    generateModulesProvider.mockImplementation(writesProvider('// no modules\n'));
    run();

    const [block] = logs.warn.mock.calls[0];
    const reactLine = block.split('\n').find((line) => line.includes('do not link React'));
    expect(reactLine).toContain('Update React Native');
  });

  it('prints the warnings of a sync that fails', () => {
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core)], [{ name: 'MyLocalPod', path: '../vendor/MyLocalPod' }])
    );
    generateModulesProvider.mockImplementation(() => {
      throw new Error('expo-modules-autolinking exited with code 1');
    });

    expect(run).toThrow(/Generating ExpoModulesProvider\.swift/);
    expect(logs.warn).toHaveBeenCalledTimes(1);
    const [block] = logs.warn.mock.calls[0];
    expect(block).toContain('do not link React');
    expect(block).toContain('MyLocalPod');
  });
});

// The metadata document (`expo-modules-autolinking prebuilt-metadata`) publishes
// the pod → npm package → product join. The plugin reads identity from it
// instead of re-deriving it from the filesystem.
describe('module identity from the prebuilt-metadata document', () => {
  captureConsole();
  let thrown;
  let dirs;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-identity-');
    dirs = {
      core: pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec()),
      // The podspec sits outside the npm package, so only the document knows its root.
      skiaPodspecs: path.join(tmp, 'podspecs', 'skia'),
      skiaPackage: path.join(tmp, 'node_modules', '@shopify', 'react-native-skia'),
      adapter: mixedModule(path.join(tmp, 'expo-worklets-adapter'), 'ExpoModulesWorkletsAdapter'),
      legacy: mixedModule(path.join(tmp, 'expo-legacy'), 'ExpoLegacy'),
      stale: mixedModule(path.join(tmp, 'expo-stale'), 'ExpoStale'),
      vanished: path.join(tmp, 'vanished'),
    };
    fs.mkdirSync(dirs.skiaPodspecs, { recursive: true });
    fs.writeFileSync(path.join(dirs.skiaPodspecs, 'react-native-skia.podspec'), spec());
    mixedModule(dirs.skiaPackage, 'RNSkia');

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(dirs.core),
        ['@shopify/react-native-skia', [['react-native-skia', dirs.skiaPodspecs]]],
        ['expo-worklets-adapter', [['ExpoModulesWorkletsAdapter', dirs.adapter]]],
        ['expo-legacy', [['ExpoLegacy', dirs.legacy]]],
        ['expo-stale', [['ExpoStale', dirs.stale]]],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      'react-native-skia': metadataEntry(dirs.skiaPackage, 'RNSkia'),
      ExpoModulesWorkletsAdapter: metadataEntry(
        path.dirname(dirs.adapter),
        'ExpoModulesWorkletsAdapter',
        { sourceOnly: true }
      ),
      ExpoStale: metadataEntry(dirs.vanished, 'ExpoStale'),
    });
    resolveFlavoredFramework.mockClear();
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  // The artifact is named after the PRODUCT: react-native-skia ships RNSkia.xcframework.
  it('looks the xcframework up under the product name, not the pod name', () => {
    expect(resolvedFor('@shopify/react-native-skia')).toMatchObject({ frameworkName: 'RNSkia' });
  });

  it('takes the module root from the document', () => {
    expect(resolvedFor('@shopify/react-native-skia')).toMatchObject({
      moduleRoot: dirs.skiaPackage,
    });
  });

  it('falls back to the nearest package.json for a pod the document does not cover', () => {
    expect(resolvedFor('expo-legacy')).toMatchObject({
      frameworkName: 'ExpoLegacy',
      moduleRoot: path.dirname(dirs.legacy),
    });
  });

  // A document entry pointing at a directory that is gone is not identity.
  it('falls back when the documented package root does not exist', () => {
    expect(resolvedFor('expo-stale')).toMatchObject({ moduleRoot: path.dirname(dirs.stale) });
  });

  it('reports a documented product as prebuildable, against the documented root', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toContainEqual(
      expect.objectContaining({
        reason: 'prebuild-available',
        podName: 'react-native-skia',
        productName: 'RNSkia',
        moduleRoot: dirs.skiaPackage,
      })
    );
  });

  // A source-only product never becomes an artifact, so it is no prebuild remedy.
  it('does not offer a prebuild for a source-only product', () => {
    expect(thrown.unsupported).toContainEqual(
      expect.objectContaining({
        reason: 'mixed-no-manifest',
        podName: 'ExpoModulesWorkletsAdapter',
        productName: 'ExpoModulesWorkletsAdapter',
      })
    );
  });

  it('offers no product for a pod the document does not cover', () => {
    expect(thrown.unsupported).toContainEqual(
      expect.objectContaining({
        reason: 'mixed-no-manifest',
        podName: 'ExpoLegacy',
        productName: null,
      })
    );
  });
});

describe('the watched module roots', () => {
  captureConsole();
  let watchPaths;
  let packageRoot;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-watch-');
    const outDir = path.join(tmp, 'out');
    const podspecDir = pureSwiftModule(path.join(tmp, 'podspecs'), 'ExpoModulesCore', spec());
    packageRoot = path.join(tmp, 'node_modules', 'expo-modules-core');
    fs.mkdirSync(packageRoot, { recursive: true });
    fs.writeFileSync(path.join(packageRoot, 'package.json'), '{"name":"expo-modules-core"}');
    fs.writeFileSync(path.join(packageRoot, 'expo-module.config.json'), '{}');
    writeSpmConfig(packageRoot, {});
    resolveExpoModules.mockReturnValue(modulesOf([coreAt(podspecDir)]));
    prebuiltMetadata.mockReturnValue({
      ExpoModulesCore: metadataEntry(packageRoot, 'ExpoModulesCore'),
    });
    providerWrittenTo(outDir);
    ({ watchPaths } = runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('watches the staleness inputs under the documented package root', () => {
    expect(watchPaths).toContain(path.join(packageRoot, 'expo-module.config.json'));
  });

  // It declares the products the plugin links precompiled.
  it('watches spm.config.json', () => {
    expect(watchPaths).toContain(path.join(packageRoot, 'spm.config.json'));
  });
});

// The product name has to reach the artifact declaration, not just the resolver
// call: react-native-skia ships RNSkia.xcframework.
describe('a precompiled product whose name differs from its pod name', () => {
  captureConsole();
  let result;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-product-');
    const outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const skiaPodspecDir = path.join(tmp, 'podspecs', 'skia');
    const skiaPackage = path.join(tmp, 'node_modules', '@shopify', 'react-native-skia');
    fs.mkdirSync(skiaPodspecDir, { recursive: true });
    fs.writeFileSync(path.join(skiaPodspecDir, 'react-native-skia.podspec'), spec());
    mixedModule(skiaPackage, 'RNSkia');

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['@shopify/react-native-skia', [['react-native-skia', skiaPodspecDir]]],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      'react-native-skia': metadataEntry(skiaPackage, 'RNSkia'),
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || frameworkName === 'RNSkia'
        ? { id: frameworkName.toLowerCase(), frameworkName }
        : null
    );
    providerWrittenTo(outDir);
    result = runPlugin(tmp);
  });

  afterAll(restoreModuleMocks);

  it('declares the framework under the product name', () => {
    expect(result.flavoredFrameworks.map((f) => f.frameworkName)).toEqual([
      'ExpoModulesCore',
      'RNSkia',
    ]);
  });
});

describe('the source-emit pass', () => {
  captureConsole();
  let outDir;
  let packageRoot;
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-source-root-');
    outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    // The Swift sources live in the npm package; the pod points elsewhere, so
    // only the document leads to a root the emit can work from.
    packageRoot = path.join(tmp, 'node_modules', 'expo-remote');
    pureSwiftModule(packageRoot, 'ExpoRemote', spec("  s.platforms = { :ios => '16.4' }"));
    const podspecDir = path.join(tmp, 'podspecs', 'remote');
    fs.mkdirSync(podspecDir, { recursive: true });
    fs.writeFileSync(
      path.join(podspecDir, 'ExpoRemote.podspec'),
      spec("  s.platforms = { :ios => '16.4' }")
    );

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-remote', [['ExpoRemote', podspecDir]]]])
    );
    prebuiltMetadata.mockReturnValue({ ExpoRemote: metadataEntry(packageRoot, 'ExpoRemote') });
    providerWrittenTo(outDir);
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('emits the pure-Swift package found at the documented root', () => {
    expect(thrown).toBeNull();
    const pkgDir = path.join(outDir, 'expo', 'expo-source', 'ExpoRemote');
    expect(fs.readFileSync(path.join(pkgDir, 'Package.swift'), 'utf8')).toContain(
      'name: "ExpoRemote"'
    );
    expect(fs.realpathSync(path.join(pkgDir, 'root'))).toBe(fs.realpathSync(packageRoot));
  });

  // Without this flag a module using @Field or @Record compiles to "external macro
  // implementation could not be found", which is the failure CocoaPods avoids in
  // `project_integrator.rb#integrate_core_macro_plugins`.
  it('hands the emitted package the Swift macro plugin', () => {
    const out = fs.readFileSync(
      path.join(outDir, 'expo', 'expo-source', 'ExpoRemote', 'Package.swift'),
      'utf8'
    );
    expect(out).toContain('"-Xfrontend", "-load-plugin-executable", "-Xfrontend"');
    expect(out).toMatch(/expo-modules-macros\/apple\/ExpoModulesMacros#ExpoModulesMacros/);
  });
});

// expo-dev-client is the case: its podspec only depends on modules autolinked on their own.
describe('a module whose ios directory holds only its podspec', () => {
  const logs = captureConsole();
  let outDir;
  let result;
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-umbrella-');
    outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const umbrella = umbrellaModule(path.join(tmp, 'expo-dev-client'), 'expo-dev-client', spec());
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-dev-client', [['expo-dev-client', umbrella]]]])
    );
    providerWrittenTo(outDir);
    thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
  });

  afterAll(restoreModuleMocks);

  it('links nothing for it and reports nothing about it', () => {
    expect(thrown).toBeNull();
    expect(
      fs.existsSync(path.join(outDir, 'expo', 'expo-source', 'expo-dev-client', 'Package.swift'))
    ).toBe(false);
    expect(result.productDependencies.map((dep) => dep.name)).not.toContain('expo-dev-client');
    expect(printed(logs.error)).not.toContain('expo-dev-client');
    expect(printed(logs.warn)).not.toContain('expo-dev-client');
  });

  it('lists it as having nothing to compile', () => {
    expect(printed(logs.log)).toContain('nothing to compile (1): expo-dev-client');
    expect(printed(logs.log)).toContain('not supported (0): —');
  });
});

// CocoaPods raises every Expo module to ExpoModulesCore's deployment floor, and the
// prebuilt-metadata document is the only place that floor comes from.
describe('the iOS deployment floor', () => {
  captureConsole();
  let outDir;
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-floor-');
    outDir = path.join(tmp, 'out');
    const roots = {
      core: path.join(tmp, 'expo-modules-core'),
      low: path.join(tmp, 'expo-low'),
      high: path.join(tmp, 'expo-high'),
      // Its podspec disagrees with the document, so the winner is observable.
      disagreeing: path.join(tmp, 'expo-disagreeing'),
      // Absent from the document entirely — the case a config-less package lands in.
      absent: path.join(tmp, 'expo-absent'),
    };
    const dirs = {
      core: pureSwiftModule(
        roots.core,
        'ExpoModulesCore',
        spec("  s.platforms = { :ios => '16.4' }")
      ),
      low: pureSwiftModule(roots.low, 'ExpoLow', spec("  s.platforms = { :ios => '15.0' }")),
      high: pureSwiftModule(roots.high, 'ExpoHigh', spec("  s.platforms = { :ios => '17.0' }")),
      disagreeing: pureSwiftModule(
        roots.disagreeing,
        'ExpoDisagreeing',
        spec("  s.platforms = { :ios => '18.0' }")
      ),
      absent: pureSwiftModule(
        roots.absent,
        'ExpoAbsent',
        spec("  s.platforms = { :ios => '18.0' }")
      ),
    };
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(dirs.core),
        ['expo-low', [['ExpoLow', dirs.low]]],
        ['expo-high', [['ExpoHigh', dirs.high]]],
        ['expo-disagreeing', [['ExpoDisagreeing', dirs.disagreeing]]],
        ['expo-absent', [['ExpoAbsent', dirs.absent]]],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoModulesCore: metadataEntry(roots.core, 'ExpoModulesCore', {
        iosDeploymentTarget: '16.4',
      }),
      ExpoLow: metadataEntry(roots.low, 'ExpoLow', { iosDeploymentTarget: '15.0' }),
      ExpoHigh: metadataEntry(roots.high, 'ExpoHigh', { iosDeploymentTarget: '17.0' }),
      ExpoDisagreeing: metadataEntry(roots.disagreeing, 'ExpoDisagreeing', {
        iosDeploymentTarget: '17.5',
      }),
    });
    providerWrittenTo(outDir);
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  const emitted = (product) =>
    fs.readFileSync(path.join(outDir, 'expo', 'expo-source', product, 'Package.swift'), 'utf8');

  it('raises a module declaring less than ExpoModulesCore to the core floor', () => {
    expect(thrown).toBeNull();
    expect(emitted('ExpoLow')).toContain('platforms: [.iOS("16.4")],');
  });

  it('leaves a module declaring more than ExpoModulesCore alone', () => {
    expect(emitted('ExpoHigh')).toContain('platforms: [.iOS("17.0")],');
  });

  // 17.5 is neither the podspec's 18.0 nor the core floor, so only the document
  // can be its source.
  it('takes the floor from the document, not from the podspec', () => {
    expect(emitted('ExpoDisagreeing')).toContain('platforms: [.iOS("17.5")],');
  });

  // Its podspec asks for 18.0 and gets 16.4: a module the document does not describe
  // has no floor of its own, so it lands on the core floor every module is raised to.
  it('gives a module the document omits the core floor, not its podspec floor', () => {
    expect(emitted('ExpoAbsent')).toContain('platforms: [.iOS("16.4")],');
  });
});

// A precompiled module links its SwiftPM packages (SDWebImage, ZXingObjC, …) as
// separate XCFrameworks. RN takes them in the same flat array as the modules.
describe('the SwiftPM packages a precompiled module links', () => {
  const logs = captureConsole();
  let result;
  let roots;
  let compiled;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-deps-plugin-');
    const outDir = path.join(tmp, 'out');
    roots = { core: path.join(tmp, 'expo-modules-core'), image: path.join(tmp, 'expo-image') };
    const core = pureSwiftModule(roots.core, 'ExpoModulesCore', spec());
    const imagePodspecDir = mixedModule(roots.image, 'ExpoImage');
    fs.writeFileSync(
      path.join(imagePodspecDir, 'ExpoImage.podspec'),
      spec(
        "  s.dependency 'ExpoModulesCore'",
        "  s.dependency 'SDWebImage'",
        "  s.dependency 'libavif/libdav1d'",
        "  s.dependency 'SomeUnmappedPod'"
      )
    );

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-image', [['ExpoImage', imagePodspecDir]]]])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoImage: {
        packageRoot: roots.image,
        productName: 'ExpoImage',
        spmPackages: [
          {
            url: 'https://github.com/SDWebImage/SDWebImage.git',
            productName: 'SDWebImage',
            version: { exact: '5.21.6' },
          },
          {
            url: 'https://github.com/SDWebImage/libavif-Xcode.git',
            productName: 'libavif',
            version: { exact: '1.0.0' },
          },
        ],
      },
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || frameworkName === 'ExpoImage'
        ? { id: frameworkName === 'ExpoImage' ? 'expo-image' : 'expo-modules-core', frameworkName }
        : null
    );
    resolveSpmDependencyFrameworks.mockReturnValue([
      { id: 'expo-sdweb-image', frameworkName: 'SDWebImage' },
      { id: 'expo-libavif', frameworkName: 'libavif' },
    ]);
    providerWrittenTo(outDir);
    // Snapshotted at call time: the plugin hands the builder the same array it
    // returns, so reading the retained argument afterwards would prove nothing
    // about what the builder was given.
    prepareCompileInterfaces.mockImplementation((frameworks) => {
      compiled = frameworks.map((framework) => framework.frameworkName);
      return '/abs/interfaces';
    });
    result = runPlugin(tmp);
  });

  afterAll(restoreModuleMocks);

  it('resolves them from the product names of the spmPackages a precompiled pod declares', () => {
    expect(resolveSpmDependencyFrameworks).toHaveBeenCalledWith([
      expect.objectContaining({
        podName: 'ExpoModulesCore',
        moduleRoot: roots.core,
        spmDependencies: [],
      }),
      expect.objectContaining({
        podName: 'ExpoImage',
        moduleRoot: roots.image,
        spmDependencies: ['SDWebImage', 'libavif'],
      }),
    ]);
  });

  it('declares each one beside the modules, exactly once', () => {
    expect(result.flavoredFrameworks).toEqual([
      { id: 'expo-image', frameworkName: 'ExpoImage' },
      { id: 'expo-libavif', frameworkName: 'libavif' },
      { id: 'expo-modules-core', frameworkName: 'ExpoModulesCore' },
      { id: 'expo-sdweb-image', frameworkName: 'SDWebImage' },
    ]);
  });

  it('compiles their headers into the interface tree', () => {
    expect(compiled).toEqual(['ExpoImage', 'libavif', 'ExpoModulesCore', 'SDWebImage']);
  });

  it('warns about the pods a precompiled module depends on that nothing provides', () => {
    const report = printed(logs.warn);
    expect(report).toContain('warning: Expo module "expo-image" (pod ExpoImage)');
    expect(report).toContain('SomeUnmappedPod');
  });

  it('keeps the dependencies it resolved, and their subspecs, out of that warning', () => {
    const report = printed(logs.warn);
    expect(report).not.toContain('SDWebImage');
    expect(report).not.toContain('libavif');
  });
});

// expo-image's podspec drops libdav1d, and with it libavif's dav1d codec, under this property.
const DISABLE_LIBDAV1D = 'expo-image.disable-libdav1d';
const libdav1dDisabled = { [DISABLE_LIBDAV1D]: 'true' };

const libavifWithCoreVariant = (url) => ({
  url,
  productName: 'libavif',
  version: { exact: '1.0.0' },
  manifestPatches: [{ find: '"libaom"', replace: '"libdav1d"' }],
  variants: [
    {
      name: 'core',
      when: { podfileProperty: DISABLE_LIBDAV1D, equals: 'true' },
      manifestPatches: [{ find: '"libaom"', replace: '' }],
    },
  ],
});

const gatedLibdav1d = (url) => ({
  url,
  productName: 'libdav1d',
  version: { exact: '1.2.0' },
  manifestPatches: [{ find: '"dav1d/src/arm", ', replace: '' }],
  autolinkWhen: { podfileProperty: DISABLE_LIBDAV1D, disabledValue: 'true' },
});

describe('the SwiftPM packages a precompiled module links under Podfile properties', () => {
  captureConsole();

  afterEach(() => {
    resolveAppTarget.mockReturnValue({
      targetName: null,
      entitlementPath: null,
      podfilePropertiesPath: null,
    });
    restoreModuleMocks();
  });

  /** What the plugin resolves precompiled ExpoImage's SwiftPM frameworks from, under `properties`. */
  function imageConsumer(properties) {
    const tmp = makeTempDir('expo-spm-deps-variant-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const imageRoot = path.join(tmp, 'expo-image');
    const image = mixedModule(imageRoot, 'ExpoImage');
    const spmPackages = [
      {
        url: 'https://github.com/SDWebImage/SDWebImage.git',
        productName: 'SDWebImage',
        version: { exact: '5.21.6' },
      },
      libavifWithCoreVariant('https://github.com/SDWebImage/libavif-Xcode.git'),
      gatedLibdav1d('https://github.com/SDWebImage/libdav1d-Xcode.git'),
    ];
    writeSpmConfig(imageRoot, { products: [{ name: 'ExpoImage', spmPackages }] });
    prebuiltMetadata.mockReturnValue({
      ExpoImage: { packageRoot: imageRoot, productName: 'ExpoImage', spmPackages },
    });
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-image', [['ExpoImage', image]]]])
    );
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || frameworkName === 'ExpoImage'
        ? { id: frameworkName, frameworkName }
        : null
    );
    withPodfileProperties(tmp, properties);
    providerWrittenTo(path.join(tmp, 'out'));
    resolveSpmDependencyFrameworks.mockClear();
    runPlugin(tmp);
    return resolveSpmDependencyFrameworks.mock.calls[0][0].find(
      (consumer) => consumer.podName === 'ExpoImage'
    );
  }

  it('leaves out a package whose autolinkWhen condition is not met, and resolves the selected variant', () => {
    expect(imageConsumer(libdav1dDisabled)).toEqual(
      expect.objectContaining({
        spmDependencies: ['SDWebImage', 'libavif'],
        spmDependencyVariants: { libavif: { name: 'core', podfileProperty: DISABLE_LIBDAV1D } },
      })
    );
  });

  it('resolves libdav1d and the default libavif unless the property is "true"', () => {
    const defaults = { spmDependencies: ['SDWebImage', 'libavif', 'libdav1d'] };
    expect(imageConsumer(libdav1dDisabled)).not.toEqual(expect.objectContaining(defaults));
    for (const properties of [null, { [DISABLE_LIBDAV1D]: 'false' }]) {
      const consumer = imageConsumer(properties);
      expect(consumer).toEqual(expect.objectContaining(defaults));
      expect(consumer.spmDependencyVariants ?? {}).toEqual({});
    }
  });

  it.each(['1', 'true'])(
    'leaves out libdav1d when EXPO_IMAGE_DISABLE_LIBDAV1D is "%s" and there is no key',
    (value) => {
      process.env.EXPO_IMAGE_DISABLE_LIBDAV1D = value;
      expect(imageConsumer(null)).toEqual(
        expect.objectContaining({
          spmDependencies: ['SDWebImage', 'libavif'],
          spmDependencyVariants: { libavif: { name: 'core', podfileProperty: DISABLE_LIBDAV1D } },
        })
      );
    }
  );

  it('names the linked packages that declare variants, whichever variant is selected', () => {
    for (const properties of [null, libdav1dDisabled]) {
      expect(imageConsumer(properties).spmDependenciesWithVariants).toEqual(['libavif']);
    }
  });
});

describe('a dependency that collides with a precompiled module', () => {
  captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-collision-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const fooRoot = path.join(tmp, 'expo-foo');
    const fooPodspecDir = mixedModule(fooRoot, 'ExpoFoo');

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-foo', [['ExpoFoo', fooPodspecDir]]]])
    );
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || frameworkName === 'ExpoFoo'
        ? {
            id: frameworkName === 'ExpoFoo' ? 'expo-foo' : 'expo-modules-core',
            frameworkName,
            flavors: { debug: `/abs/${frameworkName}.xcframework` },
          }
        : null
    );
    // `Foo` and `ExpoFoo` are different products with the same stable id.
    resolveSpmDependencyFrameworks.mockReturnValue([
      { id: 'expo-foo', frameworkName: 'Foo', flavors: { debug: '/abs/Foo.xcframework' } },
    ]);
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('fails the sync naming both products, instead of handing React Native a graph it rejects', () => {
    expect(thrown).not.toBeNull();
    expect(thrown.message).toContain('ExpoFoo');
    expect(thrown.message).toContain('Foo');
    expect(thrown.message).toContain('framework id "expo-foo"');
  });
});

describe('a package whose first pod alone is precompiled', () => {
  const logs = captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-multipod-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const multiPodspecDir = mixedModule(path.join(tmp, 'expo-multi'), 'ExpoMulti');
    fs.writeFileSync(
      path.join(multiPodspecDir, 'ExpoMulti.podspec'),
      spec("  s.dependency 'SomeUnmappedPod'")
    );

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        [
          'expo-multi',
          [
            ['ExpoMulti', multiPodspecDir],
            ['ExpoMultiHelper', multiPodspecDir],
          ],
        ],
      ])
    );
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || frameworkName === 'ExpoMulti'
        ? { id: frameworkName.toLowerCase(), frameworkName }
        : null
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  // The sibling pod is buildable neither way, so the sync fails on it — as it did
  // before this change. The warning is what must not double.
  it('fails only on the sibling pod SwiftPM cannot build', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([expect.objectContaining({ podName: 'ExpoMultiHelper' })]);
  });

  it('warns about its unmapped dependencies once, not once per pass', () => {
    const report = printed(logs.warn);
    expect(report.match(/warning: Expo module "expo-multi"/g)).toHaveLength(1);
  });
});

describe('the checked-in manifest branch', () => {
  const logs = captureConsole();
  let outDir;
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-plugin-manifest-');
    outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const vendored = path.join(tmp, 'expo-vendored');
    const vendoredPodspecDir = pureSwiftModule(vendored, 'ExpoVendored', spec());
    fs.writeFileSync(
      path.join(vendored, 'Package.swift'),
      '// swift-tools-version: 6.0\n// checked in by the module\n'
    );
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'ExpoVendored',
        products: [
          { name: 'ExpoVendored', type: { library: ['automatic'] }, targets: ['ExpoVendored'] },
        ],
        targets: [
          {
            name: 'ExpoVendored',
            type: 'regular',
            path: 'ios',
            dependencies: [{ byName: ['VendoredKit', null] }],
          },
          { name: 'VendoredKit', type: 'binary', path: 'ios/VendoredKit.xcframework' },
        ],
      })
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-vendored', [['ExpoVendored', vendoredPodspecDir]]]])
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  it('fails the sync for a manifest depending on a target it cannot declare', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        reason: 'unsupported-target-dependency',
        podName: 'ExpoVendored',
        dependencies: [{ target: 'ExpoVendored', dependsOn: 'VendoredKit', kind: 'binary' }],
      }),
    ]);
    expect(printed(logs.error)).toContain(
      'target "ExpoVendored" depends on "VendoredKit", a binary target'
    );
  });

  it('emits no package for it', () => {
    expect(
      fs.existsSync(path.join(outDir, 'expo', 'expo-source', 'ExpoVendored', 'Package.swift'))
    ).toBe(false);
  });
});

describe('a module with a checked-in manifest', () => {
  const logs = captureConsole({ each: true });

  afterEach(() => {
    emitDirectPackage.mockReset();
    runDumpPackage.mockReset();
    resolveAppTarget.mockReturnValue({
      targetName: null,
      entitlementPath: null,
      podfilePropertiesPath: null,
    });
    restoreModuleMocks();
  });

  /**
   * Syncs expo-haptics (pod ExpoHaptics) with a checked-in manifest that depends on the
   * ExpoModulesCore headers when `onCoreHeaders`, an artifact when `precompiled`, the app's
   * `buildFromSource` patterns, `spmConfig` as its spm.config.json, `podfileProperties` as
   * the app's Podfile.properties.json, `podfile` as its Podfile, and `flags` as the
   * autolinking flags every resolved module carries. `manifest` replaces that dumped manifest.
   * `onEmit` gets the options the direct package is emitted with. `autolinked` lists more
   * modules to autolink, as `modulesOf` takes them.
   */
  function sync({
    onCoreHeaders,
    precompiled,
    buildFromSource,
    spmConfig,
    manifest,
    podfileProperties = null,
    podfile = null,
    flags,
    onEmit,
    autolinked = [],
  }) {
    const tmp = makeTempDir('expo-spm-direct-rule-');
    withPodfileProperties(tmp, podfileProperties);
    if (podfile != null) fs.writeFileSync(path.join(tmp, 'app', 'ios', 'Podfile'), podfile);
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const moduleRoot = path.join(tmp, 'expo-haptics');
    const podspecDir = pureSwiftModule(moduleRoot, 'ExpoHaptics', spec());
    fs.writeFileSync(path.join(moduleRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
    if (spmConfig != null) writeSpmConfig(moduleRoot, spmConfig);
    runDumpPackage.mockReturnValue(
      manifest ?? dumpedManifest('expo-haptics', 'ExpoHaptics', { onCoreHeaders })
    );
    const resolved = modulesOf([
      coreAt(core),
      ['expo-haptics', [['ExpoHaptics', podspecDir]]],
      ...autolinked,
    ]);
    resolveExpoModules.mockReturnValue({
      ...resolved,
      modules: resolved.modules.map((module) => (flags ? { ...module, flags } : module)),
      ...(buildFromSource != null ? { buildFromSource } : {}),
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || (precompiled && frameworkName === 'ExpoHaptics')
        ? { id: frameworkName, frameworkName }
        : null
    );
    emitDirectPackage.mockImplementation((options) => {
      onEmit?.(options);
      return {
        ok: {
          packageDep: { name: 'expo-haptics', path: moduleRoot },
          productDeps: [{ name: 'ExpoHaptics', package: 'expo-haptics' }],
          spmProductNames: [],
          partlyProvidedPackages: [],
          localPackages: [],
        },
      };
    });
    const outDir = path.join(tmp, 'out');
    providerWrittenTo(outDir);
    let result = null;
    const thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
    return {
      thrown,
      result,
      moduleRoot,
      outDir,
      generatedManifest: path.join(outDir, 'expo', 'expo-source', 'expo-haptics', 'Package.swift'),
      frameworks: result?.flavoredFrameworks.map((f) => f.frameworkName).sort(),
      watchPaths: result?.watchPaths,
    };
  }

  const linkedPrecompiled = ({ thrown, frameworks }) => {
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoHaptics', 'ExpoModulesCore']);
    expect(emitDirectPackage).not.toHaveBeenCalled();
  };

  const builtDirect = ({ thrown, frameworks, moduleRoot }) => {
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoModulesCore']);
    expect(emitDirectPackage).toHaveBeenCalledTimes(1);
    expect(emitDirectPackage).toHaveBeenCalledWith(
      expect.objectContaining({
        moduleRoot,
        packageName: 'expo-haptics',
        manifest: expect.objectContaining({ name: 'expo-haptics' }),
      })
    );
    expect(printed(logs.log)).toContain('source via direct checked-in manifest (1): expo-haptics');
  };

  it('links its artifact, though the manifest depends on the ExpoModulesCore headers', () => {
    linkedPrecompiled(sync({ onCoreHeaders: true, precompiled: true }));
  });

  it('never evaluates the manifest of a module linked precompiled', () => {
    sync({ onCoreHeaders: true, precompiled: true });
    expect(runDumpPackage).not.toHaveBeenCalled();
  });

  it('is built from a manifest that depends on the ExpoModulesCore headers when it has no artifact', () => {
    builtDirect(sync({ onCoreHeaders: true, precompiled: false }));
  });

  it('is built from a generated package, though it has an artifact, when buildFromSource lists it and its manifest does not depend on the ExpoModulesCore headers', () => {
    const { thrown, frameworks, generatedManifest } = sync({
      onCoreHeaders: false,
      precompiled: true,
      buildFromSource: ['expo-haptics'],
    });
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoModulesCore']);
    expect(emitDirectPackage).not.toHaveBeenCalled();
    expect(fs.existsSync(generatedManifest)).toBe(true);
    expect(printed(logs.log)).toContain('source via checked-in manifest (1): expo-haptics');
  });

  it('is built from a generated package when its manifest does not depend on the ExpoModulesCore headers', () => {
    const { thrown, generatedManifest } = sync({ onCoreHeaders: false, precompiled: false });
    expect(thrown).toBeNull();
    expect(emitDirectPackage).not.toHaveBeenCalled();
    expect(fs.existsSync(generatedManifest)).toBe(true);
    expect(printed(logs.log)).toContain('source via checked-in manifest (1): expo-haptics');
    expect(printed(logs.log)).toContain('source via direct checked-in manifest (0): —');
  });

  it("is built from a manifest that depends only on a React Native library's placeholder", () => {
    builtDirect(
      sync({
        precompiled: false,
        manifest: JSON.stringify({
          name: 'expo-haptics',
          dependencies: [{ fileSystem: [{ identity: 'rnworkletsheaders' }] }],
          products: [
            { name: 'ExpoHaptics', type: { library: ['automatic'] }, targets: ['ExpoHaptics'] },
          ],
          targets: [
            {
              name: 'ExpoHaptics',
              type: 'regular',
              path: 'ios',
              dependencies: [{ product: ['RNWorkletsHeaders', 'RNWorkletsHeaders', null, null] }],
            },
          ],
        }),
      })
    );
  });

  it('is built from a manifest that depends only on the ExpoUpdatesSettings package', () => {
    const result = sync({
      precompiled: false,
      manifest: JSON.stringify({
        name: 'expo-haptics',
        dependencies: [{ fileSystem: [{ identity: 'expoupdatessettings' }] }],
        products: [
          { name: 'ExpoHaptics', type: { library: ['automatic'] }, targets: ['ExpoHaptics'] },
        ],
        targets: [
          {
            name: 'ExpoHaptics',
            type: 'regular',
            path: 'ios',
            dependencies: [{ product: ['ExpoUpdatesSettings', 'ExpoUpdatesSettings', null, null] }],
          },
        ],
      }),
    });
    builtDirect(result);
    expect(emitDirectPackage).toHaveBeenCalledWith(
      expect.objectContaining({
        settingsPackages: ['ExpoUpdatesSettings'],
        settingsInputs: {
          env: process.env,
          podfileProperties: {},
          autolinkedPackages: new Set(['expo-modules-core', 'expo-haptics']),
          packageVersion: expect.any(Function),
          moduleVersion: expect.any(Function),
        },
      })
    );
  });

  const settingsManifest = (settingsPackage) =>
    JSON.stringify({
      name: 'expo-haptics',
      dependencies: [{ fileSystem: [{ identity: settingsPackage.toLowerCase() }] }],
      products: [
        { name: 'ExpoHaptics', type: { library: ['automatic'] }, targets: ['ExpoHaptics'] },
      ],
      targets: [
        {
          name: 'ExpoHaptics',
          type: 'regular',
          path: 'ios',
          dependencies: [{ product: [settingsPackage, settingsPackage, null, null] }],
        },
      ],
    });

  it('reads a version for a settings package from the package.json the app resolves', () => {
    const { moduleRoot } = sync({ onCoreHeaders: true, precompiled: false });
    const appRoot = path.join(path.dirname(moduleRoot), 'app');
    const packageDir = path.join(appRoot, 'node_modules', 'expo-observe');
    fs.mkdirSync(packageDir, { recursive: true });
    fs.writeFileSync(
      path.join(packageDir, 'package.json'),
      JSON.stringify({ name: 'expo-observe', version: '7.0.1' })
    );
    const { packageVersion } = emitDirectPackage.mock.lastCall[0].settingsInputs;

    expect(packageVersion('expo-observe')).toBe('7.0.1');
    const thrown = thrownBy(() => packageVersion('expo-missing'));
    expect(thrown.message).toContain(
      `Could not read the version of expo-missing: the app at ${appRoot} resolves no expo-missing/package.json.`
    );
    expect(thrown.message).toContain('npx expo install expo-missing');
    expect(thrown.message).toContain(spmUpdateCommand());
  });

  it.each([
    ['no "version"', JSON.stringify({ name: 'expo-observe' })],
    ['a null "version"', JSON.stringify({ name: 'expo-observe', version: null })],
  ])('fails the sync to read a settings package version when package.json has %s', (_, json) => {
    const { moduleRoot } = sync({ onCoreHeaders: true, precompiled: false });
    const packageDir = path.join(path.dirname(moduleRoot), 'app', 'node_modules', 'expo-observe');
    fs.mkdirSync(packageDir, { recursive: true });
    fs.writeFileSync(path.join(packageDir, 'package.json'), json);
    const { packageVersion } = emitDirectPackage.mock.lastCall[0].settingsInputs;

    const thrown = thrownBy(() => packageVersion('expo-observe'));
    expect(isPluginError(thrown)).toBe(true);
    expect(thrown.message).toContain(
      `Could not read the version of expo-observe: ${fs.realpathSync(packageDir)}/package.json has no "version".`
    );
    expect(thrown.message).toContain('npx expo install expo-observe');
    expect(thrown.message).toContain(spmUpdateCommand());
  });

  /** Writes `<app>/node_modules/<packageName>/package.json`, and returns its real path. */
  function writeAppPackage(moduleRoot, packageName, text) {
    const manifestPath = path.join(
      path.dirname(moduleRoot),
      'app',
      'node_modules',
      packageName,
      'package.json'
    );
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(manifestPath, text);
    return fs.realpathSync(manifestPath);
  }

  // Node and CocoaPods accept a package.json with a byte order mark, which JSON.parse rejects.
  it('reads a settings package version from a package.json with a byte order mark', () => {
    const { moduleRoot } = sync({ onCoreHeaders: true, precompiled: false });
    writeAppPackage(moduleRoot, 'expo-observe', '﻿{"name":"expo-observe","version":"7.0.1"}');
    const { packageVersion } = emitDirectPackage.mock.lastCall[0].settingsInputs;

    expect(packageVersion('expo-observe')).toBe('7.0.1');
  });

  it('fails the sync, naming the file, when the package.json of a settings package version is truncated', () => {
    const { moduleRoot } = sync({ onCoreHeaders: true, precompiled: false });
    const manifestPath = writeAppPackage(
      moduleRoot,
      'react-native',
      '{"name":"react-native","version":"0.8'
    );
    const { packageVersion } = emitDirectPackage.mock.lastCall[0].settingsInputs;

    const thrown = thrownBy(() => packageVersion('react-native'));
    expect(isPluginError(thrown)).toBe(true);
    expect(thrown.message).toContain(
      `Could not read the version of react-native: ${manifestPath} is not valid JSON.`
    );
    expect(thrown.message).toContain(
      'If the file is still not valid JSON, delete node_modules and install your dependencies again.'
    );
    expect(thrown.message).toContain(spmUpdateCommand());
  });

  // From inside the expo package, Node resolves `expo` to that package. Jest's resolver does not,
  // so this runs in Node.
  it("reads the version of expo from the app's expo, not from the expo the plugin runs from", () => {
    const appRoot = makeTempDir('expo-spm-app-');
    fs.writeFileSync(path.join(appRoot, 'package.json'), '{"name":"app"}');
    fs.mkdirSync(path.join(appRoot, 'node_modules', 'expo'), { recursive: true });
    fs.writeFileSync(
      path.join(appRoot, 'node_modules', 'expo', 'package.json'),
      JSON.stringify({ name: 'expo', version: '99.1.0' })
    );

    const { stdout, stderr } = spawnSync(
      process.execPath,
      [
        '-e',
        'const [plugin, appRoot] = process.argv.slice(1); console.log(require(plugin).readAppPackageVersion(appRoot, "expo").version);',
        path.join(__dirname, '..', 'plugin.js'),
        appRoot,
      ],
      { encoding: 'utf8' }
    );

    expect(stderr).toBe('');
    expect(stdout).toBe('99.1.0\n');
  });

  it('watches the package.json of each version ExpoObserveSettings holds', () => {
    const versionSources = [];
    const { thrown, watchPaths } = sync({
      precompiled: false,
      manifest: settingsManifest('ExpoObserveSettings'),
      onEmit: ({ moduleRoot, settingsInputs }) => {
        for (const name of ['expo-observe', 'react-native', 'expo']) {
          versionSources.push(
            writeAppPackage(moduleRoot, name, JSON.stringify({ name, version: '1.0.0' }))
          );
        }
        SETTINGS_PACKAGES.ExpoObserveSettings.constants(settingsInputs);
      },
    });
    expect(thrown).toBeNull();
    expect(watchPaths).toEqual(expect.arrayContaining(versionSources));
  });

  it('reads the version of expo-observe where autolinking found it, which the app does not resolve', () => {
    const observeRoot = path.join(makeTempDir('expo-spm-autolinked-'), 'expo-observe');
    const observePodspecDir = pureSwiftModule(observeRoot, 'ExpoObserve', spec());
    const observeManifest = path.join(observeRoot, 'package.json');
    fs.writeFileSync(observeManifest, JSON.stringify({ name: 'expo-observe', version: '7.0.1' }));
    let versions = null;
    const { thrown, watchPaths } = sync({
      precompiled: false,
      manifest: settingsManifest('ExpoObserveSettings'),
      autolinked: [['expo-observe', [['ExpoObserve', observePodspecDir]]]],
      onEmit: ({ moduleRoot, settingsInputs }) => {
        writeAppPackage(moduleRoot, 'react-native', '{"name":"react-native","version":"0.88.0"}');
        writeAppPackage(moduleRoot, 'expo', '{"name":"expo","version":"58.0.0"}');
        versions = Object.fromEntries(
          SETTINGS_PACKAGES.ExpoObserveSettings.constants(settingsInputs).map(({ name, value }) => [
            name,
            value,
          ])
        );
      },
    });

    expect(thrown).toBeNull();
    expect(versions).toMatchObject({
      EXPO_OBSERVE_VERSION: '7.0.1',
      REACT_NATIVE_VERSION: '0.88.0',
      EXPO_SDK_VERSION: '58.0.0',
    });
    expect(watchPaths).toContain(observeManifest);
  });

  it.each([
    ['as it stands', true],
    ['through a generated package', false],
  ])('evaluates its manifest once when it is built %s', (_, onCoreHeaders) => {
    sync({ onCoreHeaders, precompiled: false });
    expect(runDumpPackage).toHaveBeenCalledTimes(1);
  });

  // CocoaPods matches each entry as `^entry$` against the pod name and the npm package name:
  // precompiled_modules.rb#build_from_source?.
  it.each([
    ['its pod name', ['ExpoHaptics']],
    ['its npm package name', ['expo-haptics']],
    ['a pattern matching its npm package name', ['expo-hap.*']],
    ['a pattern matching its pod name', ['Expo(Haptics|Camera)']],
    ['one of several entries', ['expo-camera', 'ExpoHap.*']],
  ])(
    'is built from source, though it has an artifact, when buildFromSource lists %s',
    (_, buildFromSource) => {
      builtDirect(sync({ onCoreHeaders: true, precompiled: true, buildFromSource }));
    }
  );

  it.each([['Haptics'], ['expo-hap'], ['Expo'], ['xExpoHaptics']])(
    'links its artifact when buildFromSource lists %s, which matches only part of a name',
    (entry) => {
      linkedPrecompiled(sync({ onCoreHeaders: true, precompiled: true, buildFromSource: [entry] }));
    }
  );

  it('fails the sync naming a buildFromSource entry that is not a regular expression', () => {
    const { thrown } = sync({
      onCoreHeaders: true,
      precompiled: true,
      buildFromSource: ['expo-(haptics'],
    });
    expect(thrown?.message).toContain('"expo-(haptics"');
    expect(thrown.message).toContain('buildFromSource');
    expect(thrown.message).toContain('regular expression');
    expect(thrown.message).toContain(rerunSpmUpdate);
    expect(thrown.cause).toBeInstanceOf(SyntaxError);
  });

  it('is built from source when a pattern matches every module, and only ExpoModulesCore is named as linked precompiled', () => {
    builtDirect(sync({ onCoreHeaders: true, precompiled: true, buildFromSource: ['.*'] }));
    expect(fallbackWarnings(logs)).toEqual([
      renderBuildFromSourceFallbackWarning([coreFallback('.*')]),
    ]);
  });

  it('is built from source when the Podfile properties set EXPO_USE_PRECOMPILED_MODULES to "false"', () => {
    builtDirect(
      sync({
        onCoreHeaders: true,
        precompiled: true,
        podfileProperties: { EXPO_USE_PRECOMPILED_MODULES: 'false' },
      })
    );
  });

  it('is built from source when EXPO_USE_PRECOMPILED_MODULES is "false" and buildFromSource lists another module', () => {
    builtDirect(
      sync({
        onCoreHeaders: true,
        precompiled: true,
        buildFromSource: ['expo-camera'],
        podfileProperties: { EXPO_USE_PRECOMPILED_MODULES: 'false' },
      })
    );
  });

  it('does not warn that ExpoModulesCore stays precompiled when EXPO_USE_PRECOMPILED_MODULES is "false"', () => {
    sync({
      onCoreHeaders: true,
      precompiled: true,
      podfileProperties: { EXPO_USE_PRECOMPILED_MODULES: 'false' },
    });
    expect(fallbackWarnings(logs)).toEqual([]);
  });

  it('keeps the warning for a buildFromSource pattern that matches ExpoModulesCore when EXPO_USE_PRECOMPILED_MODULES is "false"', () => {
    sync({
      onCoreHeaders: true,
      precompiled: true,
      buildFromSource: ['.*'],
      podfileProperties: { EXPO_USE_PRECOMPILED_MODULES: 'false' },
    });
    expect(fallbackWarnings(logs)).toEqual([
      renderBuildFromSourceFallbackWarning([coreFallback('.*')]),
    ]);
  });

  it.each([
    ['"0"', {}],
    ['"1" and the Podfile property is "false"', { EXPO_USE_PRECOMPILED_MODULES: 'false' }],
  ])(
    'is built from source when the EXPO_USE_PRECOMPILED_MODULES environment variable is %s',
    (_, podfileProperties) => {
      process.env.EXPO_USE_PRECOMPILED_MODULES = podfileProperties.EXPO_USE_PRECOMPILED_MODULES
        ? '1'
        : '0';
      builtDirect(sync({ onCoreHeaders: true, precompiled: true, podfileProperties }));
    }
  );

  it('links its artifact when the EXPO_USE_PRECOMPILED_MODULES environment variable is "1"', () => {
    process.env.EXPO_USE_PRECOMPILED_MODULES = '1';
    linkedPrecompiled(sync({ onCoreHeaders: true, precompiled: true }));
  });

  it.each([
    ['"true"', { EXPO_USE_PRECOMPILED_MODULES: 'true' }],
    ['the boolean false', { EXPO_USE_PRECOMPILED_MODULES: false }],
    ['unset', {}],
  ])('links its artifact when EXPO_USE_PRECOMPILED_MODULES is %s', (_, podfileProperties) => {
    linkedPrecompiled(sync({ onCoreHeaders: true, precompiled: true, podfileProperties }));
  });

  describe('CocoaPods-only settings', () => {
    const podfileOnlyWarnings = () =>
      printedWarnings(logs.warn).filter((text) => text.includes('CocoaPods-only'));
    const envNames = [
      'USE_FRAMEWORKS',
      'USE_CCACHE',
      'EXPO_USE_COMMUNITY_AUTOLINKING',
      'EXPO_USE_SOURCE',
    ];
    const savedEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));

    beforeEach(() => {
      for (const name of envNames) delete process.env[name];
    });

    afterEach(() => {
      for (const name of envNames) {
        if (savedEnv[name] === undefined) delete process.env[name];
        else process.env[name] = savedEnv[name];
      }
    });

    it('warns about each one the app sets', () => {
      process.env.USE_FRAMEWORKS = 'dynamic';
      sync({
        onCoreHeaders: true,
        precompiled: true,
        podfileProperties: { 'ios.useFrameworks': 'static' },
        podfile:
          "# @generated begin react-native-maps - expo prebuild\npod 'react-native-google-maps'\n",
      });
      expect(podfileOnlyWarnings()).toEqual([
        renderPodfileOnlySettingsWarning([
          'ios.useFrameworks = "static" (ios/Podfile.properties.json)',
          'USE_FRAMEWORKS = "dynamic" (environment variable)',
          'react-native-google-maps pod (ios/Podfile, added for react-native-maps)',
        ]),
      ]);
    });

    it('does not warn about EXPO_IMAGE_DISABLE_LIBDAV1D, which the plugin reads', () => {
      process.env.EXPO_IMAGE_DISABLE_LIBDAV1D = '1';
      sync({ onCoreHeaders: true, precompiled: true });
      expect(podfileOnlyWarnings()).toEqual([]);
    });

    it('warns about the autolinking flags the resolved modules carry', () => {
      sync({ onCoreHeaders: true, precompiled: true, flags: { inhibit_warnings: true } });
      expect(podfileOnlyWarnings()).toEqual([
        renderPodfileOnlySettingsWarning([
          'expo.autolinking flags = {"inhibit_warnings":true} (package.json)',
        ]),
      ]);
    });
  });

  // The plugin decides from the manifest alone; the flag an earlier preview read means nothing.
  it('ignores a "directManifest" flag left in its spm.config.json', () => {
    linkedPrecompiled(
      sync({ onCoreHeaders: false, precompiled: true, spmConfig: { directManifest: true } })
    );
  });

  it('is not built from its manifest as it stands because of a "directManifest" flag', () => {
    const { thrown, generatedManifest } = sync({
      onCoreHeaders: false,
      precompiled: false,
      spmConfig: { directManifest: true },
    });
    expect(thrown).toBeNull();
    expect(emitDirectPackage).not.toHaveBeenCalled();
    expect(fs.existsSync(generatedManifest)).toBe(true);
  });

  it('links a patched copy of a package its spm.config.json patches', () => {
    const url = makeGitRepo(makeTempDir('expo-spm-remote-'), 'libdav1d-Xcode', '1.2.0', {
      'Package.swift': 'exclude: ["dav1d/src/arm", "dav1d/tools"]\n',
    });
    const libdav1d = {
      url,
      productName: 'libdav1d',
      version: { exact: '1.2.0' },
      manifestPatches: [{ find: '"dav1d/src/arm", ', replace: '' }],
    };

    const { thrown, result, outDir } = sync({
      onCoreHeaders: true,
      precompiled: false,
      spmConfig: { products: [{ name: 'ExpoHaptics', spmPackages: [libdav1d] }] },
    });

    expect(thrown).toBeNull();
    const copy = path.join(outDir, 'expo', 'patched', 'libdav1d-Xcode');
    expect(result.packageDependencies).toContainEqual({ name: 'libdav1d-Xcode', path: copy });
    expect(result.productDependencies).toContainEqual({
      name: 'libdav1d',
      package: 'libdav1d-Xcode',
    });
    expect(fs.readFileSync(path.join(copy, 'Package.swift'), 'utf8')).toBe(
      'exclude: ["dav1d/tools"]\n'
    );
  });

  it('links the patched copies its spm.config.json selects by Podfile property', () => {
    const remotes = makeTempDir('expo-spm-remote-');
    const libavif = libavifWithCoreVariant(
      makeGitRepo(remotes, 'libavif-Xcode', '1.0.0', {
        'Package.swift': 'dependencies: ["libaom"]\n',
      })
    );
    const libdav1d = gatedLibdav1d(
      makeGitRepo(remotes, 'libdav1d-Xcode', '1.2.0', {
        'Package.swift': 'exclude: ["dav1d/src/arm", "dav1d/tools"]\n',
      })
    );

    const { thrown, result, outDir } = sync({
      onCoreHeaders: true,
      precompiled: false,
      spmConfig: { products: [{ name: 'ExpoHaptics', spmPackages: [libavif, libdav1d] }] },
      podfileProperties: libdav1dDisabled,
    });

    expect(thrown).toBeNull();
    const patched = path.join(outDir, 'expo', 'patched');
    const copy = path.join(patched, 'libavif-Xcode-core', 'libavif-Xcode');
    expect(result.packageDependencies).toContainEqual({ name: 'libavif-Xcode', path: copy });
    expect(result.packageDependencies.map((dependency) => dependency.name)).not.toContain(
      'libdav1d-Xcode'
    );
    expect(result.productDependencies).not.toContainEqual({
      name: 'libdav1d',
      package: 'libdav1d-Xcode',
    });
    expect(fs.readFileSync(path.join(copy, 'Package.swift'), 'utf8')).toBe('dependencies: []\n');
    expect(fs.readdirSync(patched)).toEqual(['libavif-Xcode-core']);
  });

  it('syncs when its spm.config.json is not valid JSON', () => {
    const { thrown } = sync({
      onCoreHeaders: true,
      precompiled: false,
      spmConfig: '{ "directManifest": true,',
    });
    expect(thrown).toBeNull();
    expect(emitDirectPackage).toHaveBeenCalledTimes(1);
  });
});

describe('expo-sqlite when expo.sqlite.useSQLCipher is "true"', () => {
  const logs = captureConsole({ each: true });

  afterEach(() => {
    emitDirectPackage.mockReset();
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  /**
   * Syncs expo-sqlite (pod ExpoSQLite) with SQLCipher on and `customBuildFlags`: from its
   * checked-in manifest, whose target depends on the `dependencies` products, or from an artifact
   * when `precompiled`. Without `expoModule`, React Native alone autolinks expo-sqlite. With
   * `unsupportedModule`, the sync also links expo-media-library, which it cannot support.
   */
  function sync({
    dependencies = [],
    precompiled = false,
    expoModule = true,
    unsupportedModule = false,
    customBuildFlags,
    tmp = makeTempDir('expo-spm-sqlcipher-'),
  }) {
    withPodfileProperties(tmp, {
      'expo.sqlite.useSQLCipher': 'true',
      ...(customBuildFlags != null ? { 'expo.sqlite.customBuildFlags': customBuildFlags } : {}),
    });
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const moduleRoot = path.join(tmp, 'expo-sqlite');
    const podspecDir = pureSwiftModule(moduleRoot, 'ExpoSQLite', spec());
    fs.writeFileSync(path.join(moduleRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'expo-sqlite',
        dependencies: dependencies.map((name) => ({
          fileSystem: [{ identity: name.toLowerCase() }],
        })),
        products: [
          { name: 'ExpoSQLite', type: { library: ['automatic'] }, targets: ['ExpoSQLite'] },
        ],
        targets: [
          {
            name: 'ExpoSQLite',
            type: 'regular',
            path: 'ios',
            dependencies: dependencies.map((name) => ({ product: [name, name, null, null] })),
          },
        ],
      })
    );
    const unsupported = unsupportedModule
      ? [
          [
            'expo-media-library',
            [
              [
                'ExpoMediaLibrary',
                pureSwiftModule(
                  path.join(tmp, 'expo-media-library'),
                  'ExpoMediaLibrary',
                  spec("  s.frameworks = 'Photos'")
                ),
              ],
            ],
          ],
        ]
      : [];
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ...(expoModule ? [['expo-sqlite', [['ExpoSQLite', podspecDir]]]] : []),
        ...unsupported,
      ])
    );
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || (precompiled && frameworkName === 'ExpoSQLite')
        ? { id: frameworkName, frameworkName }
        : null
    );
    emitDirectPackage.mockReturnValue({
      ok: {
        packageDep: { name: 'expo-sqlite', path: moduleRoot },
        productDeps: [{ name: 'ExpoSQLite', package: 'expo-sqlite' }],
        spmProductNames: [],
        partlyProvidedPackages: [],
      },
    });
    providerWrittenTo(path.join(tmp, 'out'));
    return thrownBy(() =>
      runPlugin(tmp, { autolinking: { dependencies: { 'expo-sqlite': { root: moduleRoot } } } })
    );
  }

  it('builds SQLCipher through ExpoSQLiteConfig, and warns once for each custom flag it drops', () => {
    const thrown = sync({
      dependencies: ['ExpoSQLiteConfig'],
      customBuildFlags: '-O2 -DSQLITE_MAX_LENGTH=1000',
    });

    expect(thrown).toBeNull();
    expect(emitDirectPackage).toHaveBeenCalledTimes(1);
    const [{ settingsPackages, settingsInputs }] = emitDirectPackage.mock.calls[0];
    expect(settingsPackages).toEqual(['ExpoSQLiteConfig']);
    const files = settingsPackageFiles({
      name: 'ExpoSQLiteConfig',
      constants: SETTINGS_PACKAGES.ExpoSQLiteConfig.constants(settingsInputs),
    });
    expect(
      files['Sources/ExpoSQLiteConfigC/include/ExpoSQLiteConfig/ExpoSQLiteConfig.h']
    ).toContain('#define EXPO_SQLITE_USE_SQLCIPHER 1\n');
    const flagWarnings = printedWarnings(logs.warn).filter((message) => message.includes('`-O2`'));
    expect(flagWarnings).toHaveLength(1);
  });

  it.each([
    ['links its precompiled artifact', { precompiled: true }, 'precompiled'],
    [
      'builds it from a manifest that does not depend on ExpoSQLiteConfig',
      { dependencies: [] },
      'does not depend on ExpoSQLiteConfig',
    ],
    [
      'does not build it as an Expo module',
      { expoModule: false },
      'not built from its own Package.swift',
    ],
  ])('fails the sync when it %s', (_, options, why) => {
    const thrown = sync(options);

    expect(thrown?.message).toContain('expo-sqlite cannot be built with SQLCipher');
    expect(thrown.message).toContain(why);
    expect(thrown.message).toContain(rerunSpmUpdate);
  });

  it('removes every expo-sqlite source package when it fails', () => {
    const tmp = makeTempDir('expo-spm-sqlcipher-');
    const packages = ['direct', 'expo-source'].map((route) =>
      path.join(tmp, 'out', 'expo', route, 'expo-sqlite')
    );
    for (const dir of packages) fs.mkdirSync(dir, { recursive: true });

    const thrown = sync({ dependencies: [], tmp });

    expect(thrown?.message).toContain('expo-sqlite cannot be built with SQLCipher');
    expect(packages.filter((dir) => fs.existsSync(dir))).toEqual([]);
  });

  it('removes every expo-sqlite source package when it fails and another module is unsupported', () => {
    const tmp = makeTempDir('expo-spm-sqlcipher-');
    const packages = ['direct', 'expo-source'].map((route) =>
      path.join(tmp, 'out', 'expo', route, 'expo-sqlite')
    );
    for (const dir of packages) fs.mkdirSync(dir, { recursive: true });

    const thrown = sync({ dependencies: [], unsupportedModule: true, tmp });

    expect(thrown?.message).toContain('expo-sqlite cannot be built with SQLCipher');
    expect(packages.filter((dir) => fs.existsSync(dir))).toEqual([]);
  });
});

describe('precompiled expo-sqlite when expo.sqlite.withSQLiteVecExtension is "true"', () => {
  const logs = captureConsole({ each: true });

  afterEach(restoreModuleMocks);

  // ExpoSQLiteVec has no podspec and no XCFramework of its own: only expo-sqlite's checked-in
  // manifest declares it, so a precompiled expo-sqlite leaves it out, as before the gate existed.
  it('warns that sqlite-vec is not linked, and does not fail the sync', () => {
    const tmp = makeTempDir('expo-spm-sqlite-vec-');
    withPodfileProperties(tmp, { 'expo.sqlite.withSQLiteVecExtension': 'true' });
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const moduleRoot = path.join(tmp, 'expo-sqlite');
    const podspecDir = pureSwiftModule(moduleRoot, 'ExpoSQLite', spec());
    prebuiltMetadata.mockReturnValue({
      ExpoSQLiteVec: metadataEntry(moduleRoot, 'ExpoSQLiteVec', {
        sourceOnly: true,
        manifestOnly: true,
        autolinkWhen: {
          podfileProperty: 'expo.sqlite.withSQLiteVecExtension',
          equals: 'true',
        },
      }),
    });
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-sqlite', [['ExpoSQLite', podspecDir]]]])
    );
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      ['ExpoModulesCore', 'ExpoSQLite'].includes(frameworkName)
        ? { id: frameworkName, frameworkName }
        : null
    );
    providerWrittenTo(path.join(tmp, 'out'));

    const thrown = thrownBy(() =>
      runPlugin(tmp, { autolinking: { dependencies: { 'expo-sqlite': { root: moduleRoot } } } })
    );

    expect(thrown).toBeNull();
    const vecWarnings = printedWarnings(logs.warn).filter((message) =>
      message.includes('expo.sqlite.withSQLiteVecExtension')
    );
    expect(vecWarnings).toHaveLength(1);
    expect(vecWarnings[0]).toContain(
      'expo-sqlite is linked as a precompiled artifact, which does not link sqlite-vec.'
    );
  });
});

/**
 * Syncs ExpoMixed (pod) with `sources` of 'mixed', 'pure-swift' or 'pure-swift with podspec
 * linkage' and no checked-in manifest, listed by each of `packageNames` (default
 * expo-mixed) at one module root; an artifact when `precompiled`; and `buildFromSource`.
 */
function syncWithoutManifest(
  tmp,
  { sources, precompiled, buildFromSource, packageNames = ['expo-mixed'], podfileProperties = null }
) {
  withPodfileProperties(tmp, podfileProperties);
  const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
  const moduleRoot = path.join(tmp, 'expo-mixed');
  const podspecs = {
    mixed: () => mixedModule(moduleRoot, 'ExpoMixed'),
    'pure-swift': () => pureSwiftModule(moduleRoot, 'ExpoMixed', spec()),
    'pure-swift with podspec linkage': () =>
      pureSwiftModule(moduleRoot, 'ExpoMixed', spec("  s.frameworks = 'Photos'")),
  };
  const podspecDir = podspecs[sources]();
  resolveExpoModules.mockReturnValue({
    ...modulesOf([
      coreAt(core),
      ...packageNames.map((packageName) => [packageName, [['ExpoMixed', podspecDir]]]),
    ]),
    buildFromSource,
  });
  prebuiltMetadata.mockReturnValue({ ExpoMixed: metadataEntry(moduleRoot, 'ExpoMixed') });
  const hasArtifact = (frameworkName) =>
    frameworkName === 'ExpoModulesCore' || (precompiled && frameworkName === 'ExpoMixed');
  hasPrecompiledArtifact.mockImplementation(({ frameworkName }) => hasArtifact(frameworkName));
  resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
    hasArtifact(frameworkName) ? { id: frameworkName, frameworkName } : null
  );
  resolveFlavoredFramework.mockClear();
  providerWrittenTo(path.join(tmp, 'out'));
  let result = null;
  const thrown = thrownBy(() => {
    result = runPlugin(tmp);
  });
  return {
    thrown,
    moduleRoot,
    frameworks: result?.flavoredFrameworks.map((f) => f.frameworkName).sort(),
  };
}

describe('a module without a checked-in manifest that buildFromSource names', () => {
  const logs = captureConsole({ each: true });

  afterEach(restoreModuleMocks);

  const sync = (options) => syncWithoutManifest(makeTempDir('expo-spm-forced-source-'), options);

  it('is built from a generated pure-Swift package, though it has an artifact', () => {
    const { thrown, frameworks } = sync({
      sources: 'pure-swift',
      precompiled: true,
      buildFromSource: ['ExpoMixed'],
    });
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoModulesCore']);
    expect(printed(logs.log)).toContain('source pure-Swift (1): ExpoMixed');
  });

  it('fails the sync naming buildFromSource, not the missing prebuild', () => {
    const { thrown, moduleRoot } = sync({
      sources: 'mixed',
      precompiled: true,
      buildFromSource: ['expo-mixed'],
    });
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'build-from-source-unsupported',
        podName: 'ExpoMixed',
        packageName: 'expo-mixed',
        moduleRoot,
        buildFromSourceEntry: 'expo-mixed',
        cause: { reason: 'mixed-no-manifest', productName: 'ExpoMixed' },
      },
    ]);
    expect(printed(logs.error)).toContain(
      'error: Expo module "expo-mixed" (pod ExpoMixed) is listed in buildFromSource, but Swift Package Manager cannot build it from source.'
    );
    expect(hasPrecompiledArtifact).toHaveBeenCalledWith(
      expect.objectContaining({ packageName: 'expo-mixed', frameworkName: 'ExpoMixed' })
    );
    expect(resolveFlavoredFramework).not.toHaveBeenCalledWith(
      expect.objectContaining({ frameworkName: 'ExpoMixed' })
    );
  });

  it('names the podspec linkage of a pure-Swift module as the cause', () => {
    const { thrown } = sync({
      sources: 'pure-swift with podspec linkage',
      precompiled: true,
      buildFromSource: ['ExpoMixed'],
    });
    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({
        reason: 'build-from-source-unsupported',
        cause: expect.objectContaining({ reason: 'needs-manifest-for-linkage' }),
      }),
    ]);
  });

  // Taking the entry out would not help: there is no XCFramework to fall back to.
  it('reports what it would report without buildFromSource when there is no artifact', () => {
    const { thrown } = sync({
      sources: 'mixed',
      precompiled: false,
      buildFromSource: ['ExpoMixed'],
    });
    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({ reason: 'prebuild-available', podName: 'ExpoMixed' }),
    ]);
  });
});

describe('a module without a checked-in manifest that a buildFromSource pattern matches', () => {
  const logs = captureConsole({ each: true });

  afterEach(restoreModuleMocks);

  const sync = (options) => syncWithoutManifest(makeTempDir('expo-spm-pattern-source-'), options);
  const mixedFallback = (entry) => ({ podName: 'ExpoMixed', packageName: 'expo-mixed', entry });

  it('is linked precompiled, as ExpoModulesCore is, when it cannot be built from source', () => {
    const { thrown, frameworks } = sync({
      sources: 'mixed',
      precompiled: true,
      buildFromSource: ['.*'],
    });
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoMixed', 'ExpoModulesCore']);
    expect(printed(logs.log)).toContain(
      'paired runtime frameworks (2): ExpoModulesCore, ExpoMixed'
    );
    expect(resolveSpmDependencyFrameworks).toHaveBeenLastCalledWith(
      expect.arrayContaining([expect.objectContaining({ podName: 'ExpoMixed' })])
    );
    expect(prepareCompileInterfaces).toHaveBeenLastCalledWith(
      expect.arrayContaining([expect.objectContaining({ frameworkName: 'ExpoMixed' })]),
      expect.any(String)
    );
    expect(fallbackWarnings(logs)).toEqual([
      renderBuildFromSourceFallbackWarning([coreFallback('.*'), mixedFallback('.*')]),
    ]);
  });

  it('is linked precompiled, and the warning names EXPO_USE_PRECOMPILED_MODULES, when that Podfile property is "false"', () => {
    const { thrown, frameworks } = sync({
      sources: 'mixed',
      precompiled: true,
      podfileProperties: { EXPO_USE_PRECOMPILED_MODULES: 'false' },
    });
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoMixed', 'ExpoModulesCore']);
    expect(fallbackWarnings(logs)).toEqual([
      renderBuildFromSourceFallbackWarning([
        {
          podName: 'ExpoMixed',
          packageName: 'expo-mixed',
          exact: false,
          fromSetting: 'podfile-property',
        },
      ]),
    ]);
    expect(fallbackWarnings(logs)[0]).toContain('EXPO_USE_PRECOMPILED_MODULES is "false"');
  });

  it('names the EXPO_USE_PRECOMPILED_MODULES environment variable in the warning when it was the trigger', () => {
    process.env.EXPO_USE_PRECOMPILED_MODULES = '0';
    const { thrown, frameworks } = sync({ sources: 'mixed', precompiled: true });
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoMixed', 'ExpoModulesCore']);
    const [warning] = fallbackWarnings(logs);
    expect(warning).toContain('the EXPO_USE_PRECOMPILED_MODULES environment variable is not "1"');
    expect(warning).not.toContain('Podfile.properties.json');
  });

  it('is linked precompiled whatever blocks its source build', () => {
    const { thrown, frameworks } = sync({
      sources: 'pure-swift with podspec linkage',
      precompiled: true,
      buildFromSource: ['ExpoMix.*'],
    });
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoMixed', 'ExpoModulesCore']);
    expect(fallbackWarnings(logs)).toEqual([
      renderBuildFromSourceFallbackWarning([mixedFallback('ExpoMix.*')]),
    ]);
  });

  it('is built from source when it can be, and is not named as linked precompiled', () => {
    const { thrown, frameworks } = sync({
      sources: 'pure-swift',
      precompiled: true,
      buildFromSource: ['.*'],
    });
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoModulesCore']);
    expect(printed(logs.log)).toContain('source pure-Swift (1): ExpoMixed');
    expect(fallbackWarnings(logs)).toEqual([
      renderBuildFromSourceFallbackWarning([coreFallback('.*')]),
    ]);
  });

  it('fails the sync for an entry naming it exactly, though a pattern matches it too', () => {
    const { thrown } = sync({
      sources: 'mixed',
      precompiled: true,
      buildFromSource: ['.*', 'ExpoMixed'],
    });
    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({
        reason: 'build-from-source-unsupported',
        podName: 'ExpoMixed',
        buildFromSourceEntry: 'ExpoMixed',
      }),
    ]);
  });

  // There is no XCFramework to fall back to.
  it('reports what it would report without buildFromSource when there is no artifact', () => {
    const { thrown } = sync({
      sources: 'mixed',
      precompiled: false,
      buildFromSource: ['expo-mix.*'],
    });
    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({ reason: 'prebuild-available', podName: 'ExpoMixed' }),
    ]);
  });

  it('warns about nothing when no module was linked precompiled in its place', () => {
    const { thrown } = sync({
      sources: 'pure-swift',
      precompiled: true,
      buildFromSource: ['ExpoMix.*'],
    });
    expect(thrown).toBeNull();
    expect(fallbackWarnings(logs)).toEqual([]);
  });
});

/**
 * Syncs `modules` (`[packageName, [podName, …], kind]`, kind 'mixed' or 'pure-swift'; the pods
 * share one module root) beside ExpoModulesCore with `buildFromSource: ['.*']`, and an artifact
 * for each pod `artifacts` names. The resolver links none of the pods `incomplete` names, though
 * an artifact is found for them.
 */
function syncWithPattern(
  tmp,
  modules,
  artifacts,
  incomplete = [],
  { buildFromSource = ['.*'], podfileProperties = null } = {}
) {
  withPodfileProperties(tmp, podfileProperties);
  const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
  const listed = modules.map(([packageName, podNames, kind]) => {
    const root = path.join(tmp, packageName);
    const podspecDir =
      kind === 'mixed'
        ? mixedModule(root, podNames[0])
        : pureSwiftModule(root, podNames[0], spec());
    return [packageName, podNames.map((podName) => [podName, podspecDir])];
  });
  resolveExpoModules.mockReturnValue({
    ...modulesOf([coreAt(core), ...listed]),
    buildFromSource,
  });
  const hasArtifact = (frameworkName) =>
    frameworkName === 'ExpoModulesCore' || artifacts.includes(frameworkName);
  hasPrecompiledArtifact.mockImplementation(({ frameworkName }) => hasArtifact(frameworkName));
  resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
    hasArtifact(frameworkName) && !incomplete.includes(frameworkName)
      ? { id: frameworkName, frameworkName }
      : null
  );
  providerWrittenTo(path.join(tmp, 'out'));
  let result = null;
  const thrown = thrownBy(() => {
    result = runPlugin(tmp);
  });
  return {
    thrown,
    result,
    frameworks: result?.flavoredFrameworks.map((f) => f.frameworkName).sort(),
  };
}

describe('a pure-Swift module that depends on another Expo product', () => {
  const logs = captureConsole({ each: true });

  afterEach(() => {
    emitDirectPackage.mockReset();
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  /**
   * Syncs expo-widgets (pod ExpoWidgets), a pure-Swift module whose prebuilt metadata names
   * the ExpoUI product of @expo/ui as an Expo dependency, with @expo/ui (pod ExpoUI) linked by
   * `route`: 'direct', 'mirrored', 'pure-swift', 'refused' (pure Swift with podspec linkage) or
   * 'absent' (not in the app). `dependentFirst` lists expo-widgets before @expo/ui.
   */
  function sync({ route, dependentFirst = false }) {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const outDir = path.join(tmp, 'out', 'expo');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const widgetsRoot = path.join(tmp, 'expo-widgets');
    const widgets = [
      'expo-widgets',
      [['ExpoWidgets', pureSwiftModule(widgetsRoot, 'ExpoWidgets', spec())]],
    ];
    const uiRoot = path.join(tmp, 'expo-ui');
    const uiPodspec = route === 'refused' ? spec("  s.frameworks = 'Photos'") : spec();
    const ui = ['@expo/ui', [['ExpoUI', pureSwiftModule(uiRoot, 'ExpoUI', uiPodspec)]]];
    if (route === 'direct' || route === 'mirrored') {
      fs.writeFileSync(path.join(uiRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
      runDumpPackage.mockReturnValue(
        dumpedManifest('expo-ui', 'ExpoUI', { onCoreHeaders: route === 'direct' })
      );
    }
    emitDirectPackage.mockImplementation(
      ({ packageName, outDir, manifest: { name, products } }) => ({
        ok: {
          packageDep: { name, path: path.join(outDir, 'direct', packageName) },
          productDeps: products.map((product) => ({ name: product.name, package: name })),
          spmProductNames: [],
          partlyProvidedPackages: [],
        },
      })
    );
    const listed = route === 'absent' ? [widgets] : dependentFirst ? [widgets, ui] : [ui, widgets];
    resolveExpoModules.mockReturnValue(modulesOf([coreAt(core), ...listed]));
    prebuiltMetadata.mockReturnValue({
      ExpoWidgets: metadataEntry(widgetsRoot, 'ExpoWidgets', {
        expoDependencies: [{ npmPackage: '@expo/ui', productName: 'ExpoUI' }],
      }),
    });
    providerWrittenTo(path.join(tmp, 'out'));
    const thrown = thrownBy(() => runPlugin(tmp));
    const manifestPath = path.join(outDir, 'expo-source', 'ExpoWidgets', 'Package.swift');
    return {
      thrown,
      outDir,
      manifest: fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : null,
    };
  }

  describe.each([false, true])('listed first: %s', (dependentFirst) => {
    it.each([
      ['direct', 'expo-ui', path.join('direct', '@expo', 'ui')],
      ['mirrored', 'expo-ui', path.join('expo-source', 'expo-ui')],
      ['pure-swift', 'ExpoUI', path.join('expo-source', 'ExpoUI')],
    ])(
      'declares the package of a dependency built from source by the %s route',
      (route, packageName, packagePath) => {
        const { thrown, outDir, manifest } = sync({ route, dependentFirst });

        expect(thrown).toBeNull();
        expect(manifest).toContain(
          `.package(name: "${packageName}", path: "${path.join(outDir, packagePath)}"),`
        );
        expect(manifest).toContain(`.product(name: "ExpoUI", package: "${packageName}"),`);
      }
    );

    it('fails the sync for it, and emits no package for it, when the dependency is refused', () => {
      const { thrown, manifest } = sync({ route: 'refused', dependentFirst });

      expect(thrown).toBeInstanceOf(UnsupportedModulesError);
      expect(thrown.unsupported).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ podName: 'ExpoUI', reason: 'needs-manifest-for-linkage' }),
          expect.objectContaining({
            podName: 'ExpoWidgets',
            reason: 'unavailable-expo-dependency',
            dependencies: [{ npmPackage: '@expo/ui', productName: 'ExpoUI', inApp: true }],
          }),
        ])
      );
      expect(manifest).toBeNull();
    });
  });

  it('fails the sync for it, naming the missing package and how to add it, when the dependency is not in the app', () => {
    const { thrown, manifest } = sync({ route: 'absent' });

    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        podName: 'ExpoWidgets',
        reason: 'unavailable-expo-dependency',
        dependencies: [{ npmPackage: '@expo/ui', productName: 'ExpoUI', inApp: false }],
      }),
    ]);
    expect(manifest).toBeNull();
    const report = printed(logs.error);
    expect(report).toContain(
      'error: Expo module "expo-widgets" (pod ExpoWidgets) depends on Expo products it cannot link, so it was skipped.'
    );
    expect(report).toContain('"ExpoUI" (@expo/ui) is not in the app.');
    expect(report).toContain('npx expo install @expo/ui');
  });

  it('points at the error of a dependency that is in the app', () => {
    sync({ route: 'refused' });

    expect(printed(logs.error)).toContain(
      '"ExpoUI" (@expo/ui) is in the app, but its own error in this report says why it is not linked.'
    );
  });
});

describe('the Expo products a pure-Swift module depends on, resolved against what the sync links', () => {
  const logs = captureConsole({ each: true });

  afterEach(() => {
    emitDirectPackage.mockReset();
    emitCompanionPackage.mockReset();
    runDumpPackage.mockReset();
    resolveAppTarget.mockReturnValue({
      targetName: null,
      entitlementPath: null,
      podfilePropertiesPath: null,
    });
    restoreModuleMocks();
  });

  const dependsOn = (npmPackage, productName) => ({ npmPackage, productName });
  const manifestAt = (manifestPath) =>
    fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : null;

  /**
   * Syncs pure-Swift `modules`, `[packageName, podName, expoDependencies, productName]` each, the
   * last two optional, with the products `precompiled` names linked precompiled. `podspecs` gives
   * a pod its podspec, and `metadata` adds fields to a pod's prebuilt-metadata entry, or adds an
   * entry for a pod no module lists, by pod name.
   */
  function syncPureSwift(
    tmp,
    modules,
    { precompiled = [], podspecs = {}, metadata: extra = {} } = {}
  ) {
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const metadata = { ...extra };
    const listed = modules.map(
      ([packageName, podName, expoDependencies = [], productName = podName]) => {
        const root = path.join(tmp, packageName);
        metadata[podName] = metadataEntry(root, productName, {
          expoDependencies,
          ...extra[podName],
        });
        const podspec = podspecs[podName] ?? spec();
        return [packageName, [[podName, pureSwiftModule(root, podName, podspec)]]];
      }
    );
    resolveExpoModules.mockReturnValue(modulesOf([coreAt(core), ...listed]));
    prebuiltMetadata.mockReturnValue(metadata);
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || precompiled.includes(frameworkName)
        ? { id: frameworkName, frameworkName }
        : null
    );
    providerWrittenTo(path.join(tmp, 'out'));
    return {
      thrown: thrownBy(() => runPlugin(tmp)),
      manifestOf: (podName) =>
        manifestAt(path.join(tmp, 'out', 'expo', 'expo-source', podName, 'Package.swift')),
    };
  }

  /**
   * Syncs expo-widgets (pod ExpoWidgets), a pure-Swift module depending on `dependencies`, beside
   * a checked-in manifest "ExpoShared" exporting ExpoA and ExpoB, which each of `listings`
   * (`[packageName, [podName, …]]`) lists. With `direct`, its targets compile against the
   * ExpoModulesCore headers, so it is built as it stands. `metadata` adds prebuilt-metadata
   * entries for the manifest's module root; `precompiled` names the products linked precompiled.
   */
  function syncManifestDependent(
    tmp,
    { listings, dependencies, direct = false, metadata = () => ({}), precompiled = [], dumpFails }
  ) {
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const shared = path.join(tmp, 'shared');
    const podspecDir = pureSwiftModule(shared, 'ExpoA', spec());
    fs.writeFileSync(path.join(podspecDir, 'ExpoB.podspec'), spec());
    fs.mkdirSync(path.join(podspecDir, 'b'), { recursive: true });
    fs.writeFileSync(path.join(podspecDir, 'b', 'B.swift'), '// swift\n');
    fs.writeFileSync(path.join(shared, 'Package.swift'), '// swift-tools-version: 6.0\n');
    const coreHeaders = direct
      ? [{ product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null] }]
      : [];
    const dump = JSON.stringify({
      name: 'ExpoShared',
      dependencies: direct ? [{ fileSystem: [{ identity: 'expomodulescoreheaders' }] }] : [],
      products: ['ExpoA', 'ExpoB'].map((name) => ({
        name,
        type: { library: ['automatic'] },
        targets: [name],
      })),
      targets: [
        { name: 'ExpoA', type: 'regular', path: 'ios', dependencies: coreHeaders },
        { name: 'ExpoB', type: 'regular', path: 'ios/b', dependencies: coreHeaders },
      ],
    });
    runDumpPackage.mockImplementation(() => {
      if (dumpFails) throw new Error('error: manifest parse failed');
      return dump;
    });
    emitDirectPackage.mockImplementation(
      ({ packageName, outDir, manifest: { name, products } }) => ({
        ok: {
          packageDep: { name, path: path.join(outDir, 'direct', packageName) },
          productDeps: products.map((product) => ({ name: product.name, package: name })),
          spmProductNames: [],
          partlyProvidedPackages: [],
        },
      })
    );
    const widgetsRoot = path.join(tmp, 'expo-widgets');
    const widgets = pureSwiftModule(widgetsRoot, 'ExpoWidgets', spec());
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ...listings.map(([packageName, pods]) => [
          packageName,
          pods.map((podName) => [podName, podspecDir]),
        ]),
        ['expo-widgets', [['ExpoWidgets', widgets]]],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      ...metadata(shared),
      ExpoWidgets: metadataEntry(widgetsRoot, 'ExpoWidgets', { expoDependencies: dependencies }),
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || precompiled.includes(frameworkName)
        ? { id: frameworkName, frameworkName }
        : null
    );
    providerWrittenTo(path.join(tmp, 'out'));
    const outDir = path.join(tmp, 'out', 'expo');
    return {
      thrown: thrownBy(() => runPlugin(tmp)),
      outDir,
      manifest: manifestAt(path.join(outDir, 'expo-source', 'ExpoWidgets', 'Package.swift')),
    };
  }

  it('names a package built from source after its product, so a module depending on that product links it', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const { thrown, manifestOf } = syncPureSwift(tmp, [
      ['expo-provider', 'ProviderPod', [], 'PublicKit'],
      ['expo-widgets', 'ExpoWidgets', [dependsOn('expo-provider', 'PublicKit')]],
    ]);

    expect(thrown).toBeNull();
    const sourceDir = path.join(tmp, 'out', 'expo', 'expo-source');
    const manifest = manifestOf('ExpoWidgets');
    expect(manifest).toContain(
      `.package(name: "PublicKit", path: "${path.join(sourceDir, 'PublicKit')}"),`
    );
    expect(manifest).toContain('.product(name: "PublicKit", package: "PublicKit"),');
  });

  it.each([
    ['built from source', []],
    ['precompiled', ['PublicKit']],
  ])('registers the module of a pod %s under the Swift module of its product', (_, precompiled) => {
    const { thrown } = syncPureSwift(
      makeTempDir('expo-spm-expo-dependency-'),
      [['expo-provider', 'ProviderPod', [], 'PublicKit']],
      { precompiled }
    );

    expect(thrown).toBeNull();
    expect(generateModulesProvider.mock.calls[0][0].swiftModuleNamesByPod).toEqual(
      new Map([['ProviderPod', 'PublicKit']])
    );
  });

  it('registers the module of a pod under its product name as it is, for autolinking to turn into a Swift module name', () => {
    const { thrown } = syncPureSwift(makeTempDir('expo-spm-expo-dependency-'), [
      ['expo-provider', 'ProviderPod', [], 'Public-Kit'],
    ]);

    expect(thrown).toBeNull();
    expect(generateModulesProvider.mock.calls[0][0].swiftModuleNamesByPod).toEqual(
      new Map([['ProviderPod', 'Public-Kit']])
    );
  });

  it('removes the package an earlier sync named after the pod, once it is named after its product', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const podNamedDir = path.join(tmp, 'out', 'expo', 'expo-source', 'ProviderPod');
    fs.mkdirSync(podNamedDir, { recursive: true });
    fs.writeFileSync(path.join(podNamedDir, 'Package.swift'), '// swift-tools-version: 6.0\n');

    const { thrown, manifestOf } = syncPureSwift(tmp, [
      ['expo-provider', 'ProviderPod', [], 'PublicKit'],
    ]);

    expect(thrown).toBeNull();
    expect(manifestOf('PublicKit')).not.toBeNull();
    expect(fs.existsSync(podNamedDir)).toBe(false);
  });

  it('removes the package an earlier sync named after the pod, once the module is linked precompiled and is no longer pure Swift', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const podNamedDir = path.join(tmp, 'out', 'expo', 'expo-source', 'ProviderPod');
    fs.mkdirSync(podNamedDir, { recursive: true });
    fs.writeFileSync(path.join(podNamedDir, 'Package.swift'), '// swift-tools-version: 6.0\n');
    const sourceDir = path.join(tmp, 'expo-provider', 'ios');
    fs.mkdirSync(sourceDir, { recursive: true });
    fs.writeFileSync(path.join(sourceDir, 'Provider.mm'), '// objc++\n');

    const { thrown } = syncPureSwift(tmp, [['expo-provider', 'ProviderPod', [], 'PublicKit']], {
      precompiled: ['PublicKit'],
    });

    expect(thrown).toBeNull();
    expect(fs.existsSync(podNamedDir)).toBe(false);
  });

  // On a case-insensitive file system, `expo-source/kit` is the package just emitted as `Kit`.
  it('keeps the package named after its product when the pod name differs from it only in case', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const rmSync = jest.spyOn(fs, 'rmSync');

    const { thrown, manifestOf } = syncPureSwift(tmp, [['expo-kit', 'kit', [], 'Kit']]);
    const removed = rmSync.mock.calls.map(([target]) => target);
    rmSync.mockRestore();

    expect(thrown).toBeNull();
    expect(manifestOf('Kit')).not.toBeNull();
    expect(removed).not.toContain(path.join(tmp, 'out', 'expo', 'expo-source', 'kit'));
  });

  // `ſ` lowercases to itself, yet a case-insensitive file system folds `ſcripts` to `Scripts`.
  it('keeps the package named after its product when the pod name is a case alias of it', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const rmSync = jest.spyOn(fs, 'rmSync');

    const { thrown, manifestOf } = syncPureSwift(tmp, [['expo-scripts', 'ſcripts', [], 'Scripts']]);
    const removed = rmSync.mock.calls.map(([target]) => target);
    rmSync.mockRestore();

    expect(thrown).toBeNull();
    expect(manifestOf('Scripts')).not.toBeNull();
    expect(removed).not.toContain(path.join(tmp, 'out', 'expo', 'expo-source', 'ſcripts'));
  });

  it('registers the module of a pod named like its product under the Swift module of the pod', () => {
    const { thrown } = syncPureSwift(makeTempDir('expo-spm-expo-dependency-'), [
      ['expo-provider', 'ProviderPod'],
    ]);

    expect(thrown).toBeNull();
    expect(generateModulesProvider.mock.calls[0][0].swiftModuleNamesByPod).toEqual(new Map());
  });

  it('says the product name is wrong, not that the package is missing, when a precompiled package does not export the product', () => {
    const { thrown } = syncPureSwift(
      makeTempDir('expo-spm-expo-dependency-'),
      [
        ['@expo/ui', 'ExpoUI'],
        ['expo-widgets', 'ExpoWidgets', [dependsOn('@expo/ui', 'ExpoUi')]],
      ],
      { precompiled: ['ExpoUI'] }
    );

    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    const report = printed(logs.error);
    expect(report).toContain(
      '"ExpoUi" (@expo/ui) is not a product of that package, which exports "ExpoUI".'
    );
    expect(report).not.toContain('not in the app');
  });

  it('declares a checked-in manifest for a product of it that no autolinked pod is named after', () => {
    const { thrown, outDir, manifest } = syncManifestDependent(
      makeTempDir('expo-spm-expo-dependency-'),
      {
        listings: [['expo-shared', ['ExpoA']]],
        dependencies: [dependsOn('expo-shared', 'ExpoB')],
      }
    );

    expect(thrown).toBeNull();
    expect(manifest).toContain(
      `.package(name: "ExpoShared", path: "${path.join(outDir, 'expo-source', 'ExpoShared')}"),`
    );
    expect(manifest).toContain('.product(name: "ExpoB", package: "ExpoShared"),');
  });

  it('declares a direct checked-in manifest where it is built, when named by its second package name', () => {
    const { thrown, outDir, manifest } = syncManifestDependent(
      makeTempDir('expo-spm-expo-dependency-'),
      {
        listings: [
          ['alias-one', ['ExpoA']],
          ['alias-two', ['ExpoA']],
        ],
        dependencies: [dependsOn('alias-two', 'ExpoA')],
        direct: true,
      }
    );

    expect(thrown).toBeNull();
    expect(manifest).toContain(
      `.package(name: "ExpoShared", path: "${path.join(outDir, 'direct', 'alias-one')}"),`
    );
  });

  it('fails the sync for it, and declares nothing, when the product it depends on is gated off', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    withPodfileProperties(tmp, { 'expo.b-enabled': 'false' });
    const { thrown, manifest } = syncManifestDependent(tmp, {
      listings: [['expo-shared', ['ExpoA', 'ExpoB']]],
      dependencies: [dependsOn('expo-shared', 'ExpoB')],
      metadata: (shared) => ({
        ExpoB: metadataEntry(shared, 'ExpoB', {
          autolinkWhen: { podfileProperty: 'expo.b-enabled', disabledValue: 'false' },
        }),
      }),
    });

    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        podName: 'ExpoWidgets',
        reason: 'unavailable-expo-dependency',
        dependencies: [
          { ...dependsOn('expo-shared', 'ExpoB'), inApp: true, gatedOffBy: 'expo.b-enabled' },
        ],
      }),
    ]);
    expect(manifest).toBeNull();
    expect(printed(logs.error)).toContain(
      '"ExpoB" (expo-shared) is in the app, but its autolinkWhen condition (expo.b-enabled) is not met'
    );
  });

  it('fails the sync for it when the product it depends on is gated off under a symlink to its package', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    withPodfileProperties(tmp, { 'expo.b-enabled': 'false' });
    const { thrown, manifest } = syncManifestDependent(tmp, {
      listings: [['expo-shared', ['ExpoA']]],
      dependencies: [dependsOn('expo-shared', 'ExpoB')],
      metadata: (shared) => {
        const link = path.join(tmp, 'shared-link');
        fs.symlinkSync(shared, link);
        return {
          ExpoB: metadataEntry(link, 'ExpoB', {
            autolinkWhen: { podfileProperty: 'expo.b-enabled', disabledValue: 'false' },
          }),
        };
      },
    });

    expect(thrown?.unsupported).toContainEqual(
      expect.objectContaining({
        podName: 'ExpoWidgets',
        reason: 'unavailable-expo-dependency',
        dependencies: [
          { ...dependsOn('expo-shared', 'ExpoB'), inApp: true, gatedOffBy: 'expo.b-enabled' },
        ],
      })
    );
    expect(manifest).toBeNull();
  });

  it("reports a provider's own refusal, not a failure to read its manifest, when the provider is not built from source", () => {
    const { thrown } = syncManifestDependent(makeTempDir('expo-spm-expo-dependency-'), {
      listings: [['expo-shared', ['ExpoA', 'ExpoB']]],
      dependencies: [dependsOn('expo-shared', 'ExpoB')],
      precompiled: ['ExpoA'],
      dumpFails: true,
    });

    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({ podName: 'ExpoB', reason: 'partially-precompiled' }),
      expect.objectContaining({ podName: 'ExpoWidgets', reason: 'unavailable-expo-dependency' }),
    ]);
  });

  it('fails the sync for modules whose Expo dependencies form a cycle, and for a module depending on one', () => {
    const { thrown, manifestOf } = syncPureSwift(makeTempDir('expo-spm-expo-dependency-'), [
      ['expo-a', 'ExpoA', [dependsOn('expo-b', 'ExpoB')]],
      ['expo-b', 'ExpoB', [dependsOn('expo-a', 'ExpoA')]],
      ['expo-c', 'ExpoC', [dependsOn('expo-a', 'ExpoA')]],
    ]);

    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        podName: 'ExpoA',
        reason: 'expo-dependency-cycle',
        dependencies: [dependsOn('expo-b', 'ExpoB')],
      }),
      expect.objectContaining({
        podName: 'ExpoB',
        reason: 'expo-dependency-cycle',
        dependencies: [dependsOn('expo-a', 'ExpoA')],
      }),
      expect.objectContaining({
        podName: 'ExpoC',
        reason: 'unavailable-expo-dependency',
        dependencies: [{ ...dependsOn('expo-a', 'ExpoA'), inApp: true }],
      }),
    ]);
    for (const podName of ['ExpoA', 'ExpoB', 'ExpoC']) {
      expect(manifestOf(podName)).toBeNull();
    }
    expect(printed(logs.error)).toContain(
      'error: Expo module "expo-a" (pod ExpoA) depends on Expo products that depend on it in turn, so it was skipped.'
    );
  });

  it('removes the package an earlier sync generated for it once a dependency leaves the app', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const widgets = ['expo-widgets', 'ExpoWidgets', [dependsOn('@expo/ui', 'ExpoUI')]];
    expect(
      syncPureSwift(tmp, [['@expo/ui', 'ExpoUI'], widgets]).manifestOf('ExpoWidgets')
    ).not.toBeNull();

    const { thrown, manifestOf } = syncPureSwift(tmp, [widgets]);

    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(manifestOf('ExpoWidgets')).toBeNull();
  });

  it('removes the package an earlier sync generated for it when its podspec linkage refuses it', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const widgets = ['expo-widgets', 'ExpoWidgets', [dependsOn('@expo/ui', 'ExpoUI')]];
    expect(
      syncPureSwift(tmp, [['@expo/ui', 'ExpoUI'], widgets]).manifestOf('ExpoWidgets')
    ).not.toBeNull();

    const { thrown, manifestOf } = syncPureSwift(tmp, [widgets], {
      podspecs: { ExpoWidgets: spec("  s.frameworks = 'Photos'") },
      metadata: { ExpoWidgets: { sourceOnly: true } },
    });

    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({ podName: 'ExpoWidgets', reason: 'needs-manifest-for-linkage' }),
    ]);
    expect(manifestOf('ExpoWidgets')).toBeNull();
  });

  it('removes the package an earlier sync generated for it when it no longer depends on Expo products and its podspec linkage refuses it', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const ui = ['@expo/ui', 'ExpoUI'];
    expect(
      syncPureSwift(tmp, [
        ui,
        ['expo-widgets', 'ExpoWidgets', [dependsOn('@expo/ui', 'ExpoUI')]],
      ]).manifestOf('ExpoWidgets')
    ).not.toBeNull();

    const { thrown, manifestOf } = syncPureSwift(tmp, [ui, ['expo-widgets', 'ExpoWidgets']], {
      podspecs: { ExpoWidgets: spec("  s.frameworks = 'Photos'") },
      metadata: { ExpoWidgets: { sourceOnly: true } },
    });

    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({ podName: 'ExpoWidgets', reason: 'needs-manifest-for-linkage' }),
    ]);
    expect(manifestOf('ExpoWidgets')).toBeNull();
    expect(manifestOf('ExpoUI')).not.toBeNull();
  });

  it('removes the package an earlier sync generated, named after its product, when its podspec linkage refuses it', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const provider = ['expo-provider', 'ProviderPod', [], 'PublicKit'];
    expect(syncPureSwift(tmp, [provider]).manifestOf('PublicKit')).not.toBeNull();

    const { thrown, manifestOf } = syncPureSwift(tmp, [provider], {
      podspecs: { ProviderPod: spec("  s.frameworks = 'Photos'") },
      metadata: { ProviderPod: { sourceOnly: true } },
    });

    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({ podName: 'ProviderPod', reason: 'needs-manifest-for-linkage' }),
    ]);
    expect(manifestOf('PublicKit')).toBeNull();
  });

  it('raises its iOS floor to that of a provider built from source', () => {
    const { thrown, manifestOf } = syncPureSwift(
      makeTempDir('expo-spm-expo-dependency-'),
      [
        ['expo-provider', 'ExpoProvider'],
        ['expo-widgets', 'ExpoWidgets', [dependsOn('expo-provider', 'ExpoProvider')]],
      ],
      {
        metadata: {
          ExpoProvider: { iosDeploymentTarget: '17.0' },
          ExpoWidgets: { iosDeploymentTarget: '16.4' },
        },
      }
    );

    expect(thrown).toBeNull();
    expect(manifestOf('ExpoWidgets')).toContain('platforms: [.iOS("17.0")],');
  });

  it('raises its iOS floor to that of a precompiled provider, which it declares no package for', () => {
    const { thrown, manifestOf } = syncPureSwift(
      makeTempDir('expo-spm-expo-dependency-'),
      [
        ['expo-provider', 'ExpoProvider'],
        ['expo-widgets', 'ExpoWidgets', [dependsOn('expo-provider', 'ExpoProvider')]],
      ],
      {
        precompiled: ['ExpoProvider'],
        metadata: {
          ExpoProvider: { iosDeploymentTarget: '17.0' },
          ExpoWidgets: { iosDeploymentTarget: '16.4' },
        },
      }
    );

    expect(thrown).toBeNull();
    expect(manifestOf('ExpoWidgets')).toContain('platforms: [.iOS("17.0")],');
    expect(manifestOf('ExpoWidgets')).not.toContain('ExpoProvider"');
  });

  it.each(['precompiled', 'pure-Swift'])(
    'fails the sync for it, and declares nothing, when the %s product it depends on is gated off',
    (route) => {
      const { thrown, manifestOf } = syncPureSwift(
        makeTempDir('expo-spm-expo-dependency-'),
        [
          ['expo-provider', 'ExpoProvider'],
          ['expo-widgets', 'ExpoWidgets', [dependsOn('expo-provider', 'ExpoProvider')]],
        ],
        {
          precompiled: route === 'precompiled' ? ['ExpoProvider'] : [],
          metadata: { ExpoProvider: { autolinkWhen: { npmPackage: 'expo-absent' } } },
        }
      );

      expect(thrown).toBeInstanceOf(UnsupportedModulesError);
      expect(thrown.unsupported).toEqual([
        expect.objectContaining({
          podName: 'ExpoWidgets',
          reason: 'unavailable-expo-dependency',
          dependencies: [
            {
              ...dependsOn('expo-provider', 'ExpoProvider'),
              inApp: true,
              gatedOffBy: 'expo-absent',
            },
          ],
        }),
        expect.objectContaining({
          podName: 'ExpoProvider',
          reason: 'unchecked-autolink-condition',
        }),
      ]);
      expect(manifestOf('ExpoWidgets')).toBeNull();
    }
  );

  /**
   * Syncs expo-widgets, depending on BKit, the companion product of pkg-b's precompiled pod B,
   * gated by `kitGate`. `emitKit` replaces the generation of BKit's package. `precompiled` names
   * the products linked precompiled. `floors` gives the iOS floors of BKit and ExpoWidgets in the
   * metadata.
   */
  function syncCompanionDependent(tmp, kitGate, emitKit, precompiled = ['B'], floors = {}) {
    const providerRoot = path.join(tmp, 'pkg-b');
    fs.mkdirSync(providerRoot, { recursive: true });
    writeSpmConfig(providerRoot, {
      products: [
        {
          name: 'BKit',
          podName: 'BKit',
          sourceOnly: true,
          platforms: ['iOS("16.4")'],
          autolinkWhen: kitGate,
          targets: [
            {
              type: 'objc',
              name: 'BKit',
              path: 'ios/BKit',
              pattern: '**/*.{m,mm}',
              headerPattern: '**/*.h',
              dependencies: ['ExpoModulesCore'],
            },
          ],
        },
      ],
    });
    emitCompanionPackage.mockImplementation(emitKit);
    return syncPureSwift(
      tmp,
      [
        ['pkg-b', 'B'],
        ['expo-widgets', 'ExpoWidgets', [dependsOn('pkg-b', 'BKit')]],
      ],
      {
        precompiled,
        metadata: {
          BKit: metadataEntry(providerRoot, 'BKit', {
            sourceOnly: true,
            autolinkWhen: kitGate,
            iosDeploymentTarget: floors.BKit,
          }),
          ...(floors.ExpoWidgets != null && {
            ExpoWidgets: { iosDeploymentTarget: floors.ExpoWidgets },
          }),
        },
      }
    );
  }

  it('declares the package generated for a companion product of a precompiled module', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    const kitPackage = path.join(tmp, 'out', 'expo', 'direct', 'BKit');

    const { thrown, manifestOf } = syncCompanionDependent(tmp, { npmPackage: 'pkg-b' }, () => ({
      ok: {
        packageDep: { name: 'BKit', path: kitPackage },
        productDeps: [{ name: 'BKit', package: 'BKit' }],
        spmProductNames: [],
        partlyProvidedPackages: [],
      },
    }));

    expect(thrown).toBeNull();
    expect(manifestOf('ExpoWidgets')).toContain(`.package(name: "BKit", path: "${kitPackage}"),`);
    expect(manifestOf('ExpoWidgets')).toContain('.product(name: "BKit", package: "BKit"),');
  });

  it('fails the sync for it, naming the condition, when the companion product it depends on is gated off', () => {
    const { thrown, manifestOf } = syncCompanionDependent(
      makeTempDir('expo-spm-expo-dependency-'),
      { npmPackage: 'pkg-absent' },
      () => {
        throw new Error('A gated-off companion is never generated.');
      }
    );

    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({
        podName: 'ExpoWidgets',
        reason: 'unavailable-expo-dependency',
        dependencies: [{ ...dependsOn('pkg-b', 'BKit'), inApp: true, gatedOffBy: 'pkg-absent' }],
      }),
    ]);
    expect(manifestOf('ExpoWidgets')).toBeNull();
    expect(printed(logs.error)).toContain(
      '"BKit" (pkg-b) is in the app, but its autolinkWhen condition (pkg-absent) is not met'
    );
  });

  it.each([
    [
      'a Podfile property decides',
      { podfileProperty: 'expo.kit-enabled', disabledValue: 'false' },
      () => {
        throw new Error('A companion a Podfile property decides is never generated.');
      },
    ],
    [
      'the plugin cannot generate',
      { npmPackage: 'pkg-b' },
      () => {
        throw pluginError({ what: 'BKit cannot be generated.' });
      },
    ],
  ])(
    'fails the sync for it, pointing at the provider, when %s the companion product it depends on',
    (_, kitGate, emitKit) => {
      const tmp = makeTempDir('expo-spm-expo-dependency-');
      withPodfileProperties(tmp, { 'expo.kit-enabled': 'true' });

      const { thrown, manifestOf } = syncCompanionDependent(tmp, kitGate, emitKit);

      expect(thrown?.unsupported).toContainEqual(
        expect.objectContaining({
          podName: 'ExpoWidgets',
          reason: 'unavailable-expo-dependency',
          dependencies: [{ ...dependsOn('pkg-b', 'BKit'), inApp: true }],
        })
      );
      expect(manifestOf('ExpoWidgets')).toBeNull();
      expect(printed(logs.error)).toContain(
        '"BKit" (pkg-b) is in the app, but its own error in this report says why it is not linked.'
      );
    }
  );

  it('declares nothing for a companion product linked from its own XCFramework', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    withPodfileProperties(tmp, { 'expo.kit-enabled': 'true' });

    const { thrown, manifestOf } = syncCompanionDependent(
      tmp,
      { podfileProperty: 'expo.kit-enabled', disabledValue: 'false' },
      () => {
        throw new Error('A companion linked precompiled is never generated.');
      },
      ['B', 'BKit']
    );

    expect(thrown).toBeNull();
    expect(manifestOf('ExpoWidgets')).not.toBeNull();
    expect(manifestOf('ExpoWidgets')).not.toContain('BKit');
  });

  it('raises its iOS floor to that of a companion product linked from its own XCFramework', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    withPodfileProperties(tmp, { 'expo.kit-enabled': 'true' });

    const { thrown, manifestOf } = syncCompanionDependent(
      tmp,
      { podfileProperty: 'expo.kit-enabled', disabledValue: 'false' },
      () => {
        throw new Error('A companion linked precompiled is never generated.');
      },
      ['B', 'BKit'],
      { BKit: '17.0', ExpoWidgets: '16.4' }
    );

    expect(thrown).toBeNull();
    expect(manifestOf('ExpoWidgets')).toContain('platforms: [.iOS("17.0")],');
  });

  it.each([
    ['built from source', []],
    ['precompiled', ['WidgetKit']],
  ])(
    'does not warn that a podspec dependency on a product it depends on, %s, has no SwiftPM counterpart',
    (_, precompiled) => {
      const { thrown } = syncPureSwift(
        makeTempDir('expo-spm-expo-dependency-'),
        [
          ['pkg-b', 'WidgetKit'],
          ['expo-widgets', 'ExpoWidgets', [dependsOn('pkg-b', 'WidgetKit')]],
        ],
        { precompiled, podspecs: { ExpoWidgets: spec("  s.dependency 'WidgetKit'") } }
      );

      expect(thrown).toBeNull();
      expect(printed(logs.warn)).not.toContain('no Swift Package Manager counterpart');
    }
  );

  it.each([
    ['built from source', []],
    ['precompiled', ['PublicKit']],
  ])(
    'does not warn that a podspec dependency on the pod of a product it depends on, %s, has no SwiftPM counterpart',
    (_, precompiled) => {
      const { thrown } = syncPureSwift(
        makeTempDir('expo-spm-expo-dependency-'),
        [
          ['expo-provider', 'ProviderPod', [], 'PublicKit'],
          ['expo-widgets', 'ExpoWidgets', [dependsOn('expo-provider', 'PublicKit')]],
        ],
        { precompiled, podspecs: { ExpoWidgets: spec("  s.dependency 'ProviderPod'") } }
      );

      expect(thrown).toBeNull();
      expect(printed(logs.warn)).not.toContain('no Swift Package Manager counterpart');
    }
  );

  it('declares the providers built from source of a module that waited for another provider to fall back', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    prebuiltMetadata.mockReturnValue({
      ExpoConsumer: metadataEntry(path.join(tmp, 'expo-consumer'), 'ExpoConsumer', {
        expoDependencies: [
          dependsOn('expo-mixed', 'ExpoMixed'),
          dependsOn('expo-swift', 'ExpoSwift'),
        ],
      }),
    });

    const { thrown, frameworks } = syncWithPattern(
      tmp,
      [
        ['expo-mixed', ['ExpoMixed'], 'mixed'],
        ['expo-swift', ['ExpoSwift'], 'pure-swift'],
        ['expo-consumer', ['ExpoConsumer'], 'pure-swift'],
      ],
      ['ExpoMixed', 'ExpoConsumer']
    );

    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoMixed', 'ExpoModulesCore']);
    const sourceDir = path.join(tmp, 'out', 'expo', 'expo-source');
    const manifest = manifestAt(path.join(sourceDir, 'ExpoConsumer', 'Package.swift'));
    expect(manifest).toContain(
      `.package(name: "ExpoSwift", path: "${path.join(sourceDir, 'ExpoSwift')}"),`
    );
    expect(manifest).toContain('.product(name: "ExpoSwift", package: "ExpoSwift"),');
    expect(manifest).not.toContain('ExpoMixed');
  });

  it('builds it from source against the binary of a provider that fell back for a dependency of its own', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    prebuiltMetadata.mockReturnValue({
      ExpoProvider: metadataEntry(path.join(tmp, 'expo-provider'), 'ExpoProvider', {
        expoDependencies: [dependsOn('expo-missing', 'ExpoMissing')],
      }),
      ExpoConsumer: metadataEntry(path.join(tmp, 'expo-consumer'), 'ExpoConsumer', {
        expoDependencies: [dependsOn('expo-provider', 'ExpoProvider')],
      }),
    });

    const { thrown, frameworks } = syncWithPattern(
      tmp,
      [
        ['expo-provider', ['ExpoProvider'], 'pure-swift'],
        ['expo-consumer', ['ExpoConsumer'], 'pure-swift'],
      ],
      ['ExpoProvider', 'ExpoConsumer']
    );

    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoModulesCore', 'ExpoProvider']);
    const manifest = manifestAt(
      path.join(tmp, 'out', 'expo', 'expo-source', 'ExpoConsumer', 'Package.swift')
    );
    expect(manifest).toContain('name: "ExpoConsumer"');
    expect(manifest).not.toContain('ExpoProvider');
  });

  it('builds it from source when a source-only provider it depends on waits for its own provider to fall back', () => {
    const tmp = makeTempDir('expo-spm-expo-dependency-');
    prebuiltMetadata.mockReturnValue({
      ExpoSwift: metadataEntry(path.join(tmp, 'expo-swift'), 'ExpoSwift', {
        expoDependencies: [dependsOn('expo-mixed', 'ExpoMixed')],
      }),
      ExpoConsumer: metadataEntry(path.join(tmp, 'expo-consumer'), 'ExpoConsumer', {
        expoDependencies: [dependsOn('expo-swift', 'ExpoSwift')],
      }),
    });

    const { thrown, frameworks } = syncWithPattern(
      tmp,
      [
        ['expo-mixed', ['ExpoMixed'], 'mixed'],
        ['expo-swift', ['ExpoSwift'], 'pure-swift'],
        ['expo-consumer', ['ExpoConsumer'], 'pure-swift'],
      ],
      ['ExpoMixed', 'ExpoConsumer']
    );

    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoMixed', 'ExpoModulesCore']);
    const sourceDir = path.join(tmp, 'out', 'expo', 'expo-source');
    expect(manifestAt(path.join(sourceDir, 'ExpoConsumer', 'Package.swift'))).toContain(
      `.package(name: "ExpoSwift", path: "${path.join(sourceDir, 'ExpoSwift')}"),`
    );
  });
});

describe('modules linked precompiled because a buildFromSource pattern matched them', () => {
  const logs = captureConsole({ each: true });

  afterEach(() => {
    emitPureSwiftSourcePackage.mockClear();
    restoreModuleMocks();
  });

  it('are what a source module compiles against', () => {
    const lottie = { id: 'Lottie', frameworkName: 'Lottie' };
    resolveSpmDependencyFrameworks.mockImplementation((modules) =>
      modules.some((m) => m.podName === 'ExpoMixed') ? [lottie] : []
    );
    const { thrown, frameworks } = syncWithPattern(
      makeTempDir('expo-spm-pattern-dependent-'),
      [
        ['expo-mixed', ['ExpoMixed'], 'mixed'],
        ['expo-swift', ['ExpoSwift'], 'pure-swift'],
      ],
      ['ExpoMixed']
    );
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoMixed', 'ExpoModulesCore', 'Lottie']);
    expect(printed(logs.log)).toContain('source pure-Swift (1): ExpoSwift');
    const [emitted, emitContext] = emitPureSwiftSourcePackage.mock.lastCall;
    expect(emitted.product).toBe('ExpoSwift');
    expect([...emitContext.satisfiedDependencies]).toEqual(['Lottie']);
    expect(prepareCompileInterfaces).toHaveBeenLastCalledWith(
      expect.arrayContaining([expect.objectContaining({ frameworkName: 'ExpoMixed' })]),
      expect.any(String)
    );
  });

  // Building the first pod from source beside its precompiled sibling would link the
  // sibling twice, so the first pod has no source build left either.
  it('take a sibling pod along, rather than leave it built from source', () => {
    const { thrown, frameworks, result } = syncWithPattern(
      makeTempDir('expo-spm-pattern-siblings-'),
      [['expo-multi', ['ExpoMultiA', 'ExpoMultiB'], 'pure-swift']],
      ['ExpoMultiA', 'ExpoMultiB']
    );
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoModulesCore', 'ExpoMultiA', 'ExpoMultiB']);
    expect(result.packageDependencies).toEqual([]);
    expect(printed(logs.log)).toContain('source pure-Swift (0): —');
    expect(fallbackWarnings(logs)).toEqual([
      renderBuildFromSourceFallbackWarning([
        coreFallback('.*'),
        { podName: 'ExpoMultiA', packageName: 'expo-multi', entry: '.*' },
        { podName: 'ExpoMultiB', packageName: 'expo-multi', entry: '.*' },
      ]),
    ]);
  });

  it('fail the sync naming the entry when the precompiled XCFramework cannot be linked', () => {
    const tmp = makeTempDir('expo-spm-pattern-incomplete-');
    const { thrown } = syncWithPattern(
      tmp,
      [['expo-mixed', ['ExpoMixed'], 'mixed']],
      ['ExpoMixed'],
      ['ExpoMixed']
    );
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'build-from-source-fallback-incomplete',
        podName: 'ExpoMixed',
        packageName: 'expo-mixed',
        moduleRoot: path.join(tmp, 'expo-mixed'),
        buildFromSourceEntry: '.*',
        cause: expect.objectContaining({ reason: 'mixed-no-manifest' }),
      },
    ]);
    expect(printed(logs.error)).toContain(
      'error: The buildFromSource entry ".*" matches Expo module "expo-mixed" (pod ExpoMixed), which Swift Package Manager cannot build from source, and its precompiled XCFramework is incomplete, so it cannot be linked precompiled either.'
    );
  });

  it('fail the sync naming EXPO_USE_PRECOMPILED_MODULES, not buildFromSource, when that Podfile property matched it', () => {
    const { thrown } = syncWithPattern(
      makeTempDir('expo-spm-property-incomplete-'),
      [['expo-mixed', ['ExpoMixed'], 'mixed']],
      ['ExpoMixed'],
      ['ExpoMixed'],
      { buildFromSource: [], podfileProperties: { EXPO_USE_PRECOMPILED_MODULES: 'false' } }
    );
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    const report = printed(logs.error);
    expect(report).toContain(
      'error: Because EXPO_USE_PRECOMPILED_MODULES is "false" in ios/Podfile.properties.json, Expo module "expo-mixed" (pod ExpoMixed) is to be built from source, which Swift Package Manager cannot do, and its precompiled XCFramework is incomplete, so it cannot be linked precompiled either.'
    );
    expect(report).not.toContain('buildFromSource entry');
    expect(report).not.toContain('"EXPO_USE_PRECOMPILED_MODULES"');
  });
});

describe('a debug-only module', () => {
  captureConsole({ each: true });

  afterEach(() => {
    runDumpPackage.mockReset();
    emitPureSwiftSourcePackage.mockClear();
    restoreModuleMocks();
  });

  /**
   * Syncs debug-only pure-Swift `packages` (`[packageName, podName]` each) with a checked-in
   * manifest when `manifest`, a prebuilt pair each when `paired`, a precompiled ExpoModulesCore
   * when `coreAvailable`, and the app's `buildFromSource` entries.
   * Each debug-only Release flavor's Info.plist holds `releaseEntries`; ExpoModulesCore's is
   * never a stub.
   */
  function sync({
    packages = [['expo-dev-tool', 'ExpoDevTool']],
    paired = false,
    releaseEntries = releaseStubMarker,
    coreAvailable = true,
    manifest = false,
    buildFromSource = [],
  }) {
    const tmp = makeTempDir('expo-spm-debug-only-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const debugOnlyModules = packages.map(([packageName, podName]) => {
      const moduleRoot = path.join(tmp, packageName);
      const podspecDir = pureSwiftModule(moduleRoot, podName, spec());
      if (manifest) {
        fs.writeFileSync(path.join(moduleRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
        runDumpPackage.mockReturnValue(
          dumpedManifest(packageName, podName, { onCoreHeaders: false })
        );
      }
      return [packageName, [[podName, podspecDir]], { debugOnly: true }];
    });
    resolveExpoModules.mockReturnValue({
      ...modulesOf([coreAt(core), ...debugOnlyModules]),
      buildFromSource,
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) => {
      const isCore = frameworkName === 'ExpoModulesCore';
      if (!(isCore ? coreAvailable : paired)) return null;
      const release = path.join(tmp, 'release', `${frameworkName}.xcframework`);
      writeXCFrameworkInfoPlist(release, isCore ? '' : releaseEntries);
      return { id: frameworkName, frameworkName, flavors: { release } };
    });
    const outDir = path.join(tmp, 'out');
    providerWrittenTo(outDir);
    let result = null;
    const thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
    return { thrown, result, outDir };
  }

  const noPairError = (how) =>
    '[expo-spm-plugin] No prebuilt Debug/Release pair was found for the debug-only Expo module ExpoDevTool (expo-dev-tool). ' +
    'Swift Package Manager links a package product in every build configuration, so a debug-only module is linked only as a prebuilt pair whose Release flavor is an empty stub, to keep development code out of Release builds. ' +
    `From the Expo repository root, build the pair with \`node tools/bin/expotools.js prebuild expo-dev-tool\`, or install a version of expo-dev-tool that ships prebuilds.${how} ${rerunSpmUpdate}`;

  it.each([
    ['an exact', 'expo-dev-tool'],
    ['a pattern', 'expo-dev-.*'],
  ])('links its prebuilt pair though %s buildFromSource entry matches it', (_, entry) => {
    const { thrown, result } = sync({ paired: true, buildFromSource: [entry] });
    expect(thrown).toBeNull();
    expect(result.flavoredFrameworks.map((f) => f.frameworkName).sort()).toEqual([
      'ExpoDevTool',
      'ExpoModulesCore',
    ]);
    expect(result.productDependencies).toEqual([]);
    expect(result.packageDependencies).toEqual([]);
    expect(emitPureSwiftSourcePackage).not.toHaveBeenCalled();
  });

  it.each([
    ['with ExpoModulesCore precompiled', {}],
    ['when ExpoModulesCore is not precompiled', { coreAvailable: false }],
    ['though it has a checked-in manifest', { manifest: true }],
  ])('fails the sync without a prebuilt pair %s, before any source package', (_, options) => {
    const { thrown, outDir } = sync(options);
    expect(thrown?.message).toBe(noPairError(''));
    expect(emitPureSwiftSourcePackage).not.toHaveBeenCalled();
    expect(runDumpPackage).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(outDir, 'expo', 'expo-source'))).toBe(false);
  });

  it('says a buildFromSource entry matching it cannot build it from source', () => {
    const { thrown } = sync({ buildFromSource: ['expo-dev-.*'] });
    expect(thrown?.message).toBe(
      noPairError(
        ' The buildFromSource entry "expo-dev-.*" cannot build a debug-only module from source.'
      )
    );
  });

  it('names every debug-only module without a prebuilt pair in one error', () => {
    const { thrown } = sync({
      packages: [
        ['expo-dev-tool', 'ExpoDevTool'],
        ['expo-dev-other', 'ExpoDevOther'],
      ],
    });
    expect(thrown?.message).toContain(
      'No prebuilt Debug/Release pair was found for the debug-only Expo modules ExpoDevTool (expo-dev-tool), ExpoDevOther (expo-dev-other).'
    );
    expect(thrown?.message).toContain(
      'build the pairs with `node tools/bin/expotools.js prebuild expo-dev-tool expo-dev-other`'
    );
  });

  it.each([
    ['has no ExpoReleaseStub key', ''],
    ['sets ExpoReleaseStub to false', '\t<key>ExpoReleaseStub</key>\n\t<false/>\n'],
    [
      'sets ExpoReleaseStub to the string "true"',
      '\t<key>ExpoReleaseStub</key>\n\t<string>true</string>\n',
    ],
  ])('fails the sync when its Release Info.plist %s', (_, releaseEntries) => {
    const { thrown, outDir } = sync({ paired: true, releaseEntries });
    const checked = path.join(path.dirname(outDir), 'release', 'ExpoDevTool.xcframework');
    expect(thrown?.message).toBe(
      `[expo-spm-plugin] The Release flavor of the debug-only Expo module ExpoDevTool (expo-dev-tool) is not an empty stub. Checked: ${checked}/Info.plist. ` +
        'Swift Package Manager links a package product in every build configuration, so a Release flavor that is not a stub puts development code in Release builds. ' +
        `Install a version of expo-dev-tool that ships a Release stub. Otherwise, from the Expo repository root, rebuild the pair with the current Expo tools so that its Release flavor is a stub: \`node tools/bin/expotools.js prebuild expo-dev-tool\`. ${rerunSpmUpdate}`
    );
    expect(emitPureSwiftSourcePackage).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(outDir, 'expo', 'expo-source'))).toBe(false);
  });

  it('names every debug-only module whose Release flavor is not a stub in one error', () => {
    const { thrown, outDir } = sync({
      packages: [
        ['expo-dev-tool', 'ExpoDevTool'],
        ['expo-dev-other', 'ExpoDevOther'],
      ],
      paired: true,
      releaseEntries: '',
    });
    const checked = (productName) =>
      path.join(path.dirname(outDir), 'release', `${productName}.xcframework`, 'Info.plist');
    expect(thrown?.message).toContain(
      'The Release flavors of the debug-only Expo modules ExpoDevTool (expo-dev-tool), ExpoDevOther (expo-dev-other) are not empty stubs. ' +
        `Checked: ${checked('ExpoDevTool')}, ${checked('ExpoDevOther')}.`
    );
    expect(thrown?.message).toContain(
      'Install versions of expo-dev-tool, expo-dev-other that ship a Release stub. Otherwise, from the Expo repository root, rebuild the pairs with the current Expo tools so that their Release flavors are stubs: `node tools/bin/expotools.js prebuild expo-dev-tool expo-dev-other`.'
    );
  });
});

describe('what a discarded round of the passes emitted', () => {
  captureConsole({ each: true });

  afterEach(() => {
    emitDirectPackage.mockReset();
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  const expoSource = (tmp, name) => path.join(tmp, 'out', 'expo', 'expo-source', name);

  it('is removed, and what the last round emitted is kept', () => {
    const tmp = makeTempDir('expo-spm-pattern-orphan-');
    fs.mkdirSync(expoSource(tmp, 'ExpoOther'), { recursive: true });
    const { thrown } = syncWithPattern(
      tmp,
      [
        ['expo-multi', ['ExpoMultiA', 'ExpoMultiB'], 'pure-swift'],
        ['expo-swift', ['ExpoSwift'], 'pure-swift'],
      ],
      ['ExpoMultiA', 'ExpoMultiB']
    );
    expect(thrown).toBeNull();
    expect(fs.existsSync(expoSource(tmp, 'ExpoMultiA'))).toBe(false);
    expect(fs.existsSync(path.join(expoSource(tmp, 'ExpoSwift'), 'Package.swift'))).toBe(true);
    expect(fs.existsSync(expoSource(tmp, 'ExpoOther'))).toBe(true);
  });

  it('is removed when it is a link to a checked-in manifest, and the module stays', () => {
    const tmp = makeTempDir('expo-spm-pattern-orphan-direct-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const moduleRoot = path.join(tmp, 'expo-multi');
    const podspecDir = pureSwiftModule(moduleRoot, 'ExpoMultiA', spec());
    fs.writeFileSync(path.join(moduleRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
    runDumpPackage.mockReturnValue(
      dumpedManifest('expo-multi', 'ExpoMultiA', { onCoreHeaders: true })
    );
    resolveExpoModules.mockReturnValue({
      ...modulesOf([
        coreAt(core),
        [
          'expo-multi',
          [
            ['ExpoMultiA', podspecDir],
            ['ExpoMultiB', podspecDir],
          ],
        ],
      ]),
      buildFromSource: ['.*'],
    });
    hasPrecompiledArtifact.mockReturnValue(true);
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) => ({
      id: frameworkName,
      frameworkName,
    }));
    const link = path.join(tmp, 'out', 'expo', 'direct', 'expo-multi');
    emitDirectPackage.mockImplementation(() => {
      fs.mkdirSync(path.dirname(link), { recursive: true });
      fs.symlinkSync(moduleRoot, link);
      return {
        ok: {
          packageDep: { name: 'expo-multi', path: link },
          productDeps: [{ name: 'ExpoMultiA', package: 'expo-multi' }],
          spmProductNames: [],
          partlyProvidedPackages: [],
          localPackages: [],
        },
      };
    });
    providerWrittenTo(path.join(tmp, 'out'));
    const thrown = thrownBy(() => runPlugin(tmp));
    expect(thrown).toBeNull();
    expect(emitDirectPackage).toHaveBeenCalled();
    expect(() => fs.lstatSync(link)).toThrow();
    expect(fs.existsSync(path.join(moduleRoot, 'Package.swift'))).toBe(true);
  });
});

// A pod is one pod whichever package lists it: buildFromSource naming any of them decides.
describe.each([
  ['the named package first', ['alias-one', 'alias-two']],
  ['the named package second', ['alias-two', 'alias-one']],
])('a pod two packages list, buildFromSource naming one of them, %s', (_, packageNames) => {
  const logs = captureConsole({ each: true });

  afterEach(restoreModuleMocks);

  const sync = (sources) =>
    syncWithoutManifest(makeTempDir('expo-spm-forced-alias-'), {
      sources,
      precompiled: true,
      buildFromSource: ['alias-one'],
      packageNames,
    });

  it('is built from source, not linked precompiled through the other package', () => {
    const { thrown, frameworks } = sync('pure-swift');
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoModulesCore']);
    expect(resolveFlavoredFramework).not.toHaveBeenCalledWith(
      expect.objectContaining({ frameworkName: 'ExpoMixed' })
    );
    expect(printed(logs.log)).toContain('source pure-Swift (1): ExpoMixed');
  });

  it('is refused for buildFromSource when it cannot be built from source', () => {
    const { thrown } = sync('mixed');
    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({
        reason: 'build-from-source-unsupported',
        podName: 'ExpoMixed',
        buildFromSourceEntry: 'alias-one',
        cause: expect.objectContaining({ reason: 'mixed-no-manifest' }),
      }),
    ]);
  });

  it('is refused for an entry naming one package exactly, though a pattern matches the other', () => {
    const { thrown } = syncWithoutManifest(makeTempDir('expo-spm-forced-alias-'), {
      sources: 'mixed',
      precompiled: true,
      buildFromSource: ['alias-t.*', 'alias-one'],
      packageNames,
    });
    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({
        reason: 'build-from-source-unsupported',
        podName: 'ExpoMixed',
        buildFromSourceEntry: 'alias-one',
      }),
    ]);
  });

  it('names the buildFromSource pattern, not EXPO_USE_PRECOMPILED_MODULES, when both match', () => {
    const { thrown } = syncWithoutManifest(makeTempDir('expo-spm-forced-alias-'), {
      sources: 'mixed',
      precompiled: true,
      buildFromSource: ['alias-o.*'],
      packageNames,
      podfileProperties: { EXPO_USE_PRECOMPILED_MODULES: 'false' },
    });
    expect(thrown).toBeNull();
    const [warning] = fallbackWarnings(logs);
    expect(warning).toContain('ExpoMixed (alias-');
    expect(warning).toContain('matched by "alias-o.*"');
    expect(warning).not.toContain('EXPO_USE_PRECOMPILED_MODULES');
  });
});

// expo-modules-core's expo-module.config.json lists both podspecs at one module root.
describe('the pods of expo-modules-core, when every module is to be built from source', () => {
  const logs = captureConsole({ each: true });

  afterEach(restoreModuleMocks);

  function sync({ buildFromSource, podfileProperties }) {
    const tmp = makeTempDir('expo-spm-core-pods-');
    const coreRoot = path.join(tmp, 'expo-modules-core');
    const podspecDir = pureSwiftModule(coreRoot, 'ExpoModulesCore', spec());
    fs.writeFileSync(path.join(podspecDir, 'ExpoModulesWorklets.podspec'), spec());
    withPodfileProperties(tmp, podfileProperties);
    resolveExpoModules.mockReturnValue({
      ...modulesOf([
        [
          'expo-modules-core',
          [
            ['ExpoModulesCore', podspecDir],
            ['ExpoModulesWorklets', podspecDir],
          ],
        ],
      ]),
      buildFromSource,
    });
    prebuiltMetadata.mockReturnValue({
      ExpoModulesWorklets: metadataEntry(coreRoot, 'ExpoModulesWorklets'),
    });
    hasPrecompiledArtifact.mockReturnValue(true);
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) => ({
      id: frameworkName,
      frameworkName,
    }));
    providerWrittenTo(path.join(tmp, 'out'));
    let result = null;
    const thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
    return { thrown, frameworks: result?.flavoredFrameworks.map((f) => f.frameworkName).sort() };
  }

  it('links both precompiled without a warning when EXPO_USE_PRECOMPILED_MODULES is "false"', () => {
    const { thrown, frameworks } = sync({
      podfileProperties: { EXPO_USE_PRECOMPILED_MODULES: 'false' },
    });
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoModulesCore', 'ExpoModulesWorklets']);
    expect(fallbackWarnings(logs)).toEqual([]);
  });

  it('names both in the warning when a buildFromSource pattern matches them', () => {
    const { thrown } = sync({
      buildFromSource: ['.*'],
      podfileProperties: { EXPO_USE_PRECOMPILED_MODULES: 'false' },
    });
    expect(thrown).toBeNull();
    const [warning] = fallbackWarnings(logs);
    expect(warning).toContain('ExpoModulesCore (expo-modules-core, matched by ".*")');
    expect(warning).toContain('ExpoModulesWorklets (expo-modules-core, matched by ".*")');
  });
});

// The plugin never builds expo-modules-core from source, so its Package.swift is no way out.
describe('expo-modules-core with a Package.swift, when only ExpoModulesCore is precompiled', () => {
  const logs = captureConsole({ each: true });

  afterEach(restoreModuleMocks);

  it('asks for the ExpoModulesWorklets prebuild', () => {
    const tmp = makeTempDir('expo-spm-core-partial-');
    const coreRoot = path.join(tmp, 'expo-modules-core');
    const podspecDir = mixedModule(coreRoot, 'ExpoModulesCore');
    fs.writeFileSync(path.join(podspecDir, 'ExpoModulesWorklets.podspec'), spec());
    fs.writeFileSync(path.join(coreRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
    resolveExpoModules.mockReturnValue(
      modulesOf([
        [
          'expo-modules-core',
          [
            ['ExpoModulesCore', podspecDir],
            ['ExpoModulesWorklets', podspecDir],
          ],
        ],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoModulesWorklets: metadataEntry(coreRoot, 'ExpoModulesWorklets'),
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' ? { id: frameworkName, frameworkName } : null
    );
    providerWrittenTo(path.join(tmp, 'out'));

    const thrown = thrownBy(() => runPlugin(tmp));

    expect(thrown?.unsupported).toEqual([
      expect.objectContaining({ reason: 'prebuild-available', podName: 'ExpoModulesWorklets' }),
    ]);
    const report = printed(logs.error);
    expect(report).toContain('node tools/bin/expotools.js prebuild expo-modules-core');
    expect(report).not.toContain('precompiled');
  });
});

describe('a buildFromSource entry matching ExpoModulesCore', () => {
  const logs = captureConsole({ each: true });

  afterAll(restoreModuleMocks);

  function sync(buildFromSource) {
    const tmp = makeTempDir('expo-spm-forced-core-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    resolveExpoModules.mockReturnValue({ ...modulesOf([coreAt(core)]), buildFromSource });
    resolveFlavoredFramework.mockClear();
    providerWrittenTo(path.join(tmp, 'out'));
    let result = null;
    const thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
    return { thrown, result };
  }

  it.each([
    ['its pod name', 'ExpoModulesCore', ['ExpoModulesCore']],
    ['its npm package name', 'expo-modules-core', ['expo-modules-core']],
    [
      'its name, beside a pattern matching it',
      'expo-modules-core',
      ['Expo.*', 'expo-modules-core'],
    ],
  ])('fails the sync up front when it names %s', (_, entry, buildFromSource) => {
    const { thrown } = sync(buildFromSource);
    expect(thrown).not.toBeInstanceOf(UnsupportedModulesError);
    expect(thrown?.message).toBe(
      `[expo-spm-plugin] The buildFromSource entry "${entry}" in your app's Expo autolinking options matches ExpoModulesCore (expo-modules-core), which Swift Package Manager cannot build from source. ` +
        'Under Swift Package Manager, ExpoModulesCore is always linked precompiled: every Expo module built from source compiles against its precompiled interface. ' +
        `Remove "${entry}" from \`"expo": { "autolinking": { "buildFromSource": [...] } }\` (or its \`"ios"\` section) in your package.json, or narrow it so it no longer matches ExpoModulesCore or expo-modules-core. ${rerunSpmUpdate}`
    );
    expect(resolveFlavoredFramework).not.toHaveBeenCalled();
  });

  it('links it precompiled when only a pattern matches it, and says so', () => {
    const { thrown, result } = sync(['Expo.*']);
    expect(thrown).toBeNull();
    expect(result.flavoredFrameworks).toEqual([
      expect.objectContaining({ name: 'ExpoModulesCore' }),
    ]);
    expect(fallbackWarnings(logs)).toEqual([
      renderBuildFromSourceFallbackWarning([coreFallback('Expo.*')]),
    ]);
  });
});

// A refused manifest links no pod, so the second package listing its root reaches it again.
describe.each([
  ['through one path', false],
  ['through two symlinks', true],
])('a refused checked-in manifest two packages list %s', (_, symlinked) => {
  captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-dump-once-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const shared = path.join(tmp, 'shared');
    pureSwiftModule(shared, 'ExpoVendored', spec());
    fs.writeFileSync(path.join(shared, 'Package.swift'), '// swift-tools-version: 6.0\n');
    const listedRoot = (name) => {
      if (!symlinked) return shared;
      const link = path.join(tmp, name);
      fs.symlinkSync(shared, link);
      return link;
    };
    const podspecDirOne = path.join(listedRoot('link-one'), 'ios');
    const podspecDirTwo = path.join(listedRoot('link-two'), 'ios');
    runDumpPackage.mockReset();
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'ExpoVendored',
        products: [
          { name: 'ExpoVendored', type: { library: ['automatic'] }, targets: ['ExpoVendored'] },
        ],
        targets: [
          {
            name: 'ExpoVendored',
            type: 'regular',
            path: 'ios',
            dependencies: [{ byName: ['VendoredKit', null] }],
          },
          { name: 'VendoredKit', type: 'binary', path: 'ios/VendoredKit.xcframework' },
        ],
      })
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['alias-one', [['ExpoVendored', podspecDirOne]]],
        ['alias-two', [['ExpoVendored', podspecDirTwo]]],
      ])
    );
    providerWrittenTo(path.join(tmp, 'out'));
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(() => {
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  it('evaluates the manifest once', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(runDumpPackage).toHaveBeenCalledTimes(1);
  });
});

describe('where precompiled modules and headers come from', () => {
  const logs = captureConsole({ each: true });
  const packageOf = {
    ExpoModulesCore: 'expo-modules-core',
    ExpoModulesJSI: 'expo-modules-jsi',
    ExpoModulesWorklets: 'expo-modules-core',
    ExpoUI: '@expo/ui',
    EASClient: 'expo-eas-client',
    EXUpdatesInterface: 'expo-updates-interface',
    EXManifests: 'expo-manifests',
    ExpoStructuredHeaders: 'expo-structured-headers',
    ExpoMediaSession: 'expo-media-session',
    ExpoFont: 'expo-font',
  };
  const sourceAt = (kind, frameworkName) => ({
    kind,
    dir: path.join('/', kind, packageOf[frameworkName], 'output'),
  });
  const jsiHeadersXCFramework = '/abs/ExpoModulesJSIHeaders.xcframework';

  afterEach(() => {
    emitDirectPackage.mockReset();
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  /**
   * Syncs an app with expo-modules-jsi autolinked, the `frameworks` precompiled from the
   * given kinds of place, and a direct module when `headers` says where the
   * headers of each product come from (null for headers that are not found). The direct
   * module's manifest is `manifest`, by default one depending on the ExpoModulesCore headers.
   * The products in `mixed` have Objective-C sources, the products in `ownManifests` a
   * checked-in manifest of their own, and `buildFromSource` is the app's option.
   */
  function sync({
    frameworks,
    headers,
    manifest = dumpedManifest('expo-haptics', 'ExpoHaptics', { onCoreHeaders: true }),
    mixed = [],
    ownManifests = {},
    buildFromSource,
    react = null,
  }) {
    const tmp = makeTempDir('expo-spm-plugin-sources-');
    const manifestsByRoot = new Map();
    const moduleOf = (frameworkName) => {
      if (mixed.includes(frameworkName)) {
        return mixedModule(
          path.join(tmp, `${packageOf[frameworkName]}-${frameworkName}`),
          frameworkName
        );
      }
      const root = path.join(tmp, packageOf[frameworkName]);
      const podspecDir = pureSwiftModule(root, frameworkName, spec());
      if (frameworkName in ownManifests) {
        fs.writeFileSync(path.join(root, 'Package.swift'), '// swift-tools-version: 6.0\n');
        manifestsByRoot.set(root, ownManifests[frameworkName]);
      }
      return podspecDir;
    };
    const listed = Object.keys({ ...frameworks, ExpoModulesJSI: null }).map((frameworkName) => [
      packageOf[frameworkName],
      [[frameworkName, moduleOf(frameworkName)]],
    ]);
    if (headers != null) {
      const haptics = path.join(tmp, 'expo-haptics');
      const podspecDir = pureSwiftModule(haptics, 'ExpoHaptics', spec());
      fs.writeFileSync(path.join(haptics, 'Package.swift'), '// swift-tools-version: 6.0\n');
      runDumpPackage.mockImplementation(
        (moduleRoot) => manifestsByRoot.get(moduleRoot) ?? manifest
      );
      listed.push(['expo-haptics', [['ExpoHaptics', podspecDir]]]);
      resolveHeadersXCFrameworkWithSource.mockImplementation(({ productName }) =>
        headers[productName] == null
          ? null
          : {
              xcframework: `/abs/${productName}Headers.xcframework`,
              source: sourceAt(headers[productName], productName),
            }
      );
      emitDirectPackage.mockImplementation(({ packageName, outDir, manifest: { products } }) => ({
        ok: {
          packageDep: { name: products[0].name, path: path.join(outDir, 'direct', packageName) },
          productDeps: products.map(({ name }) => ({ name, package: products[0].name })),
          spmProductNames: [],
          partlyProvidedPackages: [],
          localPackages: [],
        },
      }));
    }
    resolveExpoModules.mockReturnValue({
      ...modulesOf(listed),
      ...(buildFromSource != null ? { buildFromSource } : {}),
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName in frameworks ? { id: frameworkName, frameworkName } : null
    );
    frameworkSource.mockImplementation(({ frameworkName }) =>
      sourceAt(frameworks[frameworkName], frameworkName)
    );
    resolveHeadersXCFramework.mockReturnValue(jsiHeadersXCFramework);
    const outDir = path.join(tmp, 'out');
    providerWrittenTo(outDir);
    const codegenPkgPath = path.join(tmp, 'ios');
    fs.mkdirSync(codegenPkgPath);
    fs.writeFileSync(path.join(codegenPkgPath, 'Package.swift'), '// swift-tools-version: 6.0\n');
    let result = null;
    const thrown = thrownBy(() => {
      result = runPlugin(tmp, { react });
    });
    return {
      thrown,
      result,
      jsiHeadersPkgPath: path.join(outDir, 'expo', 'ExpoModulesJSIHeaders'),
      codegenPkgPath,
    };
  }

  it('warns, and syncs, when a precompiled module comes from a different place than ExpoModulesCore', () => {
    const { thrown, result } = sync({
      frameworks: { ExpoModulesCore: 'env', ExpoFont: 'bundled' },
    });
    expect(thrown).toBeNull();
    expect(result.flavoredFrameworks).toHaveLength(2);
    const warning = printed(logs.warn);
    expect(warning).toContain('warning: ExpoFont (expo-font)');
    expect(warning).toContain(sourceAt('bundled', 'ExpoFont').dir);
    expect(warning).toContain(sourceAt('env', 'ExpoModulesCore').dir);
    expect(warning).toContain('EXPO_PRECOMPILED_MODULES_PATH');
    expect(warning).toContain('can crash the app');
    expect(warning).toContain(rerunSpmUpdate);
    expect(warning).toContain(
      'from the Expo repository root, build the packages into the same place as ExpoModulesCore with `node tools/bin/expotools.js prebuild expo-font`'
    );
  });

  it('warns, and emits the direct module, when another precompiled module comes from a different place', () => {
    const { thrown } = sync({
      frameworks: { ExpoModulesCore: 'env', ExpoFont: 'bundled' },
      headers: { ExpoModulesCore: 'env' },
    });
    expect(thrown).toBeNull();
    expect(printed(logs.warn)).toContain('warning: ExpoFont (expo-font)');
    expect(emitDirectPackage).toHaveBeenCalled();
  });

  it('does not warn when every precompiled module comes from the place ExpoModulesCore comes from', () => {
    const { thrown } = sync({
      frameworks: { ExpoModulesCore: 'env', ExpoFont: 'env' },
      headers: { ExpoModulesCore: 'env' },
    });
    expect(thrown).toBeNull();
    expect(printed(logs.warn)).not.toContain('comes from');
  });

  it('never requires an ExpoModulesJSI binary from the place ExpoModulesCore comes from', () => {
    const { thrown, result } = sync({
      frameworks: { ExpoModulesCore: 'monorepo', ExpoModulesJSI: 'env', ExpoFont: 'monorepo' },
    });
    expect(thrown).toBeNull();
    expect(result.flavoredFrameworks.map((f) => f.frameworkName)).toEqual([
      'ExpoFont',
      'ExpoModulesCore',
    ]);
  });

  it('accepts modules from different directories of the same kind of place', () => {
    const { thrown, result } = sync({
      frameworks: { ExpoModulesCore: 'bundled', ExpoFont: 'bundled' },
    });
    expect(thrown).toBeNull();
    expect(result.flavoredFrameworks).toHaveLength(2);
  });

  it.each([
    ['bundled', 'env'],
    ['bundled', 'monorepo'],
    ['monorepo', 'env'],
  ])(
    'fails when ExpoModulesCore comes from %s and its headers from %s, a place tried before it',
    (coreKind, headersKind) => {
      const { thrown } = sync({
        frameworks: { ExpoModulesCore: coreKind },
        headers: { ExpoModulesCore: headersKind },
      });
      expect(thrown?.message).toContain('ExpoModulesCoreHeaders.xcframework (expo-modules-core)');
      expect(thrown.message).toContain(sourceAt(headersKind, 'ExpoModulesCore').dir);
      expect(thrown.message).toContain(sourceAt(coreKind, 'ExpoModulesCore').dir);
      expect(emitDirectPackage).not.toHaveBeenCalled();
    }
  );

  const prebuildCoreHint =
    'From the Expo repository root, run `node tools/bin/expotools.js prebuild expo-modules-core expo-modules-jsi`';

  // The lookup tries EXPO_PRECOMPILED_MODULES_PATH, then the monorepo, then npm, so headers
  // found past the place ExpoModulesCore comes from mean that place has none.
  it.each([
    ['env', 'monorepo'],
    ['env', 'bundled'],
    ['env', null],
    ['monorepo', 'bundled'],
    ['monorepo', null],
  ])(
    'fails naming the missing headers when ExpoModulesCore comes from %s and its headers from %s',
    (coreKind, headersKind) => {
      const { thrown } = sync({
        frameworks: { ExpoModulesCore: coreKind },
        headers: { ExpoModulesCore: headersKind },
      });
      const coreDir = sourceAt(coreKind, 'ExpoModulesCore').dir;
      expect(thrown?.message).toContain(
        `ExpoModulesCoreHeaders.xcframework is missing under ${coreDir}`
      );
      expect(thrown.message).not.toContain('but ExpoModulesCore comes from');
      expect(thrown.message).toContain(rerunSpmUpdate);
      // The prebuild writes to the monorepo output, never to EXPO_PRECOMPILED_MODULES_PATH.
      if (coreKind === 'env') {
        expect(thrown.message).toContain('Unset EXPO_PRECOMPILED_MODULES_PATH');
        expect(thrown.message).not.toContain(prebuildCoreHint);
      } else {
        expect(thrown.message).toContain(prebuildCoreHint);
        expect(thrown.message).not.toContain('EXPO_PRECOMPILED_MODULES_PATH');
      }
      expect(emitDirectPackage).not.toHaveBeenCalled();
    }
  );

  it('hands a direct module the ExpoModulesCore headers and the ExpoModulesJSI headers package', () => {
    const { thrown, jsiHeadersPkgPath } = sync({
      frameworks: { ExpoModulesCore: 'env' },
      headers: { ExpoModulesCore: 'env' },
    });
    expect(thrown).toBeNull();
    expect(emitDirectPackage).toHaveBeenCalledWith(
      expect.objectContaining({
        headersXCFrameworks: {
          ExpoModulesCoreHeaders: '/abs/ExpoModulesCoreHeaders.xcframework',
        },
        jsiHeadersPkgPath,
        macrosPackageRoot: expect.any(String),
      })
    );
    expect(resolveHeadersXCFrameworkWithSource).not.toHaveBeenCalledWith(
      expect.objectContaining({ productName: 'ExpoModulesJSI' })
    );
  });

  it("hands a direct module React Native's descriptor and the app codegen package", () => {
    const react = {
      packageRef: { name: 'ReactNative', path: '/abs/react-native' },
      products: [{ name: 'ReactAppHeaders', package: 'React-GeneratedCode' }],
    };
    const { thrown, codegenPkgPath } = sync({
      frameworks: { ExpoModulesCore: 'env' },
      headers: { ExpoModulesCore: 'env' },
      react,
    });
    expect(thrown).toBeNull();
    expect(emitDirectPackage).toHaveBeenCalledWith(
      expect.objectContaining({ react, codegenPkgPath })
    );
  });

  it('emits the ExpoModulesJSI headers package when the only source package is a direct one', () => {
    emitPureSwiftSourcePackage.mockClear();
    const { thrown, jsiHeadersPkgPath } = sync({
      frameworks: { ExpoModulesCore: 'env' },
      headers: { ExpoModulesCore: 'env' },
    });
    expect(thrown).toBeNull();
    expect(emitPureSwiftSourcePackage).not.toHaveBeenCalled();
    expect(fs.readlinkSync(path.join(jsiHeadersPkgPath, 'ExpoModulesJSIHeaders.xcframework'))).toBe(
      jsiHeadersXCFramework
    );
    expect(fs.existsSync(path.join(jsiHeadersPkgPath, 'Package.swift'))).toBe(true);
  });

  // A broken copy further down the lookup is not what the user has to fix: reinstalling or
  // rebuilding it cannot repair an EXPO_PRECOMPILED_MODULES_PATH build without headers.
  it('names the missing headers, not an incomplete npm copy, when ExpoModulesCore comes from EXPO_PRECOMPILED_MODULES_PATH', () => {
    const tmp = makeTempDir('expo-spm-plugin-env-headers-');
    const envDir = path.join(tmp, 'precompiled');
    fs.mkdirSync(envDir);
    const coreRoot = path.join(tmp, 'expo-modules-core');
    const corePodspecDir = pureSwiftModule(coreRoot, 'ExpoModulesCore', spec());
    fs.mkdirSync(
      path.join(
        coreRoot,
        'prebuilds',
        'output',
        'headers',
        'xcframeworks',
        'ExpoModulesCoreHeaders.xcframework'
      ),
      { recursive: true }
    );
    const jsiPodspecDir = pureSwiftModule(
      path.join(tmp, 'expo-modules-jsi'),
      'ExpoModulesJSI',
      spec()
    );
    const haptics = path.join(tmp, 'expo-haptics');
    const hapticsPodspecDir = pureSwiftModule(haptics, 'ExpoHaptics', spec());
    fs.writeFileSync(path.join(haptics, 'Package.swift'), '// swift-tools-version: 6.0\n');
    runDumpPackage.mockReturnValue(
      dumpedManifest('expo-haptics', 'ExpoHaptics', { onCoreHeaders: true })
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(corePodspecDir),
        ['expo-modules-jsi', [['ExpoModulesJSI', jsiPodspecDir]]],
        ['expo-haptics', [['ExpoHaptics', hapticsPodspecDir]]],
      ])
    );
    const coreDir = path.join(envDir, 'expo-modules-core', 'output');
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' ? { id: frameworkName, frameworkName } : null
    );
    frameworkSource.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' ? { kind: 'env', dir: coreDir } : null
    );
    resolveHeadersXCFramework.mockReturnValue(jsiHeadersXCFramework);
    resolveHeadersXCFrameworkWithSource.mockImplementation(
      jest.requireActual('../flavored-frameworks').resolveHeadersXCFrameworkWithSource
    );
    providerWrittenTo(path.join(tmp, 'out'));
    const previous = process.env.EXPO_PRECOMPILED_MODULES_PATH;
    process.env.EXPO_PRECOMPILED_MODULES_PATH = envDir;
    try {
      const thrown = thrownBy(() => runPlugin(tmp));
      expect(thrown?.message).toContain(
        `ExpoModulesCoreHeaders.xcframework is missing under ${coreDir}`
      );
      expect(thrown.message).toContain('Unset EXPO_PRECOMPILED_MODULES_PATH');
      expect(thrown.message).not.toContain('Info.plist');
      expect(emitDirectPackage).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) {
        delete process.env.EXPO_PRECOMPILED_MODULES_PATH;
      } else {
        process.env.EXPO_PRECOMPILED_MODULES_PATH = previous;
      }
    }
  });

  it('fails when a direct module exists and the ExpoModulesCore headers are missing', () => {
    const previous = process.env.EXPO_PRECOMPILED_MODULES_PATH;
    process.env.EXPO_PRECOMPILED_MODULES_PATH = '/precompiled';
    try {
      const { thrown } = sync({
        frameworks: { ExpoModulesCore: 'bundled' },
        headers: { ExpoModulesCore: null },
      });
      expect(thrown?.message).toContain('ExpoModulesCoreHeaders.xcframework');
      const { headersXCFrameworkSearchPaths } = jest.requireActual('../flavored-frameworks');
      const searched = headersXCFrameworkSearchPaths({
        packageName: 'expo-modules-core',
        moduleRoot: null,
        productName: 'ExpoModulesCore',
      });
      expect(searched.length).toBeGreaterThan(0);
      for (const candidate of searched) expect(thrown.message).toContain(candidate);
      expect(thrown.message).toContain(
        'From the Expo repository root, run `node tools/bin/expotools.js prebuild expo-modules-core`'
      );
      expect(thrown.message).toContain(rerunSpmUpdate);
      expect(emitDirectPackage).not.toHaveBeenCalled();
    } finally {
      if (previous === undefined) {
        delete process.env.EXPO_PRECOMPILED_MODULES_PATH;
      } else {
        process.env.EXPO_PRECOMPILED_MODULES_PATH = previous;
      }
    }
  });

  it('looks for no headers when no direct module is emitted', () => {
    resolveHeadersXCFrameworkWithSource.mockClear();
    const { thrown } = sync({ frameworks: { ExpoModulesCore: 'env', ExpoFont: 'env' } });
    expect(thrown).toBeNull();
    expect(resolveHeadersXCFrameworkWithSource).not.toHaveBeenCalled();
  });

  describe('for a direct module depending only on the ExpoModulesWorklets headers', () => {
    const workletsManifest = JSON.stringify({
      name: 'expo-haptics',
      dependencies: [{ fileSystem: [{ identity: 'expomodulesworkletsheaders' }] }],
      products: [
        { name: 'ExpoHaptics', type: { library: ['automatic'] }, targets: ['ExpoHaptics'] },
      ],
      targets: [
        {
          name: 'ExpoHaptics',
          type: 'regular',
          path: 'ios',
          dependencies: [
            { product: ['ExpoModulesWorkletsHeaders', 'ExpoModulesWorkletsHeaders', null, null] },
          ],
        },
      ],
    });
    /** The ExpoModulesWorklets binary comes from where ExpoModulesCore does unless `frameworks` says. */
    const syncWorklets = (frameworks, headers) =>
      sync({
        frameworks: { ExpoModulesWorklets: frameworks.ExpoModulesCore, ...frameworks },
        headers,
        manifest: workletsManifest,
      });

    it('hands it the ExpoModulesWorklets headers and the ExpoModulesCore headers they depend on', () => {
      resolveHeadersXCFrameworkWithSource.mockClear();
      const { thrown, jsiHeadersPkgPath } = syncWorklets(
        { ExpoModulesCore: 'env' },
        { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env' }
      );
      expect(thrown).toBeNull();
      expect(emitDirectPackage).toHaveBeenCalledWith(
        expect.objectContaining({
          headersXCFrameworks: {
            ExpoModulesCoreHeaders: '/abs/ExpoModulesCoreHeaders.xcframework',
            ExpoModulesWorkletsHeaders: '/abs/ExpoModulesWorkletsHeaders.xcframework',
          },
          jsiHeadersPkgPath,
        })
      );
      const lookups = resolveHeadersXCFrameworkWithSource.mock.calls.map(([lookup]) => lookup);
      const coreLookup = lookups.find((lookup) => lookup.productName === 'ExpoModulesCore');
      expect(lookups.find((lookup) => lookup.productName === 'ExpoModulesWorklets')).toEqual({
        ...coreLookup,
        productName: 'ExpoModulesWorklets',
      });
    });

    it('fails naming the ExpoModulesWorklets headers when they are missing everywhere', () => {
      const { thrown } = syncWorklets(
        { ExpoModulesCore: 'bundled' },
        { ExpoModulesCore: 'bundled', ExpoModulesWorklets: null }
      );
      expect(thrown?.message).toContain(
        'Expo modules built from their own Package.swift compile against ExpoModulesWorkletsHeaders.xcframework, which was not found'
      );
      expect(thrown.message).toContain('prebuild expo-modules-core');
      expect(thrown.message).toContain(rerunSpmUpdate);
      expect(emitDirectPackage).not.toHaveBeenCalled();
    });

    it('fails naming the ExpoModulesWorklets headers when the local ExpoModulesWorklets build has none', () => {
      const { thrown } = syncWorklets(
        { ExpoModulesCore: 'monorepo' },
        { ExpoModulesCore: 'monorepo', ExpoModulesWorklets: 'bundled' }
      );
      expect(thrown?.message).toContain(
        `ExpoModulesWorkletsHeaders.xcframework is missing under ${sourceAt('monorepo', 'ExpoModulesWorklets').dir}, where ExpoModulesWorklets comes from`
      );
      expect(emitDirectPackage).not.toHaveBeenCalled();
    });

    it('fails when the ExpoModulesWorklets headers come from another place than the ExpoModulesWorklets binary they belong to', () => {
      const { thrown } = syncWorklets(
        { ExpoModulesCore: 'bundled' },
        { ExpoModulesCore: 'bundled', ExpoModulesWorklets: 'env' }
      );
      expect(thrown?.message).toContain(
        'ExpoModulesWorkletsHeaders.xcframework (expo-modules-core) comes from'
      );
      expect(emitDirectPackage).not.toHaveBeenCalled();
    });

    it('fails when the ExpoModulesWorklets headers come from another place than the ExpoModulesWorklets binary', () => {
      const { thrown } = syncWorklets(
        { ExpoModulesCore: 'env', ExpoModulesWorklets: 'bundled' },
        { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env' }
      );
      expect(thrown?.message).toContain(
        `ExpoModulesWorkletsHeaders.xcframework (expo-modules-core) comes from EXPO_PRECOMPILED_MODULES_PATH (${sourceAt('env', 'ExpoModulesWorklets').dir}), but ExpoModulesWorklets comes from its npm package (${sourceAt('bundled', 'ExpoModulesWorklets').dir}).`
      );
      expect(thrown.message).toContain(rerunSpmUpdate);
      expect(emitDirectPackage).not.toHaveBeenCalled();
    });

    const syncWorkletsBuildingFromSource = (buildFromSource) => {
      hasPrecompiledArtifact.mockImplementation(
        ({ frameworkName }) => frameworkName !== 'ExpoHaptics'
      );
      return sync({
        frameworks: { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env' },
        headers: { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env' },
        manifest: workletsManifest,
        mixed: ['ExpoModulesWorklets'],
        buildFromSource,
      });
    };

    it('links ExpoModulesWorklets precompiled when a buildFromSource pattern matches it', () => {
      const { thrown, result } = syncWorkletsBuildingFromSource(['.*']);
      expect(thrown).toBeNull();
      expect(result.flavoredFrameworks.map((f) => f.frameworkName)).toContain(
        'ExpoModulesWorklets'
      );
      expect(emitDirectPackage).toHaveBeenCalledWith(
        expect.objectContaining({
          headersXCFrameworks: {
            ExpoModulesCoreHeaders: '/abs/ExpoModulesCoreHeaders.xcframework',
            ExpoModulesWorkletsHeaders: '/abs/ExpoModulesWorkletsHeaders.xcframework',
          },
        })
      );
    });

    it('fails naming the cause when buildFromSource names ExpoModulesWorklets exactly', () => {
      const { thrown } = syncWorkletsBuildingFromSource(['ExpoModulesWorklets']);
      expect(thrown?.message).toContain(
        'but no precompiled ExpoModulesWorklets (expo-modules-core) is linked'
      );
      expect(thrown.message).toContain(
        'a buildFromSource entry names ExpoModulesWorklets or expo-modules-core exactly'
      );
      expect(thrown.message).not.toContain('not autolinked');
      expect(emitDirectPackage).not.toHaveBeenCalled();
    });

    it('fails when ExpoModulesWorklets is not linked precompiled', () => {
      const { thrown } = sync({
        frameworks: { ExpoModulesCore: 'env' },
        headers: { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env' },
        manifest: workletsManifest,
      });
      expect(thrown?.message).toContain(
        'compile against ExpoModulesWorkletsHeaders.xcframework, but no precompiled ExpoModulesWorklets (expo-modules-core) is linked'
      );
      expect(thrown.message).toContain('prebuild expo-modules-core');
      expect(thrown.message).toContain(rerunSpmUpdate);
      expect(emitDirectPackage).not.toHaveBeenCalled();
    });
  });

  describe.each([
    ['EASClient', ['ExpoModulesCore']],
    ['EXUpdatesInterface', ['ExpoModulesCore']],
    ['EXManifests', ['ExpoModulesCore']],
    ['ExpoStructuredHeaders', []],
    ['ExpoMediaSession', ['ExpoModulesCore']],
  ])('for a direct module depending only on the %s headers', (productName, dependedProducts) => {
    const standIn = `${productName}Headers`;
    const manifest = JSON.stringify({
      name: 'expo-haptics',
      dependencies: [{ fileSystem: [{ identity: standIn.toLowerCase() }] }],
      products: [
        { name: 'ExpoHaptics', type: { library: ['automatic'] }, targets: ['ExpoHaptics'] },
      ],
      targets: [
        {
          name: 'ExpoHaptics',
          type: 'regular',
          path: 'ios',
          dependencies: [{ product: [standIn, standIn, null, null] }],
        },
      ],
    });

    it('hands it its headers and the headers they depend on, looked up in its package', () => {
      resolveHeadersXCFrameworkWithSource.mockClear();
      const { thrown } = sync({
        frameworks: { ExpoModulesCore: 'env', [productName]: 'env' },
        headers: { ExpoModulesCore: 'env', [productName]: 'env' },
        manifest,
      });
      expect(thrown).toBeNull();
      expect(emitDirectPackage).toHaveBeenCalledWith(
        expect.objectContaining({
          headersXCFrameworks: Object.fromEntries(
            [...dependedProducts, productName].map((name) => [
              `${name}Headers`,
              `/abs/${name}Headers.xcframework`,
            ])
          ),
        })
      );
      const lookups = resolveHeadersXCFrameworkWithSource.mock.calls.map(([lookup]) => lookup);
      expect(lookups.find((lookup) => lookup.productName === productName)).toEqual(
        expect.objectContaining({
          packageName: packageOf[productName],
          moduleRoot: expect.stringMatching(new RegExp(`[/\\\\]${packageOf[productName]}$`)),
          productName,
        })
      );
    });
  });

  describe('for a direct module depending only on the ExpoUI headers', () => {
    const uiManifest = JSON.stringify({
      name: 'expo-haptics',
      dependencies: [{ fileSystem: [{ identity: 'expouiheaders' }] }],
      products: [
        { name: 'ExpoHaptics', type: { library: ['automatic'] }, targets: ['ExpoHaptics'] },
      ],
      targets: [
        {
          name: 'ExpoHaptics',
          type: 'regular',
          path: 'ios',
          dependencies: [{ product: ['ExpoUIHeaders', 'ExpoUIHeaders', null, null] }],
        },
      ],
    });
    const allHeaders = {
      ExpoModulesCoreHeaders: '/abs/ExpoModulesCoreHeaders.xcframework',
      ExpoModulesWorkletsHeaders: '/abs/ExpoModulesWorkletsHeaders.xcframework',
      ExpoUIHeaders: '/abs/ExpoUIHeaders.xcframework',
    };
    /** Every binary comes from where ExpoModulesCore does unless `frameworks` says. */
    const syncUI = (frameworks, headers) =>
      sync({
        frameworks: {
          ExpoModulesWorklets: frameworks.ExpoModulesCore,
          ExpoUI: frameworks.ExpoModulesCore,
          ...frameworks,
        },
        headers,
        manifest: uiManifest,
      });

    it('hands it the ExpoUI headers and the ExpoModulesCore and ExpoModulesWorklets headers they depend on', () => {
      resolveHeadersXCFrameworkWithSource.mockClear();
      const { thrown, jsiHeadersPkgPath } = syncUI(
        { ExpoModulesCore: 'env' },
        { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env', ExpoUI: 'env' }
      );
      expect(thrown).toBeNull();
      expect(emitDirectPackage).toHaveBeenCalledWith(
        expect.objectContaining({ headersXCFrameworks: allHeaders, jsiHeadersPkgPath })
      );
      const lookups = resolveHeadersXCFrameworkWithSource.mock.calls.map(([lookup]) => lookup);
      const coreLookup = lookups.find((lookup) => lookup.productName === 'ExpoModulesCore');
      expect(lookups.find((lookup) => lookup.productName === 'ExpoUI')).toEqual({
        ...coreLookup,
        packageName: '@expo/ui',
        moduleRoot: expect.stringMatching(/[/\\]@expo[/\\]ui$/),
        productName: 'ExpoUI',
      });
    });

    it('fails naming the ExpoUI headers when they are missing everywhere', () => {
      const { thrown } = syncUI(
        { ExpoModulesCore: 'bundled' },
        { ExpoModulesCore: 'bundled', ExpoModulesWorklets: 'bundled', ExpoUI: null }
      );
      expect(thrown?.message).toContain(
        'Expo modules built from their own Package.swift compile against ExpoUIHeaders.xcframework, which was not found'
      );
      expect(thrown.message).toContain('prebuild @expo/ui');
      expect(thrown.message).toContain(rerunSpmUpdate);
      expect(emitDirectPackage).not.toHaveBeenCalled();
    });

    it.each(['monorepo', 'env'])(
      'fails naming @expo/ui when the local ExpoUI build from %s has no headers',
      (kind) => {
        const { thrown } = syncUI(
          { ExpoModulesCore: kind },
          { ExpoModulesCore: kind, ExpoModulesWorklets: kind, ExpoUI: 'bundled' }
        );
        expect(thrown?.message).toContain(
          `ExpoUIHeaders.xcframework is missing under ${sourceAt(kind, 'ExpoUI').dir}, where ExpoUI comes from`
        );
        expect(thrown.message).toContain(
          kind === 'env' ? 'a complete prebuild of @expo/ui' : 'prebuild @expo/ui`'
        );
        expect(thrown.message).not.toContain('expo-modules-jsi');
        expect(emitDirectPackage).not.toHaveBeenCalled();
      }
    );

    it('fails when the ExpoUI headers come from another place than the ExpoUI binary', () => {
      const { thrown } = syncUI(
        { ExpoModulesCore: 'env', ExpoUI: 'bundled' },
        { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env', ExpoUI: 'env' }
      );
      expect(thrown?.message).toContain(
        `ExpoUIHeaders.xcframework (@expo/ui) comes from EXPO_PRECOMPILED_MODULES_PATH (${sourceAt('env', 'ExpoUI').dir}), but ExpoUI comes from its npm package (${sourceAt('bundled', 'ExpoUI').dir}).`
      );
      expect(thrown.message).toContain(rerunSpmUpdate);
      expect(emitDirectPackage).not.toHaveBeenCalled();
    });

    const expoUIManifest = JSON.stringify({
      name: 'expo-ui',
      dependencies: [
        { fileSystem: [{ identity: 'expomodulescoreheaders' }] },
        { fileSystem: [{ identity: 'expomodulesworkletsheaders' }] },
      ],
      products: [{ name: 'ExpoUI', type: { library: ['automatic'] }, targets: ['ExpoUI'] }],
      targets: [
        {
          name: 'ExpoUI',
          type: 'regular',
          path: 'ios',
          dependencies: [
            { product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null] },
            { product: ['ExpoModulesWorkletsHeaders', 'ExpoModulesWorkletsHeaders', null, null] },
          ],
        },
      ],
    });
    /** @expo/ui with its checked-in manifest, and expo-haptics built from `manifest`. */
    const syncUIBuildingFromSource = (buildFromSource, manifest = uiManifest) => {
      hasPrecompiledArtifact.mockImplementation(
        ({ frameworkName }) => frameworkName !== 'ExpoHaptics'
      );
      return sync({
        frameworks: { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env', ExpoUI: 'env' },
        headers: { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env', ExpoUI: 'env' },
        manifest,
        mixed: ['ExpoModulesWorklets'],
        ownManifests: { ExpoUI: expoUIManifest },
        buildFromSource,
      });
    };
    const expoUIEmission = {
      packageName: '@expo/ui',
      moduleRoot: expect.stringMatching(/[/\\]@expo[/\\]ui$/),
    };

    it('links ExpoUI precompiled when a buildFromSource pattern matches it and a direct module needs its headers', () => {
      const { thrown, result } = syncUIBuildingFromSource(['.*']);
      expect(thrown).toBeNull();
      expect(result.flavoredFrameworks.map((f) => f.frameworkName)).toContain('ExpoUI');
      expect(emitDirectPackage).toHaveBeenCalledWith(
        expect.objectContaining({ packageName: 'expo-haptics', headersXCFrameworks: allHeaders })
      );
      expect(emitDirectPackage).not.toHaveBeenCalledWith(expect.objectContaining(expoUIEmission));
    });

    it('discards the ExpoUI package built from source when a later round links ExpoUI precompiled', () => {
      const { thrown, result } = syncUIBuildingFromSource(['@expo/.*', 'ExpoHaptics']);
      expect(thrown).toBeNull();
      expect(emitDirectPackage).toHaveBeenCalledWith(expect.objectContaining(expoUIEmission));
      expect(result.flavoredFrameworks.map((f) => f.frameworkName)).toContain('ExpoUI');
      expect(result.packageDependencies.map((dep) => dep.name)).toEqual(['ExpoHaptics']);
    });

    it.each([['.*'], ['Expo.*'], ['@expo/.*']])(
      'builds ExpoUI from its own manifest when %s matches it and no direct module needs its headers',
      (pattern) => {
        const { thrown, result } = syncUIBuildingFromSource(
          [pattern],
          dumpedManifest('expo-haptics', 'ExpoHaptics', { onCoreHeaders: true })
        );
        expect(thrown).toBeNull();
        expect(result.flavoredFrameworks.map((f) => f.frameworkName)).not.toContain('ExpoUI');
        expect(emitDirectPackage).toHaveBeenCalledWith(
          expect.objectContaining({
            ...expoUIEmission,
            headersXCFrameworks: {
              ExpoModulesCoreHeaders: '/abs/ExpoModulesCoreHeaders.xcframework',
              ExpoModulesWorkletsHeaders: '/abs/ExpoModulesWorkletsHeaders.xcframework',
            },
          })
        );
      }
    );

    it('fails naming the cause when buildFromSource names ExpoUI exactly', () => {
      const { thrown } = syncUIBuildingFromSource(['ExpoUI']);
      expect(thrown?.message).toContain('but no precompiled ExpoUI (@expo/ui) is linked');
      expect(thrown.message).toContain('a buildFromSource entry names ExpoUI or @expo/ui exactly');
      expect(emitDirectPackage).not.toHaveBeenCalledWith(
        expect.objectContaining({ packageName: 'expo-haptics' })
      );
    });

    it('fails when ExpoUI is not linked precompiled', () => {
      const { thrown } = sync({
        frameworks: { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env' },
        headers: { ExpoModulesCore: 'env', ExpoModulesWorklets: 'env', ExpoUI: 'env' },
        manifest: uiManifest,
      });
      expect(thrown?.message).toContain(
        'compile against ExpoUIHeaders.xcframework, but no precompiled ExpoUI (@expo/ui) is linked'
      );
      expect(thrown.message).toContain('prebuild @expo/ui');
      expect(emitDirectPackage).not.toHaveBeenCalled();
    });
  });
});

describe.each([
  ['a checked-in manifest', 'ExpoDual'],
  ['a checked-in manifest', 'ExpoDualExtras'],
  ['pure-Swift sources', 'ExpoDual'],
  ['pure-Swift sources', 'ExpoDualExtras'],
])('a two-pod module with %s whose only precompiled pod is %s', (kind, precompiledPod) => {
  const sourcePod = precompiledPod === 'ExpoDual' ? 'ExpoDualExtras' : 'ExpoDual';
  const logs = captureConsole();
  let outDir;
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-plugin-partial-');
    outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const dual = path.join(tmp, 'expo-dual');
    const dualPodspecDir = pureSwiftModule(dual, 'ExpoDual', spec());
    fs.writeFileSync(path.join(dualPodspecDir, 'ExpoDualExtras.podspec'), spec());
    if (kind === 'a checked-in manifest') {
      fs.writeFileSync(path.join(dual, 'Package.swift'), '// swift-tools-version: 6.0\n');
      runDumpPackage.mockReturnValue(
        JSON.stringify({
          name: 'ExpoDual',
          products: [{ name: 'ExpoDual', type: { library: ['automatic'] }, targets: ['ExpoDual'] }],
          targets: [{ name: 'ExpoDual', type: 'regular', path: 'ios', dependencies: [] }],
        })
      );
    }
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      ['ExpoModulesCore', precompiledPod].includes(frameworkName)
        ? { id: frameworkName, frameworkName }
        : null
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        [
          'expo-dual',
          [
            ['ExpoDual', dualPodspecDir],
            ['ExpoDualExtras', dualPodspecDir],
          ],
        ],
      ])
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('fails the sync for the pod that is not precompiled, naming the one that is', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        reason: 'partially-precompiled',
        podName: sourcePod,
        packageName: 'expo-dual',
        precompiledSiblings: [precompiledPod],
      }),
    ]);
    expect(printed(logs.error)).toContain(`error: Expo module "expo-dual" (pod ${sourcePod})`);
  });

  it('emits no source package for the module, so the precompiled pod is linked once', () => {
    expect(fs.existsSync(path.join(outDir, 'expo', 'expo-source', 'ExpoDual'))).toBe(false);
  });
});

describe('a partially precompiled module', () => {
  const logs = captureConsole({ each: true });

  afterEach(restoreModuleMocks);

  function syncPartialModule({ sources, pods, precompiled }) {
    const tmp = makeTempDir('expo-spm-plugin-partial-');
    const outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const moduleRoot = path.join(tmp, 'expo-dual');
    const podspecDir = pureSwiftModule(moduleRoot, pods[0], spec());
    for (const podName of pods.slice(1)) {
      fs.writeFileSync(path.join(podspecDir, `${podName}.podspec`), spec());
    }
    if (sources !== 'swift') {
      fs.writeFileSync(path.join(podspecDir, 'B.m'), '// objc\n');
    }
    if (sources === 'mixed with a manifest') {
      fs.writeFileSync(path.join(moduleRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
      runDumpPackage.mockReturnValue(
        JSON.stringify({
          name: 'ExpoDual',
          products: [{ name: 'ExpoDual', type: { library: ['automatic'] }, targets: ['ExpoDual'] }],
          targets: [{ name: 'ExpoDual', type: 'regular', path: 'ios', dependencies: [] }],
        })
      );
    }
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      ['ExpoModulesCore', ...precompiled].includes(frameworkName)
        ? { id: frameworkName, frameworkName }
        : null
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-dual', pods.map((podName) => [podName, podspecDir])]])
    );
    const thrown = thrownBy(() => runPlugin(tmp));
    const sourceDir = path.join(outDir, 'expo', 'expo-source');
    return {
      thrown,
      report: printed(logs.error),
      moduleRoot,
      sourcePackages: fs.existsSync(sourceDir) ? fs.readdirSync(sourceDir) : [],
    };
  }

  it('is refused when a checked-in manifest covers mixed-language sources', () => {
    const { thrown, sourcePackages } = syncPartialModule({
      sources: 'mixed with a manifest',
      pods: ['ExpoDual', 'ExpoDualExtras'],
      precompiled: ['ExpoDual'],
    });
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({ reason: 'partially-precompiled', podName: 'ExpoDualExtras' }),
    ]);
    expect(sourcePackages).toEqual([]);
  });

  it('keeps the mixed-language report when it has no manifest, since it is never built from source', () => {
    const { thrown, sourcePackages } = syncPartialModule({
      sources: 'mixed',
      pods: ['ExpoDual', 'ExpoDualExtras'],
      precompiled: ['ExpoDual'],
    });
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({ reason: 'mixed-no-manifest', podName: 'ExpoDualExtras' }),
    ]);
    expect(sourcePackages).toEqual([]);
  });

  it('reports every pod that is not precompiled', () => {
    const { thrown } = syncPartialModule({
      sources: 'swift',
      pods: ['ExpoDual', 'ExpoDualExtras', 'ExpoDualKit', 'ExpoDualUI'],
      precompiled: ['ExpoDual', 'ExpoDualKit'],
    });
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        reason: 'partially-precompiled',
        podName: 'ExpoDualExtras',
        precompiledSiblings: ['ExpoDual', 'ExpoDualKit'],
      }),
      expect.objectContaining({
        reason: 'partially-precompiled',
        podName: 'ExpoDualUI',
        precompiledSiblings: ['ExpoDual', 'ExpoDualKit'],
      }),
    ]);
  });

  it('names every directory the artifact resolver searches, in its order', () => {
    const previous = process.env.EXPO_PRECOMPILED_MODULES_PATH;
    process.env.EXPO_PRECOMPILED_MODULES_PATH = '/precompiled';
    try {
      const { report, moduleRoot } = syncPartialModule({
        sources: 'swift',
        pods: ['ExpoDual', 'ExpoDualExtras'],
        precompiled: ['ExpoDual'],
      });
      const searched = artifactBaseDirs('expo-dual', moduleRoot);
      expect(searched).toHaveLength(3);
      const positions = searched.map((dir) => report.indexOf(dir));
      expect(positions.every((position) => position >= 0)).toBe(true);
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    } finally {
      if (previous === undefined) {
        delete process.env.EXPO_PRECOMPILED_MODULES_PATH;
      } else {
        process.env.EXPO_PRECOMPILED_MODULES_PATH = previous;
      }
    }
  });
});

describe('a partially precompiled module whose precompiled product is not named after its pod', () => {
  const logs = captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-plugin-partial-product-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const skia = path.join(tmp, 'react-native-skia');
    const podspecDir = pureSwiftModule(skia, 'RNSkiaPod', spec());
    fs.writeFileSync(path.join(podspecDir, 'RNSkiaExtras.podspec'), spec());
    prebuiltMetadata.mockReturnValue({ RNSkiaPod: metadataEntry(skia, 'RNSkia') });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      ['ExpoModulesCore', 'RNSkia'].includes(frameworkName)
        ? { id: frameworkName, frameworkName }
        : null
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        [
          'react-native-skia',
          [
            ['RNSkiaPod', podspecDir],
            ['RNSkiaExtras', podspecDir],
          ],
        ],
      ])
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('names the artifacts pass 1 looked up, under the product name', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    const report = printed(logs.error);
    expect(report).toContain('— RNSkia.xcframework or RNSkia.tar.gz, under');
    expect(report).not.toContain('RNSkiaPod.xcframework');
    expect(report).toContain('its sibling pod RNSkiaPod does');
  });
});

// React Native hands the plugin its own autolinking data (`context.autolinking`,
// the raw autolinking.json). Its `root` is where Node resolves the package from
// the app — a resolved answer to the question the filesystem walk guesses at.
describe('the module root React Native autolinked', () => {
  captureConsole();
  let roots;
  let podspecDirs;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-autolinked-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    roots = {
      documented: path.join(tmp, 'node_modules', 'expo-documented'),
      documentedElsewhere: path.join(tmp, 'other', 'expo-documented'),
      autolinked: path.join(tmp, 'node_modules', 'expo-autolinked'),
      fallback: path.join(tmp, 'expo-fallback'),
      gone: path.join(tmp, 'gone'),
    };
    pureSwiftModule(roots.documented, 'ExpoDocumented', spec());
    pureSwiftModule(roots.documentedElsewhere, 'ExpoDocumented', spec());
    pureSwiftModule(roots.autolinked, 'ExpoAutolinked', spec());
    podspecDirs = {
      documented: podspecOnly(tmp, 'ExpoDocumented'),
      autolinked: podspecOnly(tmp, 'ExpoAutolinked'),
      fallback: pureSwiftModule(roots.fallback, 'ExpoFallback', spec()),
    };

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-documented', [['ExpoDocumented', podspecDirs.documented]]],
        ['expo-autolinked', [['ExpoAutolinked', podspecDirs.autolinked]]],
        ['expo-fallback', [['ExpoFallback', podspecDirs.fallback]]],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoDocumented: metadataEntry(roots.documented, 'ExpoDocumented'),
    });
    resolveFlavoredFramework.mockClear();
    findModuleRoot.mockClear();
    providerWrittenTo(path.join(tmp, 'out'));
    runPlugin(tmp, {
      autolinking: {
        dependencies: {
          'expo-documented': { root: roots.documentedElsewhere },
          'expo-autolinked': { root: roots.autolinked },
          'expo-fallback': { root: roots.gone },
        },
      },
    });
  });

  afterAll(restoreModuleMocks);

  it('keeps the documented root when the document and autolinking disagree', () => {
    expect(resolvedFor('expo-documented')).toMatchObject({ moduleRoot: roots.documented });
  });

  it('takes the autolinked root for a module the document does not cover', () => {
    expect(resolvedFor('expo-autolinked')).toMatchObject({ moduleRoot: roots.autolinked });
    expect(findModuleRoot).not.toHaveBeenCalledWith(podspecDirs.autolinked);
  });

  it('walks the filesystem when the autolinked root is not on disk', () => {
    expect(resolvedFor('expo-fallback')).toMatchObject({ moduleRoot: roots.fallback });
    expect(findModuleRoot).toHaveBeenCalledWith(podspecDirs.fallback);
  });
});

// React Native passes `autolinkingData ?? {}`, so an empty object is a value of
// the contract, not a broken call.
describe('a sync React Native passes no autolinking data for', () => {
  captureConsole();
  let root;
  let podspecDir;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-no-autolinking-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    root = path.join(tmp, 'node_modules', 'expo-walked');
    podspecDir = pureSwiftModule(root, 'ExpoWalked', spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-walked', [['ExpoWalked', podspecDir]]]])
    );
    resolveFlavoredFramework.mockClear();
    findModuleRoot.mockClear();
    providerWrittenTo(path.join(tmp, 'out'));
    runPlugin(tmp, { autolinking: {} });
  });

  afterAll(restoreModuleMocks);

  it('resolves every module root by walking the filesystem', () => {
    expect(resolvedFor('expo-walked')).toMatchObject({ moduleRoot: root });
    expect(findModuleRoot).toHaveBeenCalledWith(podspecDir);
  });
});

// Two real copies of one package: the plugin builds the documented one while the
// app's JavaScript imports the autolinked one.
describe('a module installed twice', () => {
  const logs = captureConsole();
  let roots;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-two-copies-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    roots = {
      linked: path.join(tmp, 'node_modules', 'expo-linked'),
      linkedThrough: path.join(tmp, 'links', 'expo-linked'),
      duplicated: path.join(tmp, 'node_modules', 'expo-duplicated'),
      duplicatedCopy: path.join(tmp, 'node_modules', 'some-lib', 'node_modules', 'expo-duplicated'),
    };
    const podspecDirs = {
      linked: pureSwiftModule(roots.linked, 'ExpoLinked', spec()),
      duplicated: pureSwiftModule(roots.duplicated, 'ExpoDuplicated', spec()),
    };
    pureSwiftModule(roots.duplicatedCopy, 'ExpoDuplicated', spec());
    fs.mkdirSync(path.join(tmp, 'links'), { recursive: true });
    fs.symlinkSync(roots.linked, roots.linkedThrough, 'dir');

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-linked', [['ExpoLinked', podspecDirs.linked]]],
        ['expo-duplicated', [['ExpoDuplicated', podspecDirs.duplicated]]],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoLinked: metadataEntry(roots.linked, 'ExpoLinked'),
      ExpoDuplicated: metadataEntry(roots.duplicated, 'ExpoDuplicated'),
    });
    providerWrittenTo(path.join(tmp, 'out'));
    runPlugin(tmp, {
      autolinking: {
        dependencies: {
          'expo-linked': { root: roots.linkedThrough },
          'expo-duplicated': { root: roots.duplicatedCopy },
        },
      },
    });
  });

  afterAll(restoreModuleMocks);

  // The module root is resolved once per pass; the warning belongs to the module.
  it('warns once, naming both directories', () => {
    expect(printed(logs.warn).match(/warning: Expo module "expo-duplicated"/g)).toHaveLength(1);
    expect(printed(logs.warn)).toContain(roots.duplicated);
    expect(printed(logs.warn)).toContain(roots.duplicatedCopy);
  });

  it('says nothing about a root reached through a symlink', () => {
    expect(printed(logs.warn)).not.toContain('expo-linked');
  });
});

// The plugin resolves a module root per POD, so a package whose second pod
// documents a second copy is built from that copy even when its first pod
// agrees with the root the app imports.
describe('a module whose pods document two different copies', () => {
  const logs = captureConsole();
  let roots;
  let thrown;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-pod-copies-'));
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    roots = {
      multi: path.join(tmp, 'node_modules', 'expo-multi'),
      multiCopy: path.join(tmp, 'node_modules', 'some-lib', 'node_modules', 'expo-multi'),
    };
    const podspecDir = pureSwiftModule(roots.multi, 'ExpoMultiA', spec());
    fs.writeFileSync(path.join(podspecDir, 'ExpoMultiB.podspec'), spec());
    pureSwiftModule(roots.multiCopy, 'ExpoMultiB', spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        [
          'expo-multi',
          [
            ['ExpoMultiA', podspecDir],
            ['ExpoMultiB', podspecDir],
          ],
        ],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoMultiA: metadataEntry(roots.multi, 'ExpoMultiA'),
      ExpoMultiB: metadataEntry(roots.multiCopy, 'ExpoMultiB'),
    });
    providerWrittenTo(path.join(tmp, 'out'));
    thrown = thrownBy(() =>
      runPlugin(tmp, { autolinking: { dependencies: { 'expo-multi': { root: roots.multi } } } })
    );
  });

  afterAll(restoreModuleMocks);

  // The first pod agrees with the autolinked root; only the second one does not.
  it('warns about the copy its second pod builds from', () => {
    expect(printed(logs.warn)).toContain('Expo module "expo-multi" is installed twice');
    expect(printed(logs.warn).match(/is installed twice/g)).toHaveLength(1);
    expect(printed(logs.warn)).toContain(roots.multiCopy);
  });

  it('fails the sync on the second pod, which nothing emits', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported.map((u) => u.podName)).toEqual(['ExpoMultiB']);
  });
});

// `extraPods` in the app config lands in Podfile.properties.json. The plugin reads
// that file through the autolinking CLI but installs nothing from it, so it names
// the pods and builds on.
describe('the extra CocoaPods dependencies an app declares', () => {
  const logs = captureConsole({ each: true });
  let outDir;

  const run = (extraDependencies) => {
    const tmp = makeTempDir('expo-spm-extra-pods-');
    outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const podspecDir = pureSwiftModule(path.join(tmp, 'expo-extra'), 'ExpoExtra', spec());
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-extra', [['ExpoExtra', podspecDir]]]], extraDependencies)
    );
    providerWrittenTo(outDir);
    return runPlugin(tmp, { autolinking: {} });
  };

  afterEach(restoreModuleMocks);

  // A pod the plugin cannot install is not a reason to fail the sync: a warning
  // reports it, and every package the plugin can emit is still emitted.
  it('warns about each pod, and emits its packages anyway', () => {
    expect(() =>
      run([
        { name: 'MyLocalPod', path: '../vendor/MyLocalPod' },
        { name: 'Firebase', git: 'https://github.com/firebase/firebase-ios-sdk.git' },
      ])
    ).not.toThrow();

    const report = printed(logs.warn);
    expect(report).toContain('MyLocalPod');
    expect(report).toContain('Firebase');
    expect(report).toContain('Podfile.properties.json');
    expect(
      fs.existsSync(path.join(outDir, 'expo', 'expo-source', 'ExpoExtra', 'Package.swift'))
    ).toBe(true);
  });

  it('says nothing when the app declares no extra pods', () => {
    run([]);

    expect(printed(logs.warn)).not.toContain('Podfile.properties.json');
  });
});

describe('the Swift packages an app declares', () => {
  captureConsole({ each: true });
  const COLLECTIONS = 'https://github.com/apple/swift-collections.git';
  const collections = { url: COLLECTIONS, version: '1.1.4', products: ['Collections'] };

  /**
   * @param outputDir and `codegenAt` are relative to the app's temporary directory.
   * @param directLocalPackages the `localPackages` that the emitter of a direct module reports,
   *   or null for no direct module.
   * @param directManifest the dumped manifest of a direct module that the real emitter links,
   *   depending on the RNWorkletsHeaders placeholder, or null for none.
   * @param generatedPackages the folders React Native generated under `<outputDir>/packages`, or
   *   null when it generated none.
   * @param outputEntries the entries in `<outputDir>`, by path relative to it such as
   *   `libs/RNScreens`: a `'folder'`, a `'file'`, a `'link'` to a package folder, or a
   *   `'dangling link'`.
   * @param patchedRepository the name of a repository whose Package.swift ExpoExtra's
   *   spm.config.json patches, or null for none.
   */
  const runWithProperty = (
    propertyValue,
    {
      react = null,
      outputDir = 'out',
      codegenAt = null,
      withJsi = false,
      directLocalPackages = null,
      directManifest = null,
      generatedPackages = null,
      outputEntries = {},
      patchedRepository = null,
    } = {}
  ) => {
    const tmp = makeTempDir('expo-spm-app-packages-');
    withPodfileProperties(tmp, { 'apple.swiftPackages': propertyValue });
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const podspecDir = pureSwiftModule(path.join(tmp, 'expo-extra'), 'ExpoExtra', spec());
    if (patchedRepository != null) {
      const url = makeGitRepo(makeTempDir('expo-spm-remote-'), patchedRepository, '1.0.0', {
        'Package.swift': 'exclude: ["tools"]\n',
      });
      const patched = {
        url,
        productName: 'Patched',
        version: { exact: '1.0.0' },
        manifestPatches: [{ find: '"tools"', replace: '' }],
      };
      writeSpmConfig(path.join(tmp, 'expo-extra'), {
        products: [{ name: 'ExpoExtra', spmPackages: [patched] }],
      });
    }
    const modules = [coreAt(core), ['expo-extra', [['ExpoExtra', podspecDir]]]];
    if (withJsi) {
      const jsi = pureSwiftModule(path.join(tmp, 'expo-modules-jsi'), 'ExpoModulesJSI', spec());
      modules.push(['expo-modules-jsi', [['ExpoModulesJSI', jsi]]]);
      const headersXCFramework = path.join(tmp, 'npm', 'ExpoModulesJSIHeaders.xcframework');
      fs.mkdirSync(headersXCFramework, { recursive: true });
      fs.writeFileSync(path.join(headersXCFramework, 'Info.plist'), '<plist/>');
      resolveHeadersXCFramework.mockReturnValue(headersXCFramework);
    }
    if (directLocalPackages != null) {
      const moduleRoot = path.join(tmp, 'expo-haptics');
      const haptics = pureSwiftModule(moduleRoot, 'ExpoHaptics', spec());
      fs.writeFileSync(path.join(moduleRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
      modules.push(['expo-haptics', [['ExpoHaptics', haptics]]]);
      runDumpPackage.mockReturnValue(
        dumpedManifest('expo-haptics', 'ExpoHaptics', { onCoreHeaders: true })
      );
      emitDirectPackage.mockReturnValue({
        ok: {
          packageDep: {
            name: 'expo-haptics',
            path: path.join(tmp, 'out', 'direct', 'expo-haptics'),
          },
          productDeps: [{ name: 'ExpoHaptics', package: 'expo-haptics' }],
          spmProductNames: [],
          partlyProvidedPackages: [],
          localPackages: directLocalPackages,
        },
      });
    }
    if (directManifest != null) {
      const moduleRoot = path.join(tmp, 'expo-haptics');
      const haptics = pureSwiftModule(moduleRoot, 'ExpoHaptics', spec());
      fs.writeFileSync(path.join(moduleRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
      modules.push(['expo-haptics', [['ExpoHaptics', haptics]]]);
      runDumpPackage.mockReturnValue(JSON.stringify(directManifest));
      emitDirectPackage.mockImplementation(jest.requireActual('../direct').emitDirectPackage);
      fs.mkdirSync(path.join(tmp, outputDir, 'libs', 'RNWorklets'), { recursive: true });
    }
    resolveExpoModules.mockReturnValue(modulesOf(modules));
    for (const name of generatedPackages ?? []) {
      const packageDir = path.join(tmp, outputDir, 'packages', name);
      fs.mkdirSync(packageDir, { recursive: true });
      fs.writeFileSync(path.join(packageDir, 'Package.swift'), '// swift-tools-version: 6.0\n');
    }
    for (const [relativePath, kind] of Object.entries(outputEntries)) {
      const entry = path.join(tmp, outputDir, relativePath);
      const packageDir = path.join(tmp, 'node_modules', path.basename(relativePath));
      fs.mkdirSync(path.dirname(entry), { recursive: true });
      if (kind === 'file') {
        fs.writeFileSync(entry, '');
      } else if (kind === 'folder') {
        fs.mkdirSync(entry);
      } else {
        if (kind === 'link') fs.mkdirSync(packageDir, { recursive: true });
        fs.symlinkSync(packageDir, entry);
      }
    }
    if (codegenAt != null) {
      fs.mkdirSync(path.join(tmp, codegenAt), { recursive: true });
      fs.writeFileSync(path.join(tmp, codegenAt, 'Package.swift'), '// swift-tools-version: 6.0\n');
    }
    providerWrittenTo(path.join(tmp, outputDir));
    return runPlugin(tmp, { autolinking: {}, react, outputDir: path.join(tmp, outputDir) });
  };
  const run = (swiftPackages, options) => runWithProperty(JSON.stringify(swiftPackages), options);
  const reactAt = (packageRef) => ({
    packageRef,
    products: [
      { name: 'ReactHeaders', package: 'ReactNative' },
      { name: 'ReactAppHeaders', package: 'React-GeneratedCode' },
    ],
  });

  afterEach(() => {
    emitDirectPackage.mockReset();
    runDumpPackage.mockReset();
    restoreModuleMocks();
    resolveAppTarget.mockReturnValue({
      targetName: null,
      entitlementPath: null,
      podfilePropertiesPath: null,
    });
  });

  it("links each product of a package after Expo's own", () => {
    const result = run([{ ...collections, products: ['Collections', 'DequeModule'] }]);

    expect(result.packageDependencies).toEqual([
      expect.objectContaining({ name: 'ExpoExtra' }),
      { name: 'swift-collections', url: COLLECTIONS, version: '1.1.4' },
    ]);
    expect(result.productDependencies).toEqual([
      expect.objectContaining({ name: 'ExpoExtra' }),
      { name: 'Collections', package: 'swift-collections' },
      { name: 'DequeModule', package: 'swift-collections' },
    ]);
  });

  it('names the package by the identity Swift Package Manager gives its URL', () => {
    const result = run([
      { url: 'https://github.com/acme/RePo.git', version: '1.0.0', products: ['A'] },
      { url: 'https://github.com/acme/Other.GIT/', version: '1.0.0', products: ['B'] },
    ]);

    expect(result.packageDependencies.slice(1).map((dep) => dep.name)).toEqual([
      'repo',
      'other.git',
    ]);
    expect(result.productDependencies.slice(1)).toEqual([
      { name: 'A', package: 'repo' },
      { name: 'B', package: 'other.git' },
    ]);
  });

  it('accepts only an exact SemVer version', () => {
    const withVersion = (version) => [{ ...collections, version }];
    for (const version of ['1.2.3', '1.2.3-beta.1', '1.2.3+build.5']) {
      expect(thrownBy(() => run(withVersion(version)))).toBeNull();
    }
    for (const version of ['01.2.3', '1.2.3-01', '1.2.3-beta..1']) {
      expect(thrownBy(() => run(withVersion(version)))?.message).toContain(`"${version}"`);
    }
  });

  it.each([
    ['a double quote in its url', { url: `${COLLECTIONS}"` }, '`url`'],
    ['a backslash in its url', { url: `${COLLECTIONS}\\` }, '`url`'],
    ['a newline in its url', { url: `${COLLECTIONS}\n` }, '`url`'],
    ['a double quote in a product', { products: ['Coll"ections'] }, 'product'],
    ['a control character in a product', { products: ['Collections\u0007'] }, 'product'],
    ['a url that names no package', { url: '/' }, '"/"'],
    ['a url ending in two slashes', { url: 'https://github.com/acme/repo//' }, 'repo//'],
    [
      'whitespace in its url',
      { url: 'https://127.0.0.1/Kit With Spaces.git' },
      'has the url "https://127.0.0.1/Kit With Spaces.git", which contains whitespace.',
    ],
  ])('fails the sync for an entry with %s', (_, override, detail) => {
    const thrown = thrownBy(() => run([{ ...collections, ...override }]));

    expect(thrown?.message).toContain('apple.swiftPackages');
    expect(thrown.message).toContain(detail);
  });

  it.each([
    ['null', null],
    ['a list rather than a string', [collections]],
  ])('fails the sync when the property holds %s', (_, propertyValue) => {
    const thrown = thrownBy(() => runWithProperty(propertyValue));

    expect(thrown?.message).toContain('`apple.swiftPackages`');
    expect(thrown.message).toContain('`ios.swiftPackages`');
  });

  it('fails the sync when the property is not JSON', () => {
    const thrown = thrownBy(() => runWithProperty('[{"url": '));

    expect(thrown?.message).toContain('apple.swiftPackages');
    expect(thrown.message).toContain('Podfile.properties.json');
    expect(thrown.message).toContain('`ios.swiftPackages`');
    expect(thrown.message).toContain(rerunSpmUpdate);
  });

  it.each([
    ['a version range', [{ ...collections, version: '^1.1.4' }], '"^1.1.4"'],
    ['no products', [{ ...collections, products: [] }], 'products'],
    ['an unknown key', [{ ...collections, branch: 'main' }], '"branch"'],
    ['an object instead of a list', collections, 'list'],
  ])('fails the sync for an entry with %s', (_, swiftPackages, detail) => {
    const thrown = thrownBy(() => run(swiftPackages));

    expect(thrown?.message).toContain('apple.swiftPackages');
    expect(thrown.message).toContain(detail);
    expect(thrown.message).toContain('`ios.swiftPackages`');
  });

  it.each(['https://[broken/Kit.git', 'github.com/acme/Kit.git'])(
    'fails the sync for the url %s, which is neither a URL nor a Git SSH address',
    (url) => {
      const thrown = thrownBy(() => run([{ ...collections, url }]));

      expect(thrown?.message).toContain(
        `entry 1 has the url "${url}", which is neither a URL such as "https://github.com/owner/repo.git" nor a Git SSH address such as "git@github.com:owner/repo.git".`
      );
    }
  );

  it.each([
    ['no version', undefined],
    ['a version that is a number', 1.2],
  ])('fails the sync for an entry with %s and asks for an exact version', (_, version) => {
    const thrown = thrownBy(() => run([{ ...collections, version }]));

    expect(thrown?.message).toContain(
      'entry 1 has no `version` string. React Native pins each Swift package to one exact version.'
    );
    expect(thrown.message).toContain('an exact `version` such as "1.2.3"');
  });

  it('fails the sync for a version range and asks for an exact version', () => {
    const thrown = thrownBy(() => run([{ ...collections, version: '^1.1.4' }]));

    expect(thrown?.message).toContain(
      'entry 1 has the version "^1.1.4", which is not an exact version. React Native pins each Swift package to one exact version.'
    );
    expect(thrown.message).toContain('an exact `version` such as "1.2.3"');
  });

  it('fails the sync for a package with the identity of one React Native contributes', () => {
    const thrown = thrownBy(() =>
      run(
        [
          {
            url: 'https://github.com/facebook/react-native.git',
            version: '0.89.0',
            products: ['React'],
          },
        ],
        { react: reactAt({ name: 'ReactNative', path: '/abs/react-native' }) }
      )
    );

    expect(thrown?.message).toContain('"react-native"');
    expect(thrown.message).toContain('React Native');
    expect(thrown.message).toContain('`ios.swiftPackages`');
  });

  it('fails the sync for a package with the identity of one Expo emits', () => {
    const thrown = thrownBy(() =>
      run([{ url: 'https://github.com/acme/expoextra.git', version: '1.0.0', products: ['Extra'] }])
    );

    expect(thrown?.message).toContain('"expoextra"');
    expect(thrown.message).toContain('Expo');
  });

  it('fails the sync for a package with the identity of a package an Expo module patches', () => {
    const thrown = thrownBy(() =>
      run(
        [{ url: 'https://github.com/acme/libdav1d-Xcode.git', version: '1.2.0', products: ['A'] }],
        { patchedRepository: 'libdav1d-Xcode' }
      )
    );

    expect(thrown?.message).toContain('the identity "libdav1d-xcode"');
    expect(thrown.message).toContain('the patched copy');
    expect(thrown.message).toContain('"expo-extra"');
    expect(thrown.message).toContain('`ios.swiftPackages`');
  });

  it('fails the sync for a patched package with the identity of one Expo emits', () => {
    const thrown = thrownBy(() => run([], { patchedRepository: 'ExpoExtra' }));

    expect(thrown?.message).toContain('the identity "expoextra"');
    expect(thrown.message).toContain('patched copy');
    expect(thrown.message).toContain('"expo-extra"');
    expect(thrown.message).toContain('the Expo modules use');
  });

  it('fails the sync for a patched package with the identity of a package React Native declares', () => {
    const thrown = thrownBy(() =>
      run([], { patchedRepository: 'RNScreens', outputEntries: { 'libs/RNScreens': 'link' } })
    );

    expect(thrown?.message).toContain('the identity "rnscreens"');
    expect(thrown.message).toContain('patched copy');
    expect(thrown.message).toContain('"expo-extra"');
    expect(thrown.message).toContain('React Native declares');
  });

  it("fails the sync for a package with the identity of React Native's codegen package folder", () => {
    const thrown = thrownBy(() =>
      run([{ url: 'https://github.com/acme/iOS.git', version: '1.0.0', products: ['Kit'] }], {
        react: reactAt({ name: 'ReactNative', path: '/abs/react-native' }),
        codegenAt: 'ios',
      })
    );

    expect(thrown?.message).toContain('"ios"');
    expect(thrown.message).toContain('React Native');
    expect(thrown.message).toContain('folder name');
  });

  it.each([
    ['Autolinked', '"autolinked"'],
    ['autolinking', '"autolinking"'],
  ])(
    "fails the sync for a package named like React Native's Autolinked package or its folder: %s",
    (repository, identity) => {
      const thrown = thrownBy(() =>
        run(
          [{ url: `https://github.com/acme/${repository}.git`, version: '1.0.0', products: ['A'] }],
          { outputDir: path.join('app', 'ios', 'build', 'generated', 'autolinking') }
        )
      );

      expect(thrown?.message).toContain(identity);
      expect(thrown.message).toContain('React Native');
    }
  );

  // React Native's descriptor lists no codegen products when `<outputDir>/../ios` is missing,
  // yet the library packages it generates still declare build/generated/ios.
  it.each([
    ['iOS', '"ios"'],
    ['React-GeneratedCode', '"react-generatedcode"'],
  ])(
    "fails the sync for a package named like React Native's codegen package under a custom output folder: %s",
    (repository, identity) => {
      const thrown = thrownBy(() =>
        run(
          [{ url: `https://github.com/acme/${repository}.git`, version: '1.0.0', products: ['A'] }],
          {
            react: {
              packageRef: { name: 'ReactNative', path: '/abs/react-native' },
              products: [{ name: 'ReactHeaders', package: 'ReactNative' }],
            },
            outputDir: path.join('app', 'ios', 'custom', 'autolinking'),
            codegenAt: path.join('app', 'ios', 'build', 'generated', 'ios'),
          }
        )
      );

      expect(thrown?.message).toContain(identity);
      expect(thrown.message).toContain('React Native');
    }
  );

  it('fails the sync for a package named like the ExpoModulesJSI headers package Expo emits', () => {
    const thrown = thrownBy(() =>
      run(
        [
          {
            url: 'https://github.com/acme/ExpoModulesJSIHeaders.git',
            version: '1.0.0',
            products: ['A'],
          },
        ],
        { withJsi: true }
      )
    );

    expect(thrown?.message).toContain('"expomodulesjsiheaders"');
    expect(thrown.message).toContain('Expo');
  });

  it('fails the sync for a package named like the ExpoModulesJSI headers package when every other module is precompiled', () => {
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      ['ExpoModulesCore', 'ExpoExtra'].includes(frameworkName)
        ? { id: frameworkName, frameworkName }
        : null
    );
    const thrown = thrownBy(() =>
      run(
        [
          {
            url: 'https://github.com/acme/ExpoModulesJSIHeaders.git',
            version: '1.0.0',
            products: ['A'],
          },
        ],
        { withJsi: true }
      )
    );

    expect(thrown?.message).toContain('"expomodulesjsiheaders"');
    expect(thrown.message).toContain('Expo');
  });

  it('fails the sync for a package with the identity of a folder an emitted direct module depends on', () => {
    const thrown = thrownBy(() =>
      run(
        [{ url: 'https://github.com/acme/SwiftMacrosKit.git', version: '1.0.0', products: ['A'] }],
        {
          directLocalPackages: [
            { name: 'expo-modules-macros', path: '/abs/checkouts/SwiftMacrosKit' },
          ],
        }
      )
    );

    expect(thrown?.message).toContain('"swiftmacroskit"');
    expect(thrown.message).toContain('Expo');
  });

  it.each([
    'ExpoModulesJSIHeaders',
    'ExpoModulesCoreHeaders',
    'ExpoUIHeaders',
    'RNWorkletsHeaders',
  ])(
    'links a package named like the %s package when this sync emits no such package',
    (repository) => {
      const result = run([
        { url: `https://github.com/acme/${repository}.git`, version: '1.0.0', products: ['A'] },
      ]);

      expect(result.packageDependencies.at(-1).name).toBe(repository.toLowerCase());
    }
  );

  it('fails the sync for two packages whose identities differ only in Unicode normalization', () => {
    const thrown = thrownBy(() =>
      run([
        { url: 'https://github.com/acme/Café.git', version: '1.0.0', products: ['A'] },
        { url: 'https://github.com/fork/Café.git', version: '1.0.0', products: ['B'] },
      ])
    );

    expect(thrown?.message).toContain('the identity "café"');
  });

  it('names a package by the NFC form of its identity', () => {
    const result = run([
      { url: 'https://github.com/acme/Café.git', version: '1.0.0', products: ['A'] },
    ]);

    expect(result.packageDependencies.at(-1).name).toBe('café');
    expect(result.productDependencies.at(-1)).toEqual({ name: 'A', package: 'café' });
  });

  it.each([
    ['https://github.com/acme/repo/', 'https://github.com/fork/Repo.git', 'repo'],
    ['https://github.com/fork/repo.git', 'git@github.com:acme/REPO.git', 'repo'],
    ['git@github.com:acme/repo.git', 'https://github.com/acme/Repo/', 'repo'],
    [COLLECTIONS, 'https://github.com/acme/swift-collections', 'swift-collections'],
  ])('fails the sync for %s and %s, which have one identity', (first, second, identity) => {
    const thrown = thrownBy(() =>
      run([
        { url: first, version: '1.0.0', products: ['A'] },
        { url: second, version: '1.2.0', products: ['B'] },
      ])
    );

    expect(thrown?.message).toContain(`the identity "${identity}"`);
    expect(thrown.message).toContain(first);
    expect(thrown.message).toContain(second);
    expect(thrown.message).toContain('distinct identities');
    expect(thrown.message).toContain('fork or mirror');
    expect(thrown.message).not.toContain('Keep one of the two entries');
  });

  it("asks for a fork or mirror, not React Native's products, for a clash with a folder React Native declares", () => {
    const thrown = thrownBy(() =>
      run([{ url: 'https://github.com/acme/iOS.git', version: '1.0.0', products: ['Kit'] }], {
        react: reactAt({ name: 'ReactNative', path: '/abs/react-native' }),
        codegenAt: 'ios',
      })
    );

    expect(thrown?.message).toContain('fork or mirror');
    expect(thrown.message).not.toContain("the products React Native's package");
  });

  it.each([
    ['the declared name', 'Autolinked', 'declared name', 'folder name'],
    ['the identity', 'autolinking', 'folder name', 'declared name'],
  ])(
    'says that a package has %s of a package React Native declares',
    (_, repository, said, unsaid) => {
      const thrown = thrownBy(() =>
        run([
          { url: `https://github.com/acme/${repository}.git`, version: '1.0.0', products: ['A'] },
        ])
      );

      expect(thrown?.message).toContain('the package "Autolinked" that React Native declares');
      expect(thrown.message).toContain(said);
      expect(thrown.message).not.toContain(unsaid);
    }
  );

  it.each([
    ['the folder React Native names in its package reference', 'RNFrameworks', '/abs/RNFrameworks'],
    [
      "the folder the app's Xcode project references",
      'xcframeworks',
      path.join('app', 'ios', 'build', 'xcframeworks'),
    ],
  ])("calls React Native's package at %s its xcframework package", (_, repository, folder) => {
    const thrown = thrownBy(() =>
      run(
        [{ url: `https://github.com/acme/${repository}.git`, version: '1.0.0', products: ['A'] }],
        {
          react: reactAt({ name: 'ReactNative', path: '/abs/RNFrameworks' }),
        }
      )
    );

    expect(thrown?.message).toContain(`React Native's xcframework package "ReactNative" at`);
    expect(thrown.message).toContain(folder);
  });

  it.each([
    [
      "React Native's own package",
      ['ReactNative'],
      { react: reactAt({ name: 'ReactNative', path: '/abs/react-native' }) },
    ],
    ['a package React Native declares', ['autolinking'], {}],
    ['a package the Expo modules use', ['expoextra'], {}],
    ['another entry', ['repo', 'Repo'], {}],
  ])(
    'says what failed, why, and what to do next for a package named like %s',
    (_, repositories, options) => {
      const entries = repositories.map((repository) => ({
        url: `https://github.com/acme/${repository}.git`,
        version: '1.0.0',
        products: ['A'],
      }));
      const thrown = thrownBy(() => run(entries, options));

      expect(thrown?.what).toContain(
        `The Swift package ${entries.at(-1).url} in \`apple.swiftPackages\` cannot be linked because it has the identity`
      );
      expect(thrown.why).toContain('Swift Package Manager');
      expect(thrown.message).toContain('`ios.swiftPackages`');
      expect(thrown.message).toContain(rerunSpmUpdate);
    }
  );

  it('fails the sync for a package with the identity of a local package a direct module declares', () => {
    const thrown = thrownBy(() =>
      run(
        [{ url: 'https://github.com/acme/TelemetryKit.git', version: '1.0.0', products: ['A'] }],
        {
          directManifest: {
            name: 'expo-haptics',
            dependencies: [
              {
                fileSystem: [
                  { identity: 'telemetrykit', path: '/abs/expo-haptics/Vendor/TelemetryKit' },
                ],
              },
            ],
            products: [
              { name: 'ExpoHaptics', type: { library: ['automatic'] }, targets: ['ExpoHaptics'] },
            ],
            targets: [
              {
                name: 'ExpoHaptics',
                type: 'regular',
                path: 'ios',
                dependencies: [{ product: ['RNWorkletsHeaders', 'RNWorkletsHeaders', null, null] }],
              },
            ],
          },
        }
      )
    );

    expect(thrown?.message).toContain('"telemetrykit"');
    expect(thrown.message).toContain('Expo');
  });

  it("fails the sync for a package with the identity of the xcframeworks folder the app's Xcode project references", () => {
    const thrown = thrownBy(() =>
      run(
        [{ url: 'https://github.com/acme/xcframeworks.git', version: '1.0.0', products: ['A'] }],
        {
          react: reactAt({ name: 'ReactNative', path: '/abs/custom/RNFrameworks' }),
        }
      )
    );

    expect(thrown?.message).toContain('"xcframeworks"');
    expect(thrown.message).toContain('React Native');
  });

  it("fails the sync for a package with the identity of the autolinking folder the app's Xcode project references under a custom output folder", () => {
    const thrown = thrownBy(() =>
      run([{ url: 'https://github.com/acme/autolinking.git', version: '1.0.0', products: ['A'] }], {
        outputDir: path.join('app', 'ios', 'build', 'spm'),
      })
    );

    expect(thrown?.message).toContain('"autolinking"');
    expect(thrown.message).toContain('React Native');
  });

  // SwiftPM strips only a lowercase ".git", so the two identities differ.
  it('links a package whose identity differs from a React Native folder name only past SwiftPM rules', () => {
    const result = run(
      [{ url: 'https://github.com/acme/Artifacts.GIT', version: '1.0.0', products: ['A'] }],
      { react: reactAt({ name: 'ReactNative', path: '/custom/Artifacts.git' }) }
    );

    expect(result.packageDependencies.at(-1).name).toBe('artifacts.git');
  });

  it('fails the sync when the property holds the JSON string "null"', () => {
    const thrown = thrownBy(() => runWithProperty('null'));

    expect(thrown?.message).toContain('`apple.swiftPackages`');
    expect(thrown.message).toContain('holds null, not an array');
  });

  it('fails the sync for a package with the identity of a package React Native generated for the app', () => {
    const thrown = thrownBy(() =>
      run([{ url: 'https://github.com/acme/Payments.git', version: '1.0.0', products: ['A'] }], {
        generatedPackages: ['Payments'],
      })
    );

    expect(thrown?.message).toContain('"payments"');
    expect(thrown.message).toContain('React Native');
  });

  it('links a package named like a generated package when React Native generated none', () => {
    const result = run([
      { url: 'https://github.com/acme/Payments.git', version: '1.0.0', products: ['A'] },
    ]);

    expect(result.packageDependencies.at(-1).name).toBe('payments');
  });

  it.each([
    ['folder', 'libs/RNScreens'],
    ['link', 'libs/RNWorklets'],
    ['dangling link', 'libs/RNMissing'],
    ['link', 'packages/Kit'],
  ])(
    "fails the sync for a package named like the %s %s in React Native's output folder",
    (kind, relativePath) => {
      const name = path.basename(relativePath);
      const thrown = thrownBy(() =>
        run([{ url: `https://github.com/acme/${name}.git`, version: '1.0.0', products: ['A'] }], {
          outputEntries: { [relativePath]: kind },
        })
      );

      expect(thrown?.message).toContain(`"${name.toLowerCase()}"`);
      expect(thrown.message).toContain('React Native');
    }
  );

  it.each([
    ['folder name', 'Kit.git.git', '"kit.git"'],
    ['identity', 'Kit.git', '"kit"'],
  ])(
    "fails the sync for a package with the %s of a folder under React Native's libs folder",
    (_, repository, identity) => {
      const thrown = thrownBy(() =>
        run([{ url: `https://github.com/acme/${repository}`, version: '1.0.0', products: ['A'] }], {
          outputEntries: { 'libs/Kit.git': 'folder' },
        })
      );

      expect(thrown?.message).toContain(`the identity ${identity}`);
      expect(thrown.message).toContain('React Native');
    }
  );

  it("fails the sync for a package named like a folder under React Native's libs folder, not for one named like a file there", () => {
    const thrown = thrownBy(() =>
      run(
        [
          { url: 'https://github.com/acme/README.git', version: '1.0.0', products: ['A'] },
          { url: 'https://github.com/acme/RNScreens.git', version: '1.0.0', products: ['B'] },
        ],
        { outputEntries: { 'libs/README': 'file', 'libs/RNScreens': 'folder' } }
      )
    );

    expect(thrown?.message).toContain('"rnscreens"');
  });

  it("completes the sync without reading React Native's output folder when the app declares no Swift packages", () => {
    const { readdirSync } = fs;
    const unreadableLibs = jest.spyOn(fs, 'readdirSync').mockImplementation((dir, options) => {
      if (path.basename(dir) === 'libs') {
        throw Object.assign(new Error(`EACCES: permission denied, scandir '${dir}'`), {
          code: 'EACCES',
        });
      }
      return readdirSync(dir, options);
    });
    try {
      const result = runWithProperty(undefined, {
        outputEntries: { 'libs/RNScreens': 'folder' },
      });

      expect(result.packageDependencies).toEqual([expect.objectContaining({ name: 'ExpoExtra' })]);
    } finally {
      unreadableLibs.mockRestore();
    }
  });

  it('links a Git SSH address without a user by its last component, but not a local path', () => {
    for (const url of ['192.0.2.1:org/Kit.git', 'host:org/Kit.git']) {
      expect(run([{ url, version: '1.0.0', products: ['A'] }]).packageDependencies.at(-1)).toEqual({
        name: 'kit',
        url,
        version: '1.0.0',
      });
    }
    expect(
      thrownBy(() => run([{ url: '/vendor/Kit.git', version: '1.0.0', products: ['A'] }]))?.message
    ).toContain('"/vendor/Kit.git", which is neither a URL');
  });

  it.each(['file:///vendor/Kit.git/.', 'file:///vendor//Kit.git//'])(
    'fails the sync for %s, whose normalized path has the identity of another entry',
    (fileURL) => {
      const thrown = thrownBy(() =>
        run([
          { url: 'https://example.org/Kit.git', version: '1.0.0', products: ['A'] },
          { url: fileURL, version: '1.0.0', products: ['B'] },
        ])
      );

      expect(thrown?.message).toContain('the identity "kit"');
    }
  );

  it("fails the sync for a package with the identity of React Native's package at a path SwiftPM normalizes", () => {
    const thrown = thrownBy(() =>
      run([{ url: 'https://example.org/Kit.git', version: '1.0.0', products: ['A'] }], {
        react: reactAt({ name: 'ReactNative', path: '/abs/Kit.git/.' }),
      })
    );

    expect(thrown?.message).toContain('the identity "kit"');
  });

  it('names an scp-style URL without a slash by its whole location, as SwiftPM does', () => {
    const result = run([{ url: 'git@github.com:repo.git', version: '1.0.0', products: ['A'] }]);

    expect(result.packageDependencies.at(-1).name).toBe('git@github.com:repo');
  });
});

// A source-emitted module has no XCFramework to link its SwiftPM dependencies
// into, so the generated manifest has to declare them itself.
describe('the SwiftPM packages a source-emitted module declares', () => {
  const logs = captureConsole();
  let manifest;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-source-deps-plugin-');
    const outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const imageRoot = path.join(tmp, 'expo-image');
    const image = pureSwiftModule(
      imageRoot,
      'ExpoImage',
      spec(
        "  s.dependency 'ExpoModulesCore'",
        "  s.dependency 'SDWebImage'",
        "  s.dependency 'libavif/libdav1d'",
        "  s.dependency 'SomeUnmappedPod'"
      )
    );

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-image', [['ExpoImage', image]]]])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoImage: {
        packageRoot: imageRoot,
        productName: 'ExpoImage',
        sourceOnly: true,
        spmPackages: [
          {
            url: 'https://github.com/SDWebImage/SDWebImage.git',
            productName: 'SDWebImage',
            version: { exact: '5.21.6' },
          },
          {
            url: 'https://github.com/SDWebImage/libavif-Xcode.git',
            productName: 'libavif',
            version: { exact: '1.0.0' },
          },
        ],
      },
    });
    providerWrittenTo(outDir);
    runPlugin(tmp);
    manifest = fs.readFileSync(
      path.join(outDir, 'expo', 'expo-source', 'ExpoImage', 'Package.swift'),
      'utf8'
    );
  });

  afterAll(restoreModuleMocks);

  it('declares them in the generated manifest', () => {
    expect(manifest).toContain(
      '.package(url: "https://github.com/SDWebImage/SDWebImage.git", exact: "5.21.6"),'
    );
    expect(manifest).toContain(
      '.package(url: "https://github.com/SDWebImage/libavif-Xcode.git", exact: "1.0.0"),'
    );
    expect(manifest).toContain('.product(name: "SDWebImage", package: "SDWebImage"),');
    expect(manifest).toContain('.product(name: "libavif", package: "libavif-Xcode"),');
  });

  it('counts them as counterparts of the pods its podspec depends on', () => {
    const report = printed(logs.warn);
    expect(report).toContain('warning: Expo module "expo-image" (pod ExpoImage)');
    expect(report).toContain('SomeUnmappedPod');
    expect(report).not.toContain('SDWebImage');
    // Root-name match, as CocoaPods; SwiftPM's libavif is libaom, not dav1d (no upstream fix).
    expect(report).not.toContain('libavif');
  });
});

describe('the SwiftPM packages a source-emitted module declares under Podfile properties', () => {
  captureConsole();

  afterAll(() => {
    resolveAppTarget.mockReturnValue({
      targetName: null,
      entitlementPath: null,
      podfilePropertiesPath: null,
    });
    restoreModuleMocks();
  });

  it('leaves out of the generated manifest a package whose autolinkWhen condition is not met', () => {
    const tmp = makeTempDir('expo-spm-source-deps-gated-');
    const outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const imageRoot = path.join(tmp, 'expo-image');
    const image = pureSwiftModule(imageRoot, 'ExpoImage', spec("  s.dependency 'ExpoModulesCore'"));
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-image', [['ExpoImage', image]]]])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoImage: {
        packageRoot: imageRoot,
        productName: 'ExpoImage',
        sourceOnly: true,
        spmPackages: [
          {
            url: 'https://github.com/SDWebImage/SDWebImage.git',
            productName: 'SDWebImage',
            version: { exact: '5.21.6' },
          },
          gatedLibdav1d('https://github.com/SDWebImage/libdav1d-Xcode.git'),
        ],
      },
    });
    withPodfileProperties(tmp, libdav1dDisabled);
    providerWrittenTo(outDir);
    runPlugin(tmp);

    const manifest = fs.readFileSync(
      path.join(outDir, 'expo', 'expo-source', 'ExpoImage', 'Package.swift'),
      'utf8'
    );
    expect(manifest).toContain('.product(name: "SDWebImage", package: "SDWebImage"),');
    expect(manifest).not.toContain('libdav1d-Xcode');
    expect(manifest).not.toContain('.product(name: "libdav1d"');
  });
});

describe('a checked-in manifest whose target names a package whose autolinkWhen condition is not met', () => {
  captureConsole();

  afterAll(restoreModuleMocks);

  const libdav1dUrl = 'https://github.com/SDWebImage/libdav1d-Xcode.git';
  const gatedProducts = [{ name: 'ExpoImage', spmPackages: [gatedLibdav1d(libdav1dUrl)] }];
  const remote = (identity, url, name) => ({
    sourceControl: [
      {
        identity,
        location: { remote: [{ urlString: url }] },
        ...(name != null && { nameForTargetDependencyResolutionOnly: name }),
        productFilter: null,
        requirement: { exact: ['1.2.0'] },
      },
    ],
  });

  /**
   * Syncs expo-image with a checked-in manifest whose ExpoImage target has `dependency`, its
   * spm.config.json declaring `products`, and a prebuilt-metadata record unless `metadata` is false.
   * The manifest declares libdav1d with `.package(name: libdav1dName, url:)` when that is given,
   * and another package, unless `declarations` replaces both.
   */
  function sync(
    dependency,
    {
      products = gatedProducts,
      metadata = true,
      libdav1dName,
      declarations = [
        remote('libdav1d-xcode', libdav1dUrl, libdav1dName),
        remote('other-package', 'https://github.com/example/other-package.git'),
      ],
    } = {}
  ) {
    const tmp = makeTempDir('expo-spm-manifest-gated-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const imageRoot = path.join(tmp, 'expo-image');
    const image = pureSwiftModule(imageRoot, 'ExpoImage', spec("  s.dependency 'ExpoModulesCore'"));
    fs.writeFileSync(
      path.join(imageRoot, 'Package.swift'),
      '// swift-tools-version: 6.0\n// checked in by the module\n'
    );
    writeSpmConfig(imageRoot, { products });
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'ExpoImage',
        dependencies: declarations,
        products: [{ name: 'ExpoImage', type: { library: ['automatic'] }, targets: ['ExpoImage'] }],
        targets: [{ name: 'ExpoImage', type: 'regular', path: 'ios', dependencies: [dependency] }],
      })
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-image', [['ExpoImage', image]]]])
    );
    prebuiltMetadata.mockReturnValue(
      metadata
        ? {
            ExpoImage: {
              packageRoot: imageRoot,
              productName: 'ExpoImage',
              sourceOnly: true,
              spmPackages: products[0].spmPackages ?? [],
            },
          }
        : {}
    );
    withPodfileProperties(tmp, libdav1dDisabled);
    providerWrittenTo(path.join(tmp, 'out'));
    return { thrown: thrownBy(() => runPlugin(tmp)), imageRoot };
  }

  it.each([
    ['.product', { product: ['libdav1d', 'libdav1d-Xcode', null, null] }],
    ['.byName', { byName: ['libdav1d', null] }],
  ])('fails the sync for a target that names the package product with %s', (_, dependency) => {
    const { thrown, imageRoot } = sync(dependency);

    expect(isPluginError(thrown)).toBe(true);
    expect(thrown.message).toContain('target "ExpoImage"');
    expect(thrown.message).toContain('libdav1d');
    expect(thrown.message).toContain(`"${DISABLE_LIBDAV1D}" is "true"`);
    expect(thrown.message).toContain(path.join(imageRoot, 'Package.swift'));
  });

  it.each([
    ['a module with no prebuilt-metadata record', { metadata: false }],
    [
      'a package that another product of the module declares',
      {
        products: [
          { name: 'ExpoImage' },
          { name: 'ExpoImageAVIF', sourceOnly: true, spmPackages: [gatedLibdav1d(libdav1dUrl)] },
        ],
      },
    ],
  ])('fails the sync for %s', (_, options) => {
    const { thrown } = sync({ product: ['libdav1d', 'libdav1d-Xcode', null, null] }, options);

    expect(isPluginError(thrown)).toBe(true);
    expect(thrown.message).toContain('target "ExpoImage" in');
    expect(thrown.message).toContain('depends on libdav1d');
  });

  it.each([['Dav1dAlias'], ['dav1dalias']])(
    'fails the sync for a target that names the package by the name its declaration gives it, as %s',
    (packageArgument) => {
      const { thrown } = sync(
        { product: ['libdav1d', packageArgument, null, null] },
        { libdav1dName: 'Dav1dAlias' }
      );

      expect(isPluginError(thrown)).toBe(true);
      expect(thrown.message).toContain('target "ExpoImage" in');
      expect(thrown.message).toContain('depends on libdav1d');
    }
  );

  it('fails the sync for a .byName target dependency on a gated package declared without a URL', () => {
    const urlless = { ...gatedLibdav1d(libdav1dUrl), url: undefined };
    const { thrown } = sync(
      { byName: ['libdav1d', null] },
      { products: [{ name: 'ExpoImage', spmPackages: [urlless] }], metadata: false }
    );

    expect(isPluginError(thrown)).toBe(true);
    expect(thrown.message).toContain('target "ExpoImage" in');
    expect(thrown.message).toContain('depends on libdav1d');
  });

  it('does not fail the sync for a product of the same name from another package', () => {
    const { thrown } = sync({ product: ['libdav1d', 'other-package', null, null] });

    expect(thrown).toBeNull();
  });

  // SwiftPM resolves `package:` to the declaration with that name, which here is not libdav1d's.
  it('does not fail the sync for another package whose declaration gives it the gated identity as its name', () => {
    const { thrown } = sync(
      { product: ['libdav1d', 'libdav1d-Xcode', null, null] },
      {
        declarations: [
          remote('other-package', 'https://github.com/example/other-package.git', 'libdav1d-Xcode'),
        ],
      }
    );

    expect(thrown).toBeNull();
  });
});

describe('a source-emitted module depending on a package a precompiled module links', () => {
  captureConsole();
  let manifest;
  let result;
  let compiled;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-satisfied-deps-plugin-');
    const outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const imageRoot = path.join(tmp, 'expo-image');
    const imagePodspecDir = mixedModule(imageRoot, 'ExpoImage');
    const fooRoot = path.join(tmp, 'expo-foo');
    const foo = pureSwiftModule(fooRoot, 'ExpoFoo', spec("  s.dependency 'ExpoModulesCore'"));
    const sdWebImage = {
      url: 'https://github.com/SDWebImage/SDWebImage.git',
      productName: 'SDWebImage',
      version: { exact: '5.21.6' },
    };
    const libavif = {
      url: 'https://github.com/SDWebImage/libavif-Xcode.git',
      productName: 'libavif',
      version: { exact: '1.0.0' },
    };

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-image', [['ExpoImage', imagePodspecDir]]],
        ['expo-foo', [['ExpoFoo', foo]]],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoImage: { packageRoot: imageRoot, productName: 'ExpoImage', spmPackages: [sdWebImage] },
      ExpoFoo: {
        packageRoot: fooRoot,
        productName: 'ExpoFoo',
        sourceOnly: true,
        spmPackages: [sdWebImage, libavif],
      },
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || frameworkName === 'ExpoImage'
        ? { id: frameworkName === 'ExpoImage' ? 'expo-image' : 'expo-modules-core', frameworkName }
        : null
    );
    resolveSpmDependencyFrameworks.mockReturnValue([
      {
        id: 'expo-sd-web-image',
        frameworkName: 'SDWebImage',
        linkage: 'dynamic',
        flavors: {
          debug: '/abs/debug/SDWebImage.xcframework',
          release: '/abs/release/SDWebImage.xcframework',
        },
      },
    ]);
    prepareCompileInterfaces.mockImplementation((frameworks) => {
      compiled = frameworks.map((framework) => framework.frameworkName);
      return '/abs/interfaces';
    });
    providerWrittenTo(outDir);
    result = runPlugin(tmp);
    manifest = fs.readFileSync(
      path.join(outDir, 'expo', 'expo-source', 'ExpoFoo', 'Package.swift'),
      'utf8'
    );
  });

  afterAll(restoreModuleMocks);

  it('links the precompiled framework instead of declaring a second copy', () => {
    expect(manifest).not.toContain('SDWebImage.git');
    expect(manifest).not.toContain('.product(name: "SDWebImage"');
    expect(result.flavoredFrameworks).toContainEqual(
      expect.objectContaining({ frameworkName: 'SDWebImage' })
    );
    expect(compiled).toContain('SDWebImage');
    expect(manifest).toContain('cSettings: [.unsafeFlags(["-F", "/abs/interfaces"])],');
    expect(manifest).toContain('swiftSettings: [.unsafeFlags(["-F", "/abs/interfaces",');
  });

  it('still declares the packages nothing precompiled provides', () => {
    expect(manifest).toContain(
      '.package(url: "https://github.com/SDWebImage/libavif-Xcode.git", exact: "1.0.0"),'
    );
    expect(manifest).toContain('.product(name: "libavif", package: "libavif-Xcode"),');
  });
});

// A kept product can depend on the provided one inside its package, which the plugin
// cannot see, so the sync warns instead of failing.
describe('a source-emitted module keeping a package whose other product is precompiled', () => {
  const logs = captureConsole();

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-partly-provided-plugin-');
    const outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const imageRoot = path.join(tmp, 'expo-image');
    const imagePodspecDir = mixedModule(imageRoot, 'ExpoImage');
    const mapsRoot = path.join(tmp, 'expo-maps-extra');
    const maps = pureSwiftModule(
      mapsRoot,
      'ExpoMapsExtra',
      spec("  s.dependency 'ExpoModulesCore'")
    );
    fs.writeFileSync(
      path.join(mapsRoot, 'Package.swift'),
      '// swift-tools-version: 6.0\n// checked in by the module\n'
    );
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'ExpoMapsExtra',
        dependencies: [
          {
            sourceControl: [
              {
                identity: 'sdwebimage',
                location: {
                  remote: [{ urlString: 'https://github.com/SDWebImage/SDWebImage.git' }],
                },
                productFilter: null,
                requirement: { exact: ['5.21.6'] },
              },
            ],
          },
        ],
        products: [
          { name: 'ExpoMapsExtra', type: { library: ['automatic'] }, targets: ['ExpoMapsExtra'] },
        ],
        targets: [
          {
            name: 'ExpoMapsExtra',
            type: 'regular',
            path: 'ios',
            dependencies: [
              { product: ['SDWebImage', 'SDWebImage', null, null] },
              { product: ['SDWebImageMapKit', 'SDWebImage', null, null] },
              { byName: ['SDWebImage', null] },
            ],
          },
        ],
      })
    );

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-image', [['ExpoImage', imagePodspecDir]]],
        ['expo-maps-extra', [['ExpoMapsExtra', maps]]],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoImage: {
        packageRoot: imageRoot,
        productName: 'ExpoImage',
        spmPackages: [
          {
            url: 'https://github.com/SDWebImage/SDWebImage.git',
            productName: 'SDWebImage',
            version: { exact: '5.21.6' },
          },
        ],
      },
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      frameworkName === 'ExpoModulesCore' || frameworkName === 'ExpoImage'
        ? { id: frameworkName === 'ExpoImage' ? 'expo-image' : 'expo-modules-core', frameworkName }
        : null
    );
    resolveSpmDependencyFrameworks.mockReturnValue([
      { id: 'expo-sd-web-image', frameworkName: 'SDWebImage' },
    ]);
    providerWrittenTo(outDir);
    runPlugin(tmp);
  });

  afterAll(restoreModuleMocks);

  it('warns once, naming the package and its products, and the product named without one', () => {
    const warnings = printedWarnings(logs.warn).filter((text) =>
      text.includes('from a precompiled framework')
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain(
      'Expo module "expo-maps-extra" still declares https://github.com/SDWebImage/SDWebImage.git for "SDWebImageMapKit", while "SDWebImage" comes from a precompiled framework.'
    );
    expect(warnings[0]).toContain(
      'Expo module "expo-maps-extra" names "SDWebImage" without a package'
    );
    expect(warnings[0]).toContain(
      'may still build it from https://github.com/SDWebImage/SDWebImage.git, which'
    );
  });
});

describe('a checked-in manifest declaring the package a pod dependency names', () => {
  const logs = captureConsole();

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-declared-package-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const updatesRoot = path.join(tmp, 'expo-updates');
    const updates = pureSwiftModule(
      updatesRoot,
      'EXUpdates',
      spec(
        "  s.dependency 'ExpoModulesCore'",
        "  s.dependency 'ReachabilitySwift'",
        "  s.dependency 'UndeclaredKit'"
      )
    );
    fs.writeFileSync(
      path.join(updatesRoot, 'Package.swift'),
      '// swift-tools-version: 6.0\n// checked in by the module\n'
    );
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'EXUpdates',
        dependencies: [
          {
            sourceControl: [
              {
                identity: 'reachability.swift',
                location: {
                  remote: [{ urlString: 'https://github.com/ashleymills/Reachability.swift' }],
                },
                productFilter: null,
                requirement: { range: [{ lowerBound: '5.2.4', upperBound: '6.0.0' }] },
              },
            ],
          },
        ],
        products: [{ name: 'EXUpdates', type: { library: ['automatic'] }, targets: ['EXUpdates'] }],
        targets: [
          {
            name: 'EXUpdates',
            type: 'regular',
            path: 'ios',
            dependencies: [{ product: ['Reachability', 'Reachability.swift', null, null] }],
          },
        ],
      })
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-updates', [['EXUpdates', updates]]]])
    );
    providerWrittenTo(path.join(tmp, 'out'));
    runPlugin(tmp);
  });

  afterAll(restoreModuleMocks);

  it('does not report the pod as having no SwiftPM counterpart', () => {
    const warning = printedWarnings(logs.warn).find((text) =>
      text.includes('with no Swift Package Manager counterpart')
    );
    expect(warning).toContain('Expo module "expo-updates" (pod EXUpdates)');
    expect(warning).toContain(': UndeclaredKit.');
    expect(warning).not.toContain('ReachabilitySwift');
  });
});

describe('a direct checked-in manifest declaring the package a pod dependency names', () => {
  const logs = captureConsole();

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-declared-package-direct-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const updatesRoot = path.join(tmp, 'expo-updates');
    const updates = pureSwiftModule(
      updatesRoot,
      'EXUpdates',
      spec(
        "  s.dependency 'ExpoModulesCore'",
        "  s.dependency 'ReachabilitySwift'",
        "  s.dependency 'UndeclaredKit'"
      )
    );
    fs.writeFileSync(path.join(updatesRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'EXUpdates',
        dependencies: [
          { fileSystem: [{ identity: 'expomodulescoreheaders' }] },
          {
            sourceControl: [
              {
                identity: 'reachability.swift',
                location: {
                  remote: [{ urlString: 'https://github.com/ashleymills/Reachability.swift' }],
                },
                productFilter: null,
                requirement: { range: [{ lowerBound: '5.2.4', upperBound: '6.0.0' }] },
              },
            ],
          },
        ],
        products: [{ name: 'EXUpdates', type: { library: ['automatic'] }, targets: ['EXUpdates'] }],
        targets: [
          {
            name: 'EXUpdates',
            type: 'regular',
            path: 'ios',
            dependencies: [
              { product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null] },
              { product: ['Reachability', 'Reachability.swift', null, null] },
            ],
          },
        ],
      })
    );
    const jsi = pureSwiftModule(path.join(tmp, 'expo-modules-jsi'), 'ExpoModulesJSI', spec());
    const jsiHeaders = path.join(tmp, 'npm', 'ExpoModulesJSIHeaders.xcframework');
    fs.mkdirSync(jsiHeaders, { recursive: true });
    fs.writeFileSync(path.join(jsiHeaders, 'Info.plist'), '<plist/>');
    resolveHeadersXCFramework.mockReturnValue(jsiHeaders);
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-modules-jsi', [['ExpoModulesJSI', jsi]]],
        ['expo-updates', [['EXUpdates', updates]]],
      ])
    );
    emitDirectPackage.mockImplementation(jest.requireActual('../direct').emitDirectPackage);
    providerWrittenTo(path.join(tmp, 'out'));
    runPlugin(tmp);
  });

  afterAll(() => {
    emitDirectPackage.mockReset();
    restoreModuleMocks();
  });

  it('builds the module from its checked-in manifest as it stands', () => {
    expect(emitDirectPackage).toHaveBeenCalledTimes(1);
    expect(printed(logs.log)).toContain('source via direct checked-in manifest (1): expo-updates');
  });

  it('does not report the pod as having no SwiftPM counterpart', () => {
    const warning = printedWarnings(logs.warn).find((text) =>
      text.includes('with no Swift Package Manager counterpart')
    );
    expect(warning).toContain('Expo module "expo-updates" (pod EXUpdates)');
    expect(warning).toContain(': UndeclaredKit.');
    expect(warning).not.toContain('ReachabilitySwift');
  });
});

describe('a pod name two packages both list', () => {
  captureConsole();
  let result;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-duplicate-pod-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-core-copy', [['ExpoModulesCore', core]]]])
    );
    resolveFlavoredFramework.mockClear();
    providerWrittenTo(path.join(tmp, 'out'));
    result = runPlugin(tmp);
  });

  afterAll(restoreModuleMocks);

  it('is one pod, resolved and declared once', () => {
    expect(resolvedFor('expo-core-copy')).toBeUndefined();
    expect(result.flavoredFrameworks).toEqual([{ id: 'ExpoModulesCore', name: 'ExpoModulesCore' }]);
  });
});

describe('a pod name two pure-Swift packages both list first', () => {
  const logs = captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-shared-first-pod-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const first = pureSwiftModule(path.join(tmp, 'expo-first'), 'ExpoShared', spec());
    fs.writeFileSync(path.join(first, 'ExpoFirstExtra.podspec'), spec());
    const second = pureSwiftModule(path.join(tmp, 'expo-second'), 'ExpoShared', spec());
    fs.writeFileSync(path.join(second, 'ExpoSecondExtra.podspec'), spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        [
          'expo-first',
          [
            ['ExpoShared', first],
            ['ExpoFirstExtra', first],
          ],
        ],
        [
          'expo-second',
          [
            ['ExpoShared', second],
            ['ExpoSecondExtra', second],
          ],
        ],
      ])
    );
    emitPureSwiftSourcePackage.mockClear();
    resolveFlavoredFramework.mockClear();
    prepareCompileInterfaces.mockClear();
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('fails the sync on the duplicate pod name before either pass', () => {
    expect(resolveFlavoredFramework).not.toHaveBeenCalled();
    expect(prepareCompileInterfaces).not.toHaveBeenCalled();
    expect(emitPureSwiftSourcePackage).not.toHaveBeenCalled();
    expect(printed(logs.log)).not.toContain('source pure-Swift');
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'duplicate-pod-name',
        podName: 'ExpoShared',
        copies: [
          expect.objectContaining({ packageName: 'expo-first' }),
          expect.objectContaining({ packageName: 'expo-second' }),
        ],
      },
    ]);
  });
});

describe('a checked-in manifest package declaring a pod another package declares', () => {
  const logs = captureConsole();
  let roots;
  let thrown;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-duplicate-pod-name-'));
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    roots = { first: path.join(tmp, 'expo-first'), second: path.join(tmp, 'expo-second') };
    const first = pureSwiftModule(roots.first, 'ExpoShared', spec());
    const second = pureSwiftModule(roots.second, 'ExpoShared', spec());
    fs.writeFileSync(path.join(second, 'ExpoSecondExtra.podspec'), spec());
    fs.writeFileSync(path.join(roots.second, 'Package.swift'), '// swift-tools-version:6.0\n');

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-first', [['ExpoShared', first]]],
        [
          'expo-second',
          [
            ['ExpoShared', second],
            ['ExpoSecondExtra', second],
          ],
        ],
      ])
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('fails the sync naming the pod, both packages and both module roots', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'duplicate-pod-name',
        podName: 'ExpoShared',
        copies: [
          { packageName: 'expo-first', moduleRoot: roots.first },
          { packageName: 'expo-second', moduleRoot: roots.second },
        ],
      },
    ]);
    const report = printed(logs.error);
    expect(report).toContain('"expo-first"');
    expect(report).toContain(roots.first);
    expect(report).toContain(roots.second);
    expect(report).toContain('"exclude": ["expo-second"]');
  });
});

/** Precompiles ExpoModulesCore, and `frameworkName` when `packageName` looks it up. */
function precompiledFrom(packageName, frameworkName) {
  resolveFlavoredFramework.mockImplementation((args) =>
    args.frameworkName === 'ExpoModulesCore' ||
    (args.frameworkName === frameworkName && args.packageName === packageName)
      ? { id: args.frameworkName, frameworkName: args.frameworkName }
      : null
  );
}

// A fork declaring the same pod is a second copy of it; linking either one would
// silently drop the other.
describe('a fork declaring the same pod at another root', () => {
  captureConsole();
  let roots;
  let thrown;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-fork-'));
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    roots = { original: path.join(tmp, 'expo-x'), fork: path.join(tmp, 'expo-x-fork') };
    const original = pureSwiftModule(roots.original, 'ExpoX', spec());
    const fork = pureSwiftModule(roots.fork, 'ExpoX', spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-x', [['ExpoX', original]]],
        ['expo-x-fork', [['ExpoX', fork]]],
      ])
    );
    providerWrittenTo(path.join(tmp, 'out'));
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('fails the sync on the duplicate pod name instead of dropping the second copy', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'duplicate-pod-name',
        podName: 'ExpoX',
        copies: [
          { packageName: 'expo-x', moduleRoot: roots.original },
          { packageName: 'expo-x-fork', moduleRoot: roots.fork },
        ],
      },
    ]);
  });
});

// The document places the pod at the SECOND package, so the first one's copy is
// built from there; only the packages' own roots tell the two copies apart.
describe('a duplicate pod name the prebuilt-metadata document places at the second package', () => {
  captureConsole();
  let roots;
  let thrown;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-documented-second-'));
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    roots = { a: path.join(tmp, 'expo-a'), b: path.join(tmp, 'expo-b') };
    const a = pureSwiftModule(roots.a, 'ExpoX', spec());
    const b = pureSwiftModule(roots.b, 'ExpoX', spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-a', [['ExpoX', a]]], ['expo-b', [['ExpoX', b]]]])
    );
    prebuiltMetadata.mockReturnValue({ ExpoX: metadataEntry(roots.b, 'ExpoX') });
    providerWrittenTo(path.join(tmp, 'out'));
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it("fails the sync, naming each package's own root", () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'duplicate-pod-name',
        podName: 'ExpoX',
        copies: [
          { packageName: 'expo-a', moduleRoot: roots.a },
          { packageName: 'expo-b', moduleRoot: roots.b },
        ],
      },
    ]);
  });
});

// Without ExpoModulesCore nothing can be linked, but keeping one copy is still
// part of the fix.
describe('a duplicate pod name in an app without ExpoModulesCore', () => {
  captureConsole();
  let roots;
  let thrown;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-duplicate-no-core-'));
    roots = { a: path.join(tmp, 'expo-a'), b: path.join(tmp, 'expo-b') };
    const a = pureSwiftModule(roots.a, 'ExpoX', spec());
    const b = pureSwiftModule(roots.b, 'ExpoX', spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([
        ['expo-a', [['ExpoX', a]]],
        ['expo-b', [['ExpoX', b]]],
      ])
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('reports the duplicate pod name, not the missing core', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'duplicate-pod-name',
        podName: 'ExpoX',
        copies: [
          { packageName: 'expo-a', moduleRoot: roots.a },
          { packageName: 'expo-b', moduleRoot: roots.b },
        ],
      },
    ]);
  });
});

describe('a pod no pass can link, listed by two packages at one module root', () => {
  captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-unlinkable-shared-pod-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const shared = mixedModule(path.join(tmp, 'expo-m'), 'ExpoM');

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-m', [['ExpoM', shared]]],
        ['expo-m-alias', [['ExpoM', shared]]],
      ])
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('reports the pod once', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported.map(({ podName, reason }) => [podName, reason])).toEqual([
      ['ExpoM', 'mixed-no-manifest'],
    ]);
  });
});

describe('two packages reaching one module root through a symlink', () => {
  captureConsole();
  let result;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-symlinked-root-'));
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const root = path.join(tmp, 'expo-x');
    const alias = path.join(tmp, 'expo-x-alias');
    pureSwiftModule(root, 'ExpoX', spec());
    fs.symlinkSync(root, alias, 'dir');

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-x', [['ExpoX', path.join(root, 'ios')]]],
        ['expo-x-alias', [['ExpoX', path.join(alias, 'ios')]]],
      ])
    );
    emitPureSwiftSourcePackage.mockClear();
    providerWrittenTo(path.join(tmp, 'out'));
    result = runPlugin(tmp);
  });

  afterAll(restoreModuleMocks);

  it('links the pod once, without a duplicate pod name', () => {
    expect(result).toBeDefined();
    const emitted = emitPureSwiftSourcePackage.mock.calls.filter(
      ([args]) => args.product === 'ExpoX'
    );
    expect(emitted).toHaveLength(1);
  });
});

describe('two package names for one checked-in manifest, the second listing one more pod', () => {
  captureConsole();
  let result;
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-manifest-aliases-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const shared = path.join(tmp, 'shared');
    const podspecDir = pureSwiftModule(shared, 'ExpoA', spec());
    fs.writeFileSync(path.join(podspecDir, 'ExpoB.podspec'), spec());
    fs.mkdirSync(path.join(podspecDir, 'b'));
    fs.writeFileSync(path.join(podspecDir, 'b', 'B.swift'), '// swift\n');
    fs.writeFileSync(path.join(shared, 'Package.swift'), '// swift-tools-version: 6.0\n');
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'ExpoShared',
        dependencies: [],
        products: [
          { name: 'ExpoA', type: { library: ['automatic'] }, targets: ['ExpoA'] },
          { name: 'ExpoB', type: { library: ['automatic'] }, targets: ['ExpoB'] },
        ],
        targets: [
          { name: 'ExpoA', type: 'regular', path: 'ios', dependencies: [] },
          { name: 'ExpoB', type: 'regular', path: 'ios/b', dependencies: [] },
        ],
      })
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['alias-one', [['ExpoA', podspecDir]]],
        [
          'alias-two',
          [
            ['ExpoA', podspecDir],
            ['ExpoB', podspecDir],
          ],
        ],
      ])
    );
    providerWrittenTo(path.join(tmp, 'out'));
    thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
  });

  afterAll(() => {
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  it("links the second listing's pod through the manifest already emitted", () => {
    expect(thrown).toBeNull();
    expect(result.productDependencies).toContainEqual({ name: 'ExpoB', package: 'ExpoShared' });
  });

  it('declares the manifest package once', () => {
    expect(result.packageDependencies.filter((dep) => dep.name === 'ExpoShared')).toHaveLength(1);
    expect(result.productDependencies.filter((dep) => dep.name === 'ExpoB')).toHaveLength(1);
  });
});

/**
 * A checked-in manifest exporting ExpoA and ExpoB, listed by two packages: `alias-one`
 * names ExpoA alone, `alias-two` names ExpoA and `secondPod`. Returns the module root.
 */
function aliasedManifest(tmp, secondPod) {
  const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
  const shared = path.join(tmp, 'shared');
  const podspecDir = pureSwiftModule(shared, 'ExpoA', spec());
  fs.writeFileSync(path.join(podspecDir, `${secondPod}.podspec`), spec());
  fs.mkdirSync(path.join(podspecDir, 'b'));
  fs.writeFileSync(path.join(podspecDir, 'b', 'B.swift'), '// swift\n');
  fs.writeFileSync(path.join(shared, 'Package.swift'), '// swift-tools-version: 6.0\n');
  runDumpPackage.mockReturnValue(
    JSON.stringify({
      name: 'ExpoShared',
      dependencies: [],
      products: [
        { name: 'ExpoA', type: { library: ['automatic'] }, targets: ['ExpoA'] },
        { name: 'ExpoB', type: { library: ['automatic'] }, targets: ['ExpoB'] },
      ],
      targets: [
        { name: 'ExpoA', type: 'regular', path: 'ios', dependencies: [] },
        { name: 'ExpoB', type: 'regular', path: 'ios/b', dependencies: [] },
      ],
    })
  );
  resolveExpoModules.mockReturnValue(
    modulesOf([
      coreAt(core),
      ['alias-one', [['ExpoA', podspecDir]]],
      [
        'alias-two',
        [
          ['ExpoA', podspecDir],
          [secondPod, podspecDir],
        ],
      ],
    ])
  );
  providerWrittenTo(path.join(tmp, 'out'));
  return shared;
}

describe('a second package name listing a pod its checked-in manifest does not export', () => {
  const logs = captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-manifest-unexported-');
    aliasedManifest(tmp, 'ExpoC');
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(() => {
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  it('fails the sync saying the manifest does not export its product', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        reason: 'not-exported-by-manifest',
        podName: 'ExpoC',
        packageName: 'alias-two',
        productName: 'ExpoC',
        exportedProducts: ['ExpoA', 'ExpoB'],
      }),
    ]);
    const report = printed(logs.error);
    expect(report).toContain('does not export "ExpoC"');
    expect(report).not.toContain('mixes Swift and Objective-C');
  });
});

describe('listings of one checked-in manifest, in every order', () => {
  captureConsole();
  const permutations = (items) =>
    items.length <= 1
      ? [items]
      : items.flatMap((item, i) =>
          permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest])
        );
  const outcomes = [];

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-manifest-orders-');
    aliasedManifest(tmp, 'ExpoC');
    const [core, ...listings] = resolveExpoModules().modules;
    const podspecDir = listings[0].pods[0].podspecDir;
    listings.push({ packageName: 'alias-three', pods: [{ podName: 'ExpoC', podspecDir }] });
    for (const order of permutations(listings)) {
      resolveExpoModules.mockReturnValue({ modules: [core, ...order], extraDependencies: [] });
      const thrown = thrownBy(() => runPlugin(tmp));
      outcomes.push({
        order: order.map((listing) => listing.packageName),
        refusals: thrown?.unsupported?.map(({ reason, podName }) => ({ reason, podName })),
      });
    }
  });

  afterAll(() => {
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  it('refuses the pod the manifest does not export, whichever listing emits it', () => {
    expect(outcomes).toHaveLength(6);
    for (const { order, refusals } of outcomes) {
      expect({ order, refusals }).toEqual({
        order,
        refusals: [{ reason: 'not-exported-by-manifest', podName: 'ExpoC' }],
      });
    }
  });
});

describe('a gated-off product reached through a second package name', () => {
  const logs = captureConsole();
  let result;
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-manifest-alias-gated-');
    const shared = aliasedManifest(tmp, 'ExpoB');
    const appIosDir = path.join(tmp, 'app', 'ios');
    fs.mkdirSync(appIosDir, { recursive: true });
    const podfilePropertiesPath = path.join(appIosDir, 'Podfile.properties.json');
    fs.writeFileSync(podfilePropertiesPath, JSON.stringify({ 'expo.b-enabled': 'false' }));
    resolveAppTarget.mockReturnValue({
      targetName: null,
      entitlementPath: null,
      podfilePropertiesPath,
    });
    prebuiltMetadata.mockReturnValue({
      ExpoB: metadataEntry(shared, 'ExpoB', {
        autolinkWhen: { podfileProperty: 'expo.b-enabled', disabledValue: 'false' },
      }),
    });
    thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
  });

  afterAll(() => {
    runDumpPackage.mockReset();
    resolveAppTarget.mockReturnValue({
      targetName: null,
      entitlementPath: null,
      podfilePropertiesPath: null,
    });
    restoreModuleMocks();
  });

  it('withholds the product, and reports it once', () => {
    expect(thrown).toBeNull();
    expect(result.productDependencies).toEqual([{ name: 'ExpoA', package: 'ExpoShared' }]);
    expect(printed(logs.log)).toContain('gated off (1): ExpoB (expo.b-enabled)');
  });
});

// A podspec directory that is gone has no package of its own to find: the walk up
// would stop at whatever ancestor has a package.json, the same one for both.
describe('two missing packages declaring one pod name', () => {
  captureConsole();
  let roots;
  let thrown;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-missing-copies-'));
    fs.writeFileSync(path.join(tmp, 'package.json'), '{"name":"app"}');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    roots = {
      a: path.join(tmp, 'node_modules', 'pkg-a', 'ios'),
      b: path.join(tmp, 'node_modules', 'pkg-b', 'ios'),
    };

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['pkg-a', [['Foo', roots.a]]], ['pkg-b', [['Foo', roots.b]]]])
    );
    prebuiltMetadata.mockReturnValue({
      Foo: { productName: 'Foo' },
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      ['ExpoModulesCore', 'Foo'].includes(frameworkName)
        ? { id: frameworkName, frameworkName }
        : null
    );
    providerWrittenTo(path.join(tmp, 'out'));
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('keeps each a separate copy and fails the sync', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'duplicate-pod-name',
        podName: 'Foo',
        copies: [
          { packageName: 'pkg-a', moduleRoot: roots.a },
          { packageName: 'pkg-b', moduleRoot: roots.b },
        ],
      },
    ]);
  });
});

// Whether a copy can be built must not hide the other copy: the duplicate fails
// the sync before any copy is linked.
describe('a duplicate pod name whose first copy cannot be built', () => {
  captureConsole();
  let roots;
  let thrown;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-unbuildable-first-copy-'));
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    roots = { a: path.join(tmp, 'expo-a'), b: path.join(tmp, 'expo-b') };
    const a = mixedModule(roots.a, 'ExpoX');
    const b = pureSwiftModule(roots.b, 'ExpoX', spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-a', [['ExpoX', a]]], ['expo-b', [['ExpoX', b]]]])
    );
    providerWrittenTo(path.join(tmp, 'out'));
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('fails the sync naming both copies', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'duplicate-pod-name',
        podName: 'ExpoX',
        copies: [
          { packageName: 'expo-a', moduleRoot: roots.a },
          { packageName: 'expo-b', moduleRoot: roots.b },
        ],
      },
    ]);
  });
});

describe('a pod whose first listing package has no artifact for it', () => {
  captureConsole();
  let result;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-second-artifact-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const shared = pureSwiftModule(path.join(tmp, 'shared'), 'ExpoX', spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-a', [['ExpoX', shared]]], ['expo-b', [['ExpoX', shared]]]])
    );
    precompiledFrom('expo-b', 'ExpoX');
    providerWrittenTo(path.join(tmp, 'out'));
    result = runPlugin(tmp);
  });

  afterAll(restoreModuleMocks);

  it('precompiles it from the next package that has one', () => {
    expect(result.flavoredFrameworks).toContainEqual({ id: 'ExpoX', frameworkName: 'ExpoX' });
  });
});

describe('a duplicate pod name the prebuilt-metadata document places at the first package', () => {
  captureConsole();
  let roots;
  let thrown;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-documented-duplicate-'));
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    roots = { a: path.join(tmp, 'expo-a'), b: path.join(tmp, 'expo-b') };
    const a = pureSwiftModule(roots.a, 'ExpoX', spec());
    fs.writeFileSync(path.join(a, 'ExpoAExtra.podspec'), spec());
    const b = pureSwiftModule(roots.b, 'ExpoX', spec());
    fs.writeFileSync(path.join(b, 'ExpoBExtra.podspec'), spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        [
          'expo-a',
          [
            ['ExpoX', a],
            ['ExpoAExtra', a],
          ],
        ],
        [
          'expo-b',
          [
            ['ExpoX', b],
            ['ExpoBExtra', b],
          ],
        ],
      ])
    );
    prebuiltMetadata.mockReturnValue({ ExpoX: metadataEntry(roots.a, 'ExpoX') });
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it("fails the sync, naming each package's own root", () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      {
        reason: 'duplicate-pod-name',
        podName: 'ExpoX',
        copies: [
          { packageName: 'expo-a', moduleRoot: roots.a },
          { packageName: 'expo-b', moduleRoot: roots.b },
        ],
      },
    ]);
  });
});

describe('a pure-Swift package listing a pod another package precompiled', () => {
  captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = fs.realpathSync(makeTempDir('expo-spm-foreign-precompiled-'));
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const a = pureSwiftModule(path.join(tmp, 'expo-a'), 'ExpoX', spec());
    const b = pureSwiftModule(path.join(tmp, 'expo-b'), 'ExpoBOwn', spec());
    fs.writeFileSync(path.join(b, 'ExpoX.podspec'), spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-a', [['ExpoX', a]]],
        [
          'expo-b',
          [
            ['ExpoBOwn', b],
            ['ExpoX', b],
          ],
        ],
      ])
    );
    precompiledFrom('expo-a', 'ExpoX');
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('reports the duplicate pod name, not a partially precompiled module', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        reason: 'duplicate-pod-name',
        podName: 'ExpoX',
        copies: [
          expect.objectContaining({ packageName: 'expo-a' }),
          expect.objectContaining({ packageName: 'expo-b' }),
        ],
      }),
    ]);
  });
});

// A refusal belongs to the module root the refused module was read from, so every
// uncovered pod at that root carries it — whichever package listed the pod.
describe('two packages resolving to one module root', () => {
  captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-shared-root-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const shared = pureSwiftModule(path.join(tmp, 'shared'), 'ExpoSharedA', spec());
    fs.writeFileSync(path.join(shared, 'ExpoSharedB.podspec'), spec());
    fs.writeFileSync(path.join(shared, 'ExpoSharedC.podspec'), spec("  s.frameworks = 'Photos'"));

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        [
          'expo-shared-ab',
          [
            ['ExpoSharedA', shared],
            ['ExpoSharedB', shared],
          ],
        ],
        ['expo-shared-c', [['ExpoSharedC', shared]]],
      ])
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('refuses every uncovered pod at that root for the linkage one module declares', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported.map(({ podName, reason }) => [podName, reason])).toEqual([
      ['ExpoSharedB', 'needs-manifest-for-linkage'],
      ['ExpoSharedC', 'needs-manifest-for-linkage'],
    ]);
  });
});

/**
 * Runs the plugin over `expo-empty`, a module with a podspec at its root and no Apple
 * source directory. Returns the error it fails with and the module root.
 */
function runWithoutSources(prefix, podspec) {
  const tmp = makeTempDir(prefix);
  const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
  const root = path.join(tmp, 'expo-empty');
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{"name":"expo-empty"}');
  fs.writeFileSync(path.join(root, 'ExpoEmpty.podspec'), podspec);
  resolveExpoModules.mockReturnValue(
    modulesOf([coreAt(core), ['expo-empty', [['ExpoEmpty', root]]]])
  );
  prebuiltMetadata.mockReturnValue({
    ExpoEmpty: metadataEntry(root, 'ExpoEmptyProduct', { sourceOnly: true }),
  });
  return { thrown: thrownBy(() => runPlugin(tmp)), root };
}

describe('a module with no Apple source directory', () => {
  captureConsole();
  let thrown;
  let root;

  beforeAll(() => {
    ({ thrown, root } = runWithoutSources('expo-spm-no-sources-', spec()));
  });

  afterAll(restoreModuleMocks);

  it('fails the sync with the facts its identity gives', () => {
    expect(thrown.unsupported).toEqual([
      {
        reason: 'no-apple-sources',
        podName: 'ExpoEmpty',
        packageName: 'expo-empty',
        moduleRoot: root,
        productName: 'ExpoEmptyProduct',
      },
    ]);
  });
});

describe('a module with no Apple source directory whose podspec declares linkage', () => {
  captureConsole();
  let thrown;
  let root;

  beforeAll(() => {
    ({ thrown, root } = runWithoutSources(
      'expo-spm-no-sources-linkage-',
      spec("  s.frameworks = 'Photos'")
    ));
  });

  afterAll(restoreModuleMocks);

  it('fails the sync on the linkage, which is the more specific fault', () => {
    expect(thrown.unsupported).toEqual([
      {
        reason: 'needs-manifest-for-linkage',
        podName: 'ExpoEmpty',
        packageName: 'expo-empty',
        moduleRoot: root,
        file: path.join(root, 'ExpoEmpty.podspec'),
        line: 2,
        snippet: "s.frameworks = 'Photos'",
      },
    ]);
  });
});

describe('a pure-Swift emission that is refused', () => {
  const logs = captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-pure-swift-refusal-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const refused = pureSwiftModule(path.join(tmp, 'expo-refused'), 'ExpoRefused', spec());

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-refused', [['ExpoRefused', refused]]]])
    );
    emitPureSwiftSourcePackage.mockImplementationOnce(() => ({
      refusal: { reason: 'unresolvable-target-path', targetNames: ['ExpoRefused'] },
    }));
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('fails the sync with the diagnostic registered for the refusal', () => {
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        reason: 'unresolvable-target-path',
        podName: 'ExpoRefused',
        targetNames: ['ExpoRefused'],
      }),
    ]);
    expect(printed(logs.error)).toContain('"ExpoRefused" declare no `path:`');
  });
});

describe('a Swift macro plugin that does not resolve', () => {
  // pnpm's jest launcher sets a NODE_PATH that finds the plugin whatever `paths`
  // says, so the resolution runs in a Node process without it, from a root with no
  // node_modules above it.
  it('fails with the resolution error as its cause', () => {
    const coreRoot = makeTempDir('expo-spm-no-macros-');
    const script = `
      const { macroPluginFlags } = require(${JSON.stringify(require.resolve('../plugin'))});
      try {
        macroPluginFlags(${JSON.stringify(coreRoot)});
      } catch (error) {
        process.stdout.write(JSON.stringify({ message: error.message, cause: error.cause?.code }));
      }`;
    const { NODE_PATH: _nodePath, ...env } = process.env;
    const { message, cause } = JSON.parse(
      require('child_process').execFileSync(process.execPath, ['-e', script], {
        encoding: 'utf8',
        env,
      })
    );
    expect(message).toContain('Could not resolve "expo-modules-macros"');
    expect(cause).toBe('MODULE_NOT_FOUND');
  });
});

describe('a metadata entry the plugin cannot read', () => {
  captureConsole();

  afterAll(restoreModuleMocks);

  it('fails the sync naming the pod and the field, before emitting anything', () => {
    const tmp = makeTempDir('expo-spm-malformed-metadata-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const imageRoot = path.join(tmp, 'expo-image');
    const image = pureSwiftModule(imageRoot, 'ExpoImage', spec());
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-image', [['ExpoImage', image]]]])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoImage: metadataEntry(imageRoot, 'ExpoImage', {
        spmPackages: [{ productName: 'SDWebImage', version: { exact: '5.21.6' } }],
      }),
    });
    providerWrittenTo(path.join(tmp, 'out'));

    const error = thrownBy(() => runPlugin(tmp));

    expect(error).not.toBeInstanceOf(TypeError);
    expect(error?.message).toMatch(/^\[expo-spm-plugin\] /);
    expect(error?.message).toContain('ExpoImage');
    expect(error?.message).toContain('spmPackages[0].url');
    expect(fs.existsSync(path.join(tmp, 'out', 'expo', 'expo-source'))).toBe(false);
  });
});

// A module that ships a checked-in Package.swift declares its SwiftPM packages there
// rather than in an spm.config.json, and those cover the pods its podspec names just
// as the pure-Swift branch's do.
describe('the SwiftPM packages a checked-in manifest declares', () => {
  const logs = captureConsole();
  let manifest;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-manifest-deps-plugin-');
    const outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const imageRoot = path.join(tmp, 'expo-image');
    const image = pureSwiftModule(
      imageRoot,
      'ExpoImage',
      spec(
        "  s.dependency 'ExpoModulesCore'",
        "  s.dependency 'SDWebImage'",
        "  s.dependency 'libavif/libdav1d'",
        "  s.dependency 'SomeUnmappedPod'"
      )
    );
    fs.writeFileSync(
      path.join(imageRoot, 'Package.swift'),
      '// swift-tools-version: 6.0\n// checked in by the module\n'
    );
    const remote = (identity, url, version) => ({
      sourceControl: [
        {
          identity,
          location: { remote: [{ urlString: url }] },
          productFilter: null,
          requirement: { exact: [version] },
        },
      ],
    });
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'ExpoImage',
        dependencies: [
          remote('sdwebimage', 'https://github.com/SDWebImage/SDWebImage.git', '5.21.6'),
          remote('libavif-xcode', 'https://github.com/SDWebImage/libavif-Xcode.git', '1.0.0'),
        ],
        products: [{ name: 'ExpoImage', type: { library: ['automatic'] }, targets: ['ExpoImage'] }],
        targets: [
          {
            name: 'ExpoImage',
            type: 'regular',
            path: 'ios',
            dependencies: [
              { product: ['SDWebImage', 'SDWebImage', null, null] },
              { product: ['libavif', 'libavif-Xcode', null, null] },
            ],
          },
        ],
      })
    );

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-image', [['ExpoImage', image]]]])
    );
    providerWrittenTo(outDir);
    runPlugin(tmp);
    manifest = fs.readFileSync(
      path.join(outDir, 'expo', 'expo-source', 'ExpoImage', 'Package.swift'),
      'utf8'
    );
  });

  afterAll(restoreModuleMocks);

  it('mirrors them into the generated manifest', () => {
    expect(manifest).toContain(
      '.package(url: "https://github.com/SDWebImage/SDWebImage.git", exact: "5.21.6"),'
    );
    expect(manifest).toContain('.product(name: "libavif", package: "libavif-Xcode"),');
  });

  it('counts them as counterparts of the pods its podspec depends on', () => {
    const report = printed(logs.warn);
    expect(report).toContain('warning: Expo module "expo-image" (pod ExpoImage)');
    expect(report).toContain('SomeUnmappedPod');
    expect(report).not.toContain('SDWebImage');
    // The podspec asks for `libavif/libdav1d` and the check matches on the root name,
    // as CocoaPods does — the mirrored product is `libavif`, whatever its package is
    // called.
    expect(report).not.toContain('libavif');
  });
});

describe('a pure-Swift package shipping a companion pod', () => {
  const logs = captureConsole();
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-companion-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const camera = pureSwiftModule(
      path.join(tmp, 'expo-camera'),
      'ExpoCamera',
      spec("  s.platforms = { :ios => '16.4' }")
    );

    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        [
          'expo-camera',
          [
            ['ExpoCamera', camera],
            ['ExpoCameraBarcodeScanning', camera],
          ],
        ],
      ])
    );
    thrown = thrownBy(() => runPlugin(tmp));
  });

  afterAll(restoreModuleMocks);

  it('emits the single target the pure-Swift branch builds', () => {
    const report = printed(logs.log);
    expect(report).toContain('source pure-Swift (1): ExpoCamera\n');
  });

  // The branch emits one target, for the first pod. Marking the rest of the package
  // emitted too would drop the companion out of the install with no diagnostic at
  // all — it fails at runtime with "Cannot find native module" instead.
  it('reports the companion pod it does not build', () => {
    const report = printed(logs.error);
    expect(report).toContain('ExpoCameraBarcodeScanning');
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported.map((u) => u.podName)).toEqual(['ExpoCameraBarcodeScanning']);
  });
});

// expo-camera is the shape: one checked-in manifest, two products, one pod. The
// barcode scanner is a companion product autolinking never resolves as a pod, so
// only the manifest links it.
describe('a checked-in manifest declaring a companion product', () => {
  const logs = captureConsole();
  let manifest;
  let thrown;

  beforeAll(() => {
    const tmp = makeTempDir('expo-spm-manifest-multipod-');
    const outDir = path.join(tmp, 'out');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const cameraRoot = path.join(tmp, 'expo-camera');
    const camera = pureSwiftModule(cameraRoot, 'ExpoCamera', spec());
    fs.mkdirSync(path.join(camera, 'barcode-scanning'), { recursive: true });
    fs.writeFileSync(path.join(camera, 'barcode-scanning', 'Scanner.swift'), '// swift\n');
    fs.writeFileSync(
      path.join(cameraRoot, 'Package.swift'),
      '// swift-tools-version: 6.0\n// checked in by the module\n'
    );
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'ExpoCamera',
        dependencies: [],
        products: [
          { name: 'ExpoCamera', type: { library: ['automatic'] }, targets: ['ExpoCamera'] },
          {
            name: 'ExpoCameraBarcodeScanning',
            type: { library: ['automatic'] },
            targets: ['ExpoCameraBarcodeScanning'],
          },
        ],
        targets: [
          { name: 'ExpoCamera', type: 'regular', path: 'ios', dependencies: [] },
          {
            name: 'ExpoCameraBarcodeScanning',
            type: 'regular',
            path: 'ios/barcode-scanning',
            dependencies: [{ byName: ['ExpoCamera', null] }],
          },
        ],
      })
    );

    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-camera', [['ExpoCamera', camera]]]])
    );
    providerWrittenTo(outDir);
    thrown = thrownBy(() => runPlugin(tmp));
    manifest = fs.readFileSync(
      path.join(outDir, 'expo', 'expo-source', 'ExpoCamera', 'Package.swift'),
      'utf8'
    );
  });

  afterAll(restoreModuleMocks);

  it("mirrors a target for each of the manifest's products", () => {
    expect(manifest).toContain('name: "ExpoCamera"');
    expect(manifest).toContain('name: "ExpoCameraBarcodeScanning"');
  });

  it('covers every pod of the package, so none is reported uncovered', () => {
    const report = printed(logs.log);
    expect(report).toContain('not supported (0): —');
    expect(logs.error).not.toHaveBeenCalled();
    expect(thrown).toBeNull();
  });
});

// The gate a companion product declares in its spm.config.json. expo-camera's
// barcode scanner is the one that ships: a second product of the same package,
// linked only when the app's Podfile properties do not disable it.
describe('a product gated by an autolinkWhen condition', () => {
  const logs = captureConsole({ each: true });
  let tmp;
  let cameraRoot;

  beforeEach(() => {
    tmp = makeTempDir('expo-spm-gated-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    cameraRoot = path.join(tmp, 'expo-camera');
    const camera = pureSwiftModule(cameraRoot, 'ExpoCamera', spec());
    fs.mkdirSync(path.join(camera, 'barcode-scanning'), { recursive: true });
    fs.writeFileSync(path.join(camera, 'barcode-scanning', 'Scanner.swift'), '// swift\n');
    fs.writeFileSync(
      path.join(cameraRoot, 'Package.swift'),
      '// swift-tools-version: 6.0\n// checked in by the module\n'
    );
    runDumpPackage.mockReturnValue(
      JSON.stringify({
        name: 'ExpoCamera',
        dependencies: [],
        products: [
          { name: 'ExpoCamera', type: { library: ['automatic'] }, targets: ['ExpoCamera'] },
          {
            name: 'ExpoCameraBarcodeScanning',
            type: { library: ['automatic'] },
            targets: ['ExpoCameraBarcodeScanning'],
          },
        ],
        targets: [
          { name: 'ExpoCamera', type: 'regular', path: 'ios', dependencies: [] },
          {
            name: 'ExpoCameraBarcodeScanning',
            type: 'regular',
            path: 'ios/barcode-scanning',
            dependencies: [{ byName: ['ExpoCamera', null] }],
          },
        ],
      })
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-camera', [['ExpoCamera', camera]]]])
    );
  });

  afterEach(() => {
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  /** The properties are read off a real file, through the real reader. */
  const run = ({ metadata, properties = null, autolinking }) => {
    withPodfileProperties(tmp, properties);
    prebuiltMetadata.mockReturnValue(metadata);
    providerWrittenTo(path.join(tmp, 'out'));
    const result = runPlugin(tmp, autolinking ? { autolinking } : {});
    return { result, report: printed(logs.log) };
  };

  const cameraMetadata = (gate) => ({
    ExpoCamera: metadataEntry(cameraRoot, 'ExpoCamera'),
    ExpoCameraBarcodeScanning: metadataEntry(cameraRoot, 'ExpoCameraBarcodeScanning', {
      autolinkWhen: gate,
    }),
  });
  const enabled = { 'expo.camera.barcode-scanner-enabled': 'true' };
  const disabled = { 'expo.camera.barcode-scanner-enabled': 'false' };
  const cameraProduct = { name: 'ExpoCamera', package: 'ExpoCamera' };
  const scannerProduct = { name: 'ExpoCameraBarcodeScanning', package: 'ExpoCamera' };
  const gatedOff = (label) => `gated off (1): ExpoCameraBarcodeScanning (${label})`;

  it.each([
    {
      title: 'wires the gated product when the condition is met',
      metadata: () => cameraMetadata(barcodeGate),
      properties: enabled,
      withheldBy: null,
    },
    {
      title: 'withholds the gated product, and reports it, when the condition is not met',
      metadata: () => cameraMetadata(barcodeGate),
      properties: disabled,
      withheldBy: 'expo.camera.barcode-scanner-enabled',
    },
    {
      title: 'fails open: wires a product no metadata entry names',
      metadata: () => ({ ExpoCamera: metadataEntry(cameraRoot, 'ExpoCamera') }),
      properties: disabled,
      withheldBy: null,
    },
    {
      title: "ignores a same-named product's gate in another package",
      metadata: () => ({
        ExpoCamera: metadataEntry(cameraRoot, 'ExpoCamera'),
        OtherBarcodeScanning: metadataEntry(
          path.join(tmp, 'other-camera'),
          'ExpoCameraBarcodeScanning',
          { autolinkWhen: barcodeGate }
        ),
      }),
      properties: disabled,
      withheldBy: null,
    },
    {
      title: 'wires a product gated on a pod the document declares, though no module lists it',
      metadata: () => ({
        ExpoCamera: metadataEntry(cameraRoot, 'ExpoCamera'),
        ExpoCameraBarcodeScanning: metadataEntry(cameraRoot, 'ExpoCameraBarcodeScanning', {
          autolinkWhen: { podName: 'RNWorklets' },
        }),
        RNWorklets: metadataEntry(path.join(tmp, 'react-native-worklets'), 'RNWorklets'),
      }),
      properties: null,
      withheldBy: null,
    },
    {
      title: 'withholds a product gated on a pod the document does not declare',
      metadata: () => cameraMetadata({ podName: 'RNWorklets' }),
      properties: null,
      withheldBy: 'RNWorklets',
    },
    {
      title: 'withholds a product gated on a name the document declares only as a manifest product',
      metadata: () => ({
        ...cameraMetadata({ podName: 'RNWorklets' }),
        RNWorklets: metadataEntry(path.join(tmp, 'react-native-worklets'), 'RNWorklets', {
          manifestOnly: true,
        }),
      }),
      properties: null,
      withheldBy: 'RNWorklets',
    },
    {
      title: 'wires a product gated on an npm package the app autolinks',
      metadata: () => cameraMetadata({ npmPackage: 'expo-modules-core' }),
      properties: null,
      withheldBy: null,
    },
    {
      title: 'withholds a product gated on an npm package the app does not autolink',
      metadata: () => cameraMetadata({ npmPackage: 'react-native-worklets' }),
      properties: null,
      withheldBy: 'react-native-worklets',
    },
    {
      // As CocoaPods, which reads the React Native config: the key alone counts,
      // whether or not its root is on disk.
      title: 'wires a product gated on an npm package React Native autolinks',
      metadata: () => cameraMetadata({ npmPackage: 'react-native-worklets' }),
      properties: null,
      autolinking: {
        dependencies: { 'react-native-worklets': { root: '/nonexistent/react-native-worklets' } },
      },
      withheldBy: null,
    },
    {
      title: 'matches the entry by its product name, not by its pod key',
      metadata: () => ({
        ExpoCamera: metadataEntry(cameraRoot, 'ExpoCamera'),
        ExpoCameraBarcodeScanner: metadataEntry(cameraRoot, 'ExpoCameraBarcodeScanning', {
          autolinkWhen: barcodeGate,
        }),
      }),
      properties: disabled,
      withheldBy: 'expo.camera.barcode-scanner-enabled',
    },
    {
      title: 'matches an entry naming no product by its pod key',
      metadata: () => ({
        ExpoCamera: metadataEntry(cameraRoot, 'ExpoCamera'),
        ExpoCameraBarcodeScanning: { packageRoot: cameraRoot, autolinkWhen: barcodeGate },
      }),
      properties: disabled,
      withheldBy: 'expo.camera.barcode-scanner-enabled',
    },
    {
      title: 'withholds, as CocoaPods does, a product whose condition names no recognized key',
      metadata: () => cameraMetadata({}),
      properties: null,
      withheldBy: 'unrecognized condition',
    },
  ])('$title', ({ metadata, properties, autolinking, withheldBy }) => {
    const { result, report } = run({ metadata: metadata(), properties, autolinking });

    if (withheldBy == null) {
      expect(result.productDependencies).toEqual([cameraProduct, scannerProduct]);
      expect(report).toContain('gated off (0): —');
    } else {
      expect(result.productDependencies).toEqual([cameraProduct]);
      expect(report).toContain(gatedOff(withheldBy));
    }
  });

  it('wires a product gated on an enabled value only while the property holds it', () => {
    const optIn = { podfileProperty: 'expo.camera.barcode-scanner-enabled', equals: 'true' };
    const wired = run({ metadata: cameraMetadata(optIn), properties: enabled });
    const withheld = run({ metadata: cameraMetadata(optIn), properties: disabled });

    expect(wired.result.productDependencies).toEqual([cameraProduct, scannerProduct]);
    expect(withheld.result.productDependencies).toEqual([cameraProduct]);
    expect(withheld.report).toContain(gatedOff('expo.camera.barcode-scanner-enabled'));
  });

  it('withholds a gated companion pod that only the document declares', () => {
    const [core, camera] = resolveExpoModules().modules;
    resolveExpoModules.mockReturnValue({
      modules: [core, { ...camera, pods: [camera.pods[0]] }],
      extraDependencies: [],
    });
    const { result, report } = run({ metadata: cameraMetadata(barcodeGate), properties: disabled });

    expect(result.productDependencies).toEqual([cameraProduct]);
    expect(report).toContain(gatedOff('expo.camera.barcode-scanner-enabled'));
  });

  // A withheld product is a deliberate exclusion, not a module SwiftPM cannot
  // build: its pod stays emitted, so the sync does not fail it as unsupported.
  it('does not report the withheld product as unsupported', () => {
    const { report } = run({ metadata: cameraMetadata(barcodeGate), properties: disabled });

    expect(report).toContain('not supported (0): —');
    expect(logs.error).not.toHaveBeenCalled();
  });

  // The manifest path evaluates the condition itself, so the refusal of a companion
  // its module links some other way does not apply here.
  it.each([
    { condition: 'met', properties: enabled },
    { condition: 'not met', properties: disabled },
  ])(
    'does not refuse a gated companion the manifest links when the condition is $condition',
    ({ properties }) => {
      expect(thrownBy(() => run({ metadata: cameraMetadata(barcodeGate), properties }))).toBeNull();
      expect(logs.error).not.toHaveBeenCalled();
    }
  );

  describe('when the manifest does not export the gated companion', () => {
    beforeEach(() => {
      const dumped = JSON.parse(runDumpPackage());
      const isCamera = ({ name }) => name === 'ExpoCamera';
      runDumpPackage.mockReturnValue(
        JSON.stringify({
          ...dumped,
          products: dumped.products.filter(isCamera),
          targets: dumped.targets.filter(isCamera),
        })
      );
    });

    const refusedCompanion = expect.objectContaining({
      reason: 'companion-not-exported-by-manifest',
      podName: 'ExpoCameraBarcodeScanning',
      productName: 'ExpoCameraBarcodeScanning',
      packageName: 'expo-camera',
    });

    // CocoaPods would link the companion here, so building without it would drop a
    // feature the app has under CocoaPods.
    it.each([
      { gate: 'a Podfile property', autolinkWhen: barcodeGate, properties: enabled },
      { gate: 'an npm package', autolinkWhen: { npmPackage: 'expo-modules-core' } },
      { gate: 'a pod', autolinkWhen: { podName: 'ExpoCamera' } },
    ])('fails the sync when its condition on $gate is met', ({ autolinkWhen, properties }) => {
      const thrown = thrownBy(() => run({ metadata: cameraMetadata(autolinkWhen), properties }));

      expect(thrown).toBeInstanceOf(UnsupportedModulesError);
      expect(thrown.unsupported).toEqual([refusedCompanion]);
      expect(printed(logs.error)).toContain('"ExpoCameraBarcodeScanning"');
      expect(printed(logs.error)).toContain('"expo-camera"');
    });

    it.each([
      { gate: 'a Podfile property', autolinkWhen: barcodeGate, properties: disabled },
      { gate: 'an npm package', autolinkWhen: { npmPackage: 'react-native-worklets' } },
      { gate: 'a pod', autolinkWhen: { podName: 'RNWorklets' } },
    ])(
      'links the rest of the manifest when its condition on $gate is not met',
      ({ autolinkWhen, properties }) => {
        const { result } = run({ metadata: cameraMetadata(autolinkWhen), properties });

        expect(result.productDependencies).toEqual([cameraProduct]);
        expect(logs.error).not.toHaveBeenCalled();
      }
    );

    it('fails the sync when the companion documents its package through a symlink', () => {
      const alias = path.join(tmp, 'expo-camera-alias');
      fs.symlinkSync(cameraRoot, alias, 'dir');
      const metadata = {
        ExpoCamera: metadataEntry(cameraRoot, 'ExpoCamera'),
        ExpoCameraBarcodeScanning: metadataEntry(alias, 'ExpoCameraBarcodeScanning', {
          autolinkWhen: barcodeGate,
        }),
      };

      const thrown = thrownBy(() => run({ metadata, properties: enabled }));

      expect(thrown).toBeInstanceOf(UnsupportedModulesError);
      expect(thrown.unsupported).toEqual([refusedCompanion]);
    });
  });

  // A properties file nobody can read leaves every gate unset, and an unset gate
  // links the product. Guessing it open would link what this app may exclude.
  it('fails instead of linking the gated product when the properties file is unusable', () => {
    expect(() =>
      run({ metadata: cameraMetadata(barcodeGate), properties: '{ "expo.camera' })
    ).toThrow(/Podfile\.properties\.json could not be read as Podfile properties/);
  });

  // Pins a path the real document cannot reach: `prebuiltMetadata` writes
  // `packageRoot` only from a resolved package path. Read past, the gate would
  // never line up with the module and the product would link ungated.
  it('fails the sync on an entry that documents an unusable package root', () => {
    const error = thrownBy(() =>
      run({
        metadata: {
          ExpoCamera: metadataEntry(cameraRoot, 'ExpoCamera'),
          ExpoCameraBarcodeScanning: { packageRoot: 17, autolinkWhen: barcodeGate },
        },
        properties: { 'expo.camera.barcode-scanner-enabled': 'false' },
      })
    );

    expect(error?.message).toContain(
      'entry for pod ExpoCameraBarcodeScanning has an unusable packageRoot'
    );
  });

  // The app target is a pure function of the app root, and generating the
  // registry against a second reading of it would let the two disagree.
  it('resolves the app target once', () => {
    run({ metadata: cameraMetadata(barcodeGate) });

    expect(resolveAppTarget).toHaveBeenCalledTimes(1);
  });
});

// The condition is checked only where a module ships a checked-in Package.swift.
// A gated pod reaching the plugin any other way would be linked with its
// condition ignored, so the sync refuses it whichever way the condition falls.
describe('a gated pod linked where its autolinkWhen condition is not checked', () => {
  const logs = captureConsole({ each: true });
  let tmp;
  let modules;

  beforeEach(() => {
    tmp = makeTempDir('expo-spm-unchecked-gate-');
    const podspecDirs = {
      ExpoModulesCore: pureSwiftModule(
        path.join(tmp, 'expo-modules-core'),
        'ExpoModulesCore',
        spec()
      ),
      ExpoCamera: pureSwiftModule(path.join(tmp, 'expo-camera'), 'ExpoCamera', spec()),
      ExpoScanner: pureSwiftModule(path.join(tmp, 'expo-scanner'), 'ExpoScanner', spec()),
      ExpoImage: pureSwiftModule(path.join(tmp, 'expo-image'), 'ExpoImage', spec()),
    };
    modules = Object.fromEntries(
      [
        ['expo-modules-core', 'ExpoModulesCore'],
        ['expo-camera', 'ExpoCamera'],
        ['expo-scanner', 'ExpoScanner'],
        ['expo-image', 'ExpoImage'],
      ].map(([packageName, podName]) => [
        packageName,
        { packageName, pods: [{ podName, podspecDir: podspecDirs[podName] }] },
      ])
    );
  });

  afterAll(() => {
    restoreModuleMocks();
  });

  const documented = (packageName, productName, autolinkWhen = null) =>
    metadataEntry(path.join(tmp, packageName), productName, autolinkWhen && { autolinkWhen });

  const run = ({
    packages,
    metadata,
    precompiled = [],
    properties = null,
    buildFromSource = [],
  }) => {
    withPodfileProperties(tmp, properties);
    resolveExpoModules.mockReturnValue({
      modules: ['expo-modules-core', ...packages].map((name) => modules[name]),
      extraDependencies: [],
      buildFromSource,
    });
    prebuiltMetadata.mockReturnValue(metadata);
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) => {
      if (frameworkName !== 'ExpoModulesCore' && !precompiled.includes(frameworkName)) return null;
      const release = path.join(tmp, 'release', `${frameworkName}.xcframework`);
      writeXCFrameworkInfoPlist(release, releaseStubMarker);
      return { id: frameworkName.toLowerCase(), frameworkName, flavors: { release } };
    });
    providerWrittenTo(path.join(tmp, 'out'));
    let result = null;
    const thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
    return { result, thrown, report: printed(logs.error) };
  };

  // expo-camera's real shape: `apple.podspecPath` lists ExpoCamera alone, and only the
  // document knows the barcode scanner.
  const cameraCompanion = ({ precompiled = [], autolinkWhen = barcodeGate } = {}) => ({
    packages: ['expo-camera'],
    metadata: {
      ExpoCamera: documented('expo-camera', 'ExpoCamera'),
      ExpoCameraBarcodeScanning: documented(
        'expo-camera',
        'ExpoCameraBarcodeScanning',
        autolinkWhen
      ),
    },
    precompiled,
  });
  const precompiledCompanion = () => cameraCompanion({ precompiled: ['ExpoCamera'] });

  const sourceGated = (autolinkWhen = barcodeGate) => ({
    packages: ['expo-scanner'],
    metadata: { ExpoScanner: documented('expo-scanner', 'ExpoScanner', autolinkWhen) },
  });

  const refusedPods = [
    {
      linked: 'resolved as a precompiled framework',
      gated: (autolinkWhen) => ({ ...sourceGated(autolinkWhen), precompiled: ['ExpoScanner'] }),
      podName: 'ExpoScanner',
      packageName: 'expo-scanner',
      precompiled: true,
      reported: 'precompiled',
    },
    {
      linked: 'built from source without a checked-in Package.swift',
      gated: sourceGated,
      podName: 'ExpoScanner',
      packageName: 'expo-scanner',
      precompiled: false,
      reported: 'without a checked-in Package.swift',
    },
  ];
  // Unlike a companion's, the pod's own condition is refused whatever key decides it.
  it.each(
    refusedPods.flatMap((pod) => [
      { ...pod, condition: 'met', properties: { 'expo.camera.barcode-scanner-enabled': 'true' } },
      {
        ...pod,
        condition: 'not met',
        properties: { 'expo.camera.barcode-scanner-enabled': 'false' },
      },
      { ...pod, condition: 'on a pod and not met', autolinkWhen: { podName: 'RNWorklets' } },
      {
        ...pod,
        condition: 'on an npm package and not met',
        autolinkWhen: { npmPackage: 'react-native-worklets' },
      },
    ])
  )(
    'refuses a gated pod $linked when the condition is $condition',
    ({ gated, autolinkWhen, podName, packageName, precompiled, reported, properties }) => {
      const { result, thrown, report } = run({ ...gated(autolinkWhen), properties });

      expect(result).toBeNull();
      expect(thrown).toBeInstanceOf(UnsupportedModulesError);
      expect(thrown.unsupported).toEqual([
        expect.objectContaining({
          reason: 'unchecked-autolink-condition',
          podName,
          packageName,
          productName: podName,
          precompiled,
        }),
      ]);
      expect(report).toContain(`"${podName}"`);
      expect(report).toContain(`"${packageName}"`);
      expect(report).toContain(reported);
    }
  );

  it('links an ungated precompiled pod', () => {
    const { result, thrown } = run({
      packages: ['expo-image'],
      metadata: { ExpoImage: documented('expo-image', 'ExpoImage') },
      precompiled: ['ExpoImage'],
    });

    expect(thrown).toBeNull();
    expect(result.flavoredFrameworks.map((f) => f.frameworkName)).toContain('ExpoImage');
  });

  // Autolinking never resolves a companion as a pod, so only a checked-in manifest
  // links it. Its module linked any other way leaves it out, which is right only
  // where CocoaPods leaves it out too: where its condition is not met.
  const companionPaths = [
    {
      linked: 'resolved as a precompiled framework',
      precompiled: ['ExpoCamera'],
      reported: 'its pod ExpoCamera as a precompiled XCFramework',
    },
    {
      linked: 'built from source without a checked-in Package.swift',
      precompiled: [],
      reported: 'its pod ExpoCamera from source without a checked-in Package.swift',
    },
  ];
  const scannerEnabled = { 'expo.camera.barcode-scanner-enabled': 'true' };
  const scannerDisabled = { 'expo.camera.barcode-scanner-enabled': 'false' };

  it.each(companionPaths)(
    'refuses a gated companion of a module $linked when the condition is met',
    ({ precompiled, reported }) => {
      const { result, thrown, report } = run({
        ...cameraCompanion({ precompiled }),
        properties: scannerEnabled,
      });

      expect(result).toBeNull();
      expect(thrown).toBeInstanceOf(UnsupportedModulesError);
      expect(thrown.unsupported).toEqual([
        expect.objectContaining({
          reason: 'unchecked-autolink-condition',
          podName: 'ExpoCameraBarcodeScanning',
          packageName: 'expo-camera',
          productName: 'ExpoCameraBarcodeScanning',
          precompiled: precompiled.length > 0,
        }),
      ]);
      expect(report).toContain(reported);
      expect(report).toContain('"ExpoCameraBarcodeScanning" would be left out of the app');
      expect(report).not.toContain('apple.podspecPath');
    }
  );

  it.each(companionPaths)(
    'omits a gated companion of a module $linked when the condition is not met',
    ({ precompiled }) => {
      const { result, thrown } = run({
        ...cameraCompanion({ precompiled }),
        properties: scannerDisabled,
      });

      expect(thrown).toBeNull();
      expect(JSON.stringify(result)).not.toContain('ExpoCameraBarcodeScanning');
    }
  );

  // expo-camera's default setup: the scanner property is unset, so CocoaPods links the
  // scanner, as its own XCFramework beside ExpoCamera's.
  describe('a gated companion with its own XCFramework, of a precompiled module', () => {
    const zxing = {
      url: 'https://github.com/zxingify/zxingify-objc.git',
      productName: 'ZXingObjC',
      version: { revision: '510db5f6ed293bf2f9e1905d3b8268c502f3fb55' },
    };
    const scannerFrameworks = ['ExpoCamera', 'ExpoCameraBarcodeScanning'];

    const runScanner = (options = {}) => {
      const camera = cameraCompanion({ precompiled: scannerFrameworks });
      camera.metadata.ExpoCameraBarcodeScanning.spmPackages = [zxing];
      return run({ ...camera, ...options });
    };
    const frameworkNames = (result) => result.flavoredFrameworks.map((f) => f.frameworkName);

    beforeEach(() => {
      resolveSpmDependencyFrameworks.mockImplementation((consumers) =>
        consumers.some((consumer) => consumer.spmDependencies.includes('ZXingObjC'))
          ? [{ id: 'zxingobjc', frameworkName: 'ZXingObjC' }]
          : []
      );
    });

    afterEach(restoreModuleMocks);

    it('is linked precompiled with its SwiftPM dependencies when the condition is met', () => {
      const { result, thrown } = runScanner();

      expect(thrown).toBeNull();
      expect(frameworkNames(result)).toEqual(
        expect.arrayContaining(['ExpoCamera', 'ExpoCameraBarcodeScanning', 'ZXingObjC'])
      );
      expect(resolveSpmDependencyFrameworks).toHaveBeenCalledWith(
        expect.arrayContaining([
          {
            podName: 'ExpoCameraBarcodeScanning',
            packageName: 'expo-camera',
            moduleRoot: path.join(tmp, 'expo-camera'),
            spmDependencies: ['ZXingObjC'],
            spmDependenciesWithVariants: [],
            spmDependencyVariants: {},
          },
        ])
      );
      expect(printed(logs.log)).toMatch(
        /paired runtime frameworks \(\d+\): [^\n]*ExpoCameraBarcodeScanning/
      );
      expect(logs.error).not.toHaveBeenCalled();
    });

    it('is named when it comes from another place than ExpoModulesCore', () => {
      frameworkSource.mockImplementation(({ frameworkName }) => ({
        kind: frameworkName === 'ExpoCameraBarcodeScanning' ? 'env' : 'bundled',
        dir: `/abs/${frameworkName}`,
      }));

      const { thrown } = runScanner();

      expect(thrown).toBeNull();
      expect(printed(logs.warn)).toContain(
        'ExpoCameraBarcodeScanning (expo-camera) comes from EXPO_PRECOMPILED_MODULES_PATH'
      );
    });
  });

  // The document lists every module the install holds, and an app links only some of them.
  describe('an entry whose SPM packages the plugin cannot link', () => {
    const problems = ['spmPackages[0] ("ZXingObjC") has no url.'];
    const unlinkable = (entry) => ({
      ...entry,
      npmPackage: 'expo-camera',
      spmPackageProblems: problems,
    });
    const expectRefused = (thrown, podName) => {
      expect(isPluginError(thrown)).toBe(true);
      expect(thrown.message).toContain(`Could not link pod ${podName}`);
      expect(thrown.message).toContain('spm.config.json of expo-camera');
      expect(thrown.message).toContain(problems[0]);
    };

    it('does not stop the sync when the app does not link its pod', () => {
      const { result, thrown } = run({
        packages: ['expo-image'],
        metadata: {
          ExpoImage: documented('expo-image', 'ExpoImage'),
          ExpoCamera: unlinkable(documented('expo-camera', 'ExpoCamera')),
        },
        precompiled: ['ExpoImage'],
      });

      expect(thrown).toBeNull();
      expect(result.flavoredFrameworks.map((f) => f.frameworkName)).toContain('ExpoImage');
    });

    it('fails the sync when the app links its pod', () => {
      const { thrown } = run({
        packages: ['expo-image', 'expo-camera'],
        metadata: {
          ExpoImage: documented('expo-image', 'ExpoImage'),
          ExpoCamera: unlinkable(documented('expo-camera', 'ExpoCamera')),
        },
        precompiled: ['ExpoImage', 'ExpoCamera'],
      });

      expectRefused(thrown, 'ExpoCamera');
    });

    const unlinkableCompanion = (properties) => {
      const camera = cameraCompanion({
        precompiled: ['ExpoCamera', 'ExpoCameraBarcodeScanning'],
      });
      const { ExpoCameraBarcodeScanning } = camera.metadata;
      camera.metadata.ExpoCameraBarcodeScanning = unlinkable(ExpoCameraBarcodeScanning);
      return run({ ...camera, properties });
    };

    it('fails the sync for a gated companion whose condition links it', () => {
      expectRefused(unlinkableCompanion(scannerEnabled).thrown, 'ExpoCameraBarcodeScanning');
    });

    it('does not stop the sync for a gated companion whose condition leaves it out', () => {
      const { result, thrown } = unlinkableCompanion(scannerDisabled);

      expect(thrown).toBeNull();
      expect(JSON.stringify(result)).not.toContain('ExpoCameraBarcodeScanning');
    });
  });

  // The app cannot switch a pod or npm package gate off, so refusing such a companion
  // would block every app that installs what it names.
  it.each(
    companionPaths.flatMap((companionPath) => [
      { ...companionPath, gate: 'an npm package', autolinkWhen: { npmPackage: 'expo-camera' } },
      {
        ...companionPath,
        gate: 'a pod before a Podfile property',
        autolinkWhen: { podName: 'ExpoCamera', ...barcodeGate },
      },
    ])
  )(
    'leaves out a companion gated on $gate of a module $linked with a warning when the condition is met',
    ({ precompiled, autolinkWhen }) => {
      const { result, thrown } = run({
        ...cameraCompanion({ precompiled, autolinkWhen }),
        properties: scannerEnabled,
      });

      expect(thrown).toBeNull();
      expect(JSON.stringify(result)).not.toContain('ExpoCameraBarcodeScanning');
      expect(logs.error).not.toHaveBeenCalled();
      expect(printed(logs.warn)).toContain('"ExpoCameraBarcodeScanning"');
      expect(printed(logs.warn)).toContain('"expo-camera"');
    }
  );

  it.each(
    companionPaths.flatMap((companionPath) => [
      {
        ...companionPath,
        gate: 'an npm package',
        autolinkWhen: { npmPackage: 'react-native-worklets' },
      },
      { ...companionPath, gate: 'a pod', autolinkWhen: { podName: 'RNWorklets' } },
    ])
  )(
    'omits a companion gated on $gate of a module $linked without a warning when the condition is not met',
    ({ precompiled, autolinkWhen }) => {
      const { result, thrown } = run({ ...cameraCompanion({ precompiled, autolinkWhen }) });

      expect(thrown).toBeNull();
      expect(JSON.stringify(result)).not.toContain('ExpoCameraBarcodeScanning');
      expect(printed(logs.warn)).not.toContain('ExpoCameraBarcodeScanning');
    }
  );

  // expo-modules-core ships one too, and every sync precompiles that module. The
  // document declares RNWorklets whenever react-native-worklets is installed.
  describe("expo-modules-core's worklets adapter", () => {
    const adapter = (packageRoot = path.join(tmp, 'expo-modules-core')) =>
      metadataEntry(packageRoot, 'ExpoModulesWorkletsAdapter', {
        sourceOnly: true,
        autolinkWhen: { podName: 'RNWorklets' },
      });

    it('is omitted where the app does not declare RNWorklets', () => {
      const { thrown } = run({
        packages: [],
        metadata: { ExpoModulesWorkletsAdapter: adapter() },
      });

      expect(thrown).toBeNull();
    });

    it('is left out with a warning where the app declares RNWorklets', () => {
      const { result, thrown } = run({
        packages: [],
        metadata: {
          ExpoModulesWorkletsAdapter: adapter(),
          RNWorklets: documented('react-native-worklets', 'RNWorklets'),
        },
      });

      expect(thrown).toBeNull();
      expect(result.productDependencies.map((dep) => dep.name)).not.toContain(
        'ExpoModulesWorkletsAdapter'
      );
      expect(printed(logs.warn)).toContain('"ExpoModulesWorkletsAdapter"');
      expect(printed(logs.warn)).toContain('"expo-modules-core"');
    });

    it('is named in the same warning as every other companion left out', () => {
      const camera = cameraCompanion({ autolinkWhen: { npmPackage: 'expo-camera' } });
      const { thrown } = run({
        ...camera,
        metadata: {
          ...camera.metadata,
          ExpoModulesWorkletsAdapter: adapter(),
          RNWorklets: documented('react-native-worklets', 'RNWorklets'),
        },
      });

      expect(thrown).toBeNull();
      const companionWarnings = printedWarnings(logs.warn).filter(
        (text) =>
          text.includes('ExpoModulesWorkletsAdapter') || text.includes('ExpoCameraBarcodeScanning')
      );
      expect(companionWarnings).toHaveLength(1);
      expect(companionWarnings[0]).toContain('"ExpoModulesWorkletsAdapter"');
      expect(companionWarnings[0]).toContain('"ExpoCameraBarcodeScanning"');
    });

    describe('with a supported entry in its spm.config.json', () => {
      const externalDependencies = ['React', 'ExpoModulesWorklets', 'RNWorklets'];
      const adapterEntry = () => ({
        name: 'ExpoModulesWorkletsAdapter',
        podName: 'ExpoModulesWorkletsAdapter',
        sourceOnly: true,
        platforms: ['iOS("16.4")'],
        autolinkWhen: { podName: 'RNWorklets' },
        externalDependencies,
        targets: [
          {
            type: 'objc',
            name: 'ExpoModulesWorkletsAdapter',
            path: 'ios/WorkletsAdapter',
            pattern: '**/*.{m,mm}',
            headerPattern: '**/*.h',
            dependencies: ['ExpoModulesCore', ...externalDependencies],
            linkedFrameworks: ['Foundation'],
            includeDirectories: ['.'],
          },
        ],
      });
      const adapterPackage = () =>
        path.join(tmp, 'out', 'expo', 'direct', 'ExpoModulesWorkletsAdapter');

      const adapterEmission = () => ({
        ok: {
          packageDep: { name: 'ExpoModulesWorkletsAdapter', path: adapterPackage() },
          productDeps: [
            { name: 'ExpoModulesWorkletsAdapter', package: 'ExpoModulesWorkletsAdapter' },
          ],
          spmProductNames: [],
          partlyProvidedPackages: [],
          localPackages: [],
        },
      });

      const workletsLibrary = () => path.join(tmp, 'out', 'libs', 'RNWorklets');

      beforeEach(() => {
        fs.mkdirSync(workletsLibrary(), { recursive: true });
        emitCompanionPackage.mockReset();
        emitCompanionPackage.mockImplementation(adapterEmission);
      });

      afterEach(restoreModuleMocks);

      // expo-modules-core lists ExpoModulesWorklets beside ExpoModulesCore, both precompiled.
      const runWithAdapter = ({
        packages = [],
        metadata,
        precompiled = [],
        entry = adapterEntry(),
        ...options
      } = {}) => {
        const coreRoot = path.join(tmp, 'expo-modules-core');
        fs.writeFileSync(
          path.join(coreRoot, 'spm.config.json'),
          JSON.stringify({ products: [entry] })
        );
        fs.writeFileSync(path.join(coreRoot, 'ios', 'ExpoModulesWorklets.podspec'), spec());
        modules['expo-modules-core'].pods.push({
          podName: 'ExpoModulesWorklets',
          podspecDir: path.join(coreRoot, 'ios'),
        });
        return run({
          packages,
          metadata: {
            ExpoModulesCore: documented('expo-modules-core', 'ExpoModulesCore'),
            ExpoModulesWorklets: documented('expo-modules-core', 'ExpoModulesWorklets'),
            ExpoModulesWorkletsAdapter: adapter(),
            RNWorklets: documented('react-native-worklets', 'RNWorklets'),
            ...metadata,
          },
          precompiled: ['ExpoModulesWorklets', ...precompiled],
          ...options,
        });
      };

      const leftOutWarning = () =>
        printedWarnings(logs.warn).find((text) =>
          text.includes('"ExpoModulesWorkletsAdapter" is left out of the app')
        );

      it('links the product of the package it generates where the app declares RNWorklets', () => {
        const { result, thrown } = runWithAdapter();

        expect(thrown).toBeNull();
        expect(emitCompanionPackage).toHaveBeenCalledTimes(1);
        expect(emitCompanionPackage).toHaveBeenCalledWith(
          expect.objectContaining({
            moduleRoot: path.join(tmp, 'expo-modules-core'),
            packageName: 'expo-modules-core',
            companion: expect.objectContaining({
              name: 'ExpoModulesWorkletsAdapter',
              standIns: ['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders'],
              placeholders: ['RNWorkletsHeaders'],
            }),
            headersXCFrameworks: {
              ExpoModulesCoreHeaders: '/abs/ExpoModulesCoreHeaders.xcframework',
              ExpoModulesWorkletsHeaders: '/abs/ExpoModulesWorkletsHeaders.xcframework',
            },
            outDir: path.join(tmp, 'out', 'expo'),
            reactNativeLibsDir: path.join(tmp, 'out', 'libs'),
          })
        );
        expect(result.packageDependencies).toContainEqual({
          name: 'ExpoModulesWorkletsAdapter',
          path: adapterPackage(),
        });
        expect(result.productDependencies).toContainEqual({
          name: 'ExpoModulesWorkletsAdapter',
          package: 'ExpoModulesWorkletsAdapter',
        });
        expect(printed(logs.warn)).not.toContain('ExpoModulesWorkletsAdapter');
      });

      it('is left out with the reason where its module is debug-only', () => {
        modules['expo-modules-core'].debugOnly = true;
        const { result, thrown } = runWithAdapter();

        expect(thrown).toBeNull();
        expect(emitCompanionPackage).not.toHaveBeenCalled();
        expect(result.productDependencies).not.toContainEqual(
          expect.objectContaining({ name: 'ExpoModulesWorkletsAdapter' })
        );
        expect(leftOutWarning()).toContain(
          'ExpoModulesWorkletsAdapter belongs to the debug-only module expo-modules-core'
        );
      });

      it('is generated where its documented root reaches expo-modules-core through a link', () => {
        const link = path.join(tmp, 'linked-expo-modules-core');
        fs.symlinkSync(path.join(tmp, 'expo-modules-core'), link);
        const { thrown } = runWithAdapter({
          metadata: { ExpoModulesWorkletsAdapter: adapter(link) },
        });

        expect(thrown).toBeNull();
        expect(emitCompanionPackage).toHaveBeenCalledTimes(1);
        expect(printed(logs.warn)).not.toContain('ExpoModulesWorkletsAdapter');
      });

      it('is generated without the macros where no module is built from its own Package.swift', () => {
        const { thrown } = runWithAdapter();

        expect(thrown).toBeNull();
        expect(emitCompanionPackage).toHaveBeenCalledWith(
          expect.objectContaining({ macrosPackageRoot: null })
        );
      });

      it('is left out with the reason where React Native linked no RNWorklets package', () => {
        fs.rmSync(workletsLibrary(), { recursive: true });
        fs.mkdirSync(path.join(tmp, 'expo-modules-core', 'ios', 'WorkletsAdapter'));
        emitCompanionPackage.mockImplementation(
          jest.requireActual('../direct').emitCompanionPackage
        );
        const { thrown } = runWithAdapter();

        expect(thrown).toBeNull();
        expect(leftOutWarning()).toContain(
          `ExpoModulesWorkletsAdapter's Package.swift depends on RNWorkletsHeaders, but React Native linked no RNWorklets package at ${workletsLibrary()}. react-native-worklets is not installed in the app`
        );
        expect(leftOutWarning()).not.toContain(rerunSpmUpdate);
        expect(fs.existsSync(path.join(tmp, 'out', 'expo', 'direct'))).toBe(false);
      });

      it('is left out with the reason where its headers do not resolve', () => {
        resolveHeadersXCFrameworkWithSource.mockImplementation(({ productName }) =>
          productName === 'ExpoModulesWorklets'
            ? null
            : { xcframework: `/abs/${productName}Headers.xcframework`, source: null }
        );
        const { thrown } = runWithAdapter();

        expect(thrown).toBeNull();
        expect(emitCompanionPackage).not.toHaveBeenCalled();
        expect(leftOutWarning()).toContain(
          'The plugin could not generate a package for "ExpoModulesWorkletsAdapter": Expo modules built from their own Package.swift compile against ExpoModulesWorkletsHeaders.xcframework, which was not found'
        );
        expect(leftOutWarning()).not.toContain(rerunSpmUpdate);
      });

      it('is left out with the reason where the plugin cannot generate its entry', () => {
        const entry = adapterEntry();
        entry.targets[0].compilerFlags = ['-fno-objc-arc'];
        const { thrown } = runWithAdapter({ entry });

        expect(thrown).toBeNull();
        expect(emitCompanionPackage).not.toHaveBeenCalled();
        expect(leftOutWarning()).toContain(
          'The plugin could not generate a package for "ExpoModulesWorkletsAdapter": Its target\'s compiler flag "-fno-objc-arc" is not -DNAME or -DNAME=VALUE.'
        );
        expect(leftOutWarning()).toContain(
          'If the app needs "ExpoModulesWorkletsAdapter", build the app with CocoaPods.'
        );
      });

      it('is left out with the reason where its target folder is missing', () => {
        emitCompanionPackage.mockImplementation(
          jest.requireActual('../direct').emitCompanionPackage
        );
        const { thrown } = runWithAdapter();

        expect(thrown).toBeNull();
        expect(leftOutWarning()).toContain(
          `The plugin could not generate a package for "ExpoModulesWorkletsAdapter": expo-modules-core has no folder ios/WorkletsAdapter for the ExpoModulesWorkletsAdapter target at ${path.join(tmp, 'expo-modules-core')}.`
        );
        expect(fs.existsSync(path.join(tmp, 'out', 'expo', 'direct'))).toBe(false);
      });

      it('is left out with the reason where generating its package fails', () => {
        emitCompanionPackage.mockImplementation(() => {
          throw pluginError({ what: 'The adapter needs X.', why: 'Y.', how: 'Install X.' });
        });
        const { thrown } = runWithAdapter();

        expect(thrown).toBeNull();
        expect(leftOutWarning()).toContain('The adapter needs X. Y.');
        expect(leftOutWarning()).not.toContain('Install X.');
      });

      // The pattern matches a module with no source route, so a second round links it
      // precompiled.
      it('is removed where a later round does not generate it', () => {
        modules['expo-mixed'] = {
          packageName: 'expo-mixed',
          pods: [
            {
              podName: 'ExpoMixed',
              podspecDir: mixedModule(path.join(tmp, 'expo-mixed'), 'ExpoMixed'),
            },
          ],
        };
        hasPrecompiledArtifact.mockReturnValue(true);
        emitCompanionPackage
          .mockImplementationOnce(() => {
            fs.mkdirSync(adapterPackage(), { recursive: true });
            return adapterEmission();
          })
          .mockImplementationOnce(() => {
            throw pluginError({ what: 'Not this round.' });
          });
        const { thrown } = runWithAdapter({
          packages: ['expo-mixed'],
          precompiled: ['ExpoMixed'],
          buildFromSource: ['expo-mix.*'],
        });

        expect(thrown).toBeNull();
        expect(emitCompanionPackage).toHaveBeenCalledTimes(2);
        expect(fs.existsSync(adapterPackage())).toBe(false);
      });
    });

    it('is still named when a companion gated on a Podfile property fails the sync', () => {
      const camera = cameraCompanion();
      const { thrown } = run({
        ...camera,
        metadata: {
          ...camera.metadata,
          ExpoModulesWorkletsAdapter: adapter(),
          RNWorklets: documented('react-native-worklets', 'RNWorklets'),
        },
        properties: scannerEnabled,
      });

      expect(thrown).toBeInstanceOf(UnsupportedModulesError);
      expect(thrown.unsupported).toEqual([
        expect.objectContaining({
          reason: 'unchecked-autolink-condition',
          podName: 'ExpoCameraBarcodeScanning',
        }),
      ]);
      expect(printed(logs.warn)).toContain('"ExpoModulesWorkletsAdapter"');
      expect(printed(logs.warn)).not.toContain('ExpoCameraBarcodeScanning');
    });
  });

  // Pass 2 re-emits a package's first pod when a sibling is not precompiled.
  it('reports a precompiled gated pod once when pass 2 reaches its package again', () => {
    const [scanner] = modules['expo-scanner'].pods;
    modules['expo-scanner'].pods.push({
      podName: 'ExpoScannerExtra',
      podspecDir: scanner.podspecDir,
    });

    const { thrown } = run({ ...sourceGated(), precompiled: ['ExpoScanner'] });

    expect(
      thrown.unsupported.filter((entry) => entry.reason === 'unchecked-autolink-condition')
    ).toEqual([expect.objectContaining({ podName: 'ExpoScanner', precompiled: true })]);
  });

  it('reports a gated companion of a precompiled pod once when pass 2 reaches its package again', () => {
    const [camera] = modules['expo-camera'].pods;
    modules['expo-camera'].pods.push({
      podName: 'ExpoCameraExtra',
      podspecDir: camera.podspecDir,
    });

    const { thrown } = run({ ...precompiledCompanion() });

    expect(
      thrown.unsupported.filter((entry) => entry.reason === 'unchecked-autolink-condition')
    ).toEqual([
      expect.objectContaining({ podName: 'ExpoCameraBarcodeScanning', precompiled: true }),
    ]);
  });

  it('names every refused pod in one error', () => {
    const { thrown, report } = run({
      packages: ['expo-camera', 'expo-scanner'],
      metadata: { ...precompiledCompanion().metadata, ...sourceGated().metadata },
      precompiled: ['ExpoCamera'],
    });

    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported.map((entry) => entry.podName)).toEqual([
      'ExpoCameraBarcodeScanning',
      'ExpoScanner',
    ]);
    expect(logs.error).toHaveBeenCalledTimes(1);
    expect(report).toContain('"ExpoCameraBarcodeScanning"');
    expect(report).toContain('"ExpoScanner"');
  });
});

// npm never ships the ExpoModulesJSI binary: it must be compiled against the app's
// React Native. Source packages compile against its headers XCFramework, and an app
// build phase builds, links and embeds the real framework.
describe('ExpoModulesJSI', () => {
  captureConsole();

  /**
   * Writes the expo-modules-jsi `versions`: `headers` into the headers' stamp, `autolinked`
   * into the autolinked package, and `built` into the copy the build phase's launcher reaches
   * through expo and expo-modules-core. Returns that copy's directory.
   */
  function writeJsiVersions(tmp, headersXCFramework, { headers, autolinked, built }) {
    const writePackage = (dir, name, version) => {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version }));
      return dir;
    };
    fs.writeFileSync(
      path.join(headersXCFramework, 'expo-package.json'),
      JSON.stringify({ name: 'expo-modules-jsi', version: headers })
    );
    writePackage(path.join(tmp, 'expo-modules-jsi'), 'expo-modules-jsi', autolinked);
    const expo = writePackage(path.join(tmp, 'app', 'node_modules', 'expo'), 'expo', '1.0.0');
    const core = writePackage(
      path.join(expo, 'node_modules', 'expo-modules-core'),
      'expo-modules-core',
      '1.0.0'
    );
    return writePackage(
      path.join(core, 'node_modules', 'expo-modules-jsi'),
      'expo-modules-jsi',
      built
    );
  }

  /**
   * Runs the plugin for core, expo-asset and, with `withJsi`, expo-modules-jsi. `versions`
   * stamps the headers and installs versions as `writeJsiVersions` describes.
   */
  function syncApp({ withJsi = true, headers = 'resolved', versions } = {}) {
    const tmp = makeTempDir('expo-spm-jsi-');
    const outDir = path.join(tmp, 'out');
    const headersXCFramework = path.join(tmp, 'npm', 'ExpoModulesJSIHeaders.xcframework');
    fs.mkdirSync(headersXCFramework, { recursive: true });
    fs.writeFileSync(path.join(headersXCFramework, 'Info.plist'), '<plist/>');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const jsi = pureSwiftModule(path.join(tmp, 'expo-modules-jsi'), 'ExpoModulesJSI', spec());
    const asset = pureSwiftModule(path.join(tmp, 'expo-asset'), 'ExpoAsset', spec());
    const builtJsiRoot =
      versions == null ? null : writeJsiVersions(tmp, headersXCFramework, versions);
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ...(withJsi ? [['expo-modules-jsi', [['ExpoModulesJSI', jsi]]]] : []),
        ['expo-asset', [['ExpoAsset', asset]]],
      ])
    );
    // A Debug/Release JSI pair exists, as in a monorepo prebuild or an older package.
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      ['ExpoModulesCore', 'ExpoModulesJSI'].includes(frameworkName)
        ? { id: frameworkName, frameworkName }
        : null
    );
    resolveHeadersXCFramework.mockReset();
    resolveHeadersXCFramework.mockReturnValue(headers === 'resolved' ? headersXCFramework : null);
    providerWrittenTo(outDir);
    let result = null;
    const thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
    const assetManifest = () =>
      fs.readFileSync(
        path.join(outDir, 'expo', 'expo-source', 'ExpoAsset', 'Package.swift'),
        'utf8'
      );
    return { tmp, outDir, headersXCFramework, builtJsiRoot, result, thrown, assetManifest };
  }

  afterAll(restoreModuleMocks);

  describe('when expo-modules-jsi is autolinked', () => {
    let app;

    beforeAll(() => {
      app = syncApp();
    });

    it('never links it as a precompiled framework, even when a Debug/Release pair exists', () => {
      expect(app.thrown).toBeNull();
      expect(app.result.flavoredFrameworks.map((f) => f.frameworkName)).toEqual([
        'ExpoModulesCore',
      ]);
      expect(resolvedFor('expo-modules-jsi')).toBeUndefined();
    });

    it("looks the headers up from the package's own lookup bases, into the plugin cache", () => {
      expect(resolveHeadersXCFramework).toHaveBeenCalledWith({
        packageName: 'expo-modules-jsi',
        moduleRoot: path.join(app.tmp, 'expo-modules-jsi'),
        productName: 'ExpoModulesJSI',
        cacheDir: path.join(app.tmp, 'app', 'ios', 'build', 'expo-xcframeworks'),
      });
    });

    it('emits the headers package over the resolved XCFramework', () => {
      const pkgDir = path.join(app.outDir, 'expo', 'ExpoModulesJSIHeaders');
      expect(fs.readFileSync(path.join(pkgDir, 'Package.swift'), 'utf8')).toContain(
        '.linkedFramework("ExpoModulesJSI")'
      );
      expect(fs.readlinkSync(path.join(pkgDir, 'ExpoModulesJSIHeaders.xcframework'))).toBe(
        app.headersXCFramework
      );
    });

    it('makes every emitted source package depend on the headers package', () => {
      const pkgDir = path.join(app.outDir, 'expo', 'ExpoModulesJSIHeaders');
      expect(app.assetManifest()).toContain(
        `.package(name: "ExpoModulesJSIHeaders", path: "${pkgDir}")`
      );
      expect(app.assetManifest()).toContain(
        '.product(name: "ExpoModulesJSIHeaders", package: "ExpoModulesJSIHeaders")'
      );
    });

    it('adds the build phase', () => {
      expect(app.result.scriptPhases.map((p) => p.id)).toContain('expo-modules-jsi.build');
    });
  });

  describe('when its headers are missing everywhere', () => {
    it('fails the sync, saying what is missing, why it is needed and how to get it', () => {
      const { thrown } = syncApp({ headers: 'missing' });
      expect(thrown).toBeInstanceOf(Error);
      expect(thrown.message).toContain('ExpoModulesJSIHeaders');
      expect(thrown.message).toMatch(/only the headers/);
      expect(thrown.message).toMatch(/reinstall/i);
      expect(thrown.message).toContain(
        'From the Expo repository root, build the headers with `node tools/bin/expotools.js prebuild expo-modules-jsi`'
      );
    });
  });

  // The build phase compiles the framework from the installed sources, so headers of another
  // version leave a source package referencing a symbol the framework lacks.
  describe('when its headers are stamped with a version', () => {
    it('fails the sync when the autolinked expo-modules-jsi is another version', () => {
      const app = syncApp({ versions: { headers: '2.0.0', autolinked: '1.0.0', built: '2.0.0' } });
      expect(app.thrown).toBeInstanceOf(Error);
      for (const part of [app.headersXCFramework, '2.0.0', '1.0.0']) {
        expect(app.thrown.message).toContain(part);
      }
      expect(app.thrown.message).toContain(path.join(app.tmp, 'expo-modules-jsi'));
      expect(app.thrown.message).toMatch(/et prebuild expo-modules-jsi/);
    });

    it('fails the sync when the copy the build phase builds is another version', () => {
      const app = syncApp({ versions: { headers: '1.0.0', autolinked: '1.0.0', built: '1.1.0' } });
      expect(app.thrown).toBeInstanceOf(Error);
      expect(app.thrown.message).toContain(app.builtJsiRoot);
      expect(app.thrown.message).toContain('1.1.0');
    });

    it('syncs when every copy is that version', () => {
      const app = syncApp({ versions: { headers: '1.0.0', autolinked: '1.0.0', built: '1.0.0' } });
      expect(app.thrown).toBeNull();
    });
  });

  describe('when expo-modules-jsi is not autolinked', () => {
    let app;

    beforeAll(() => {
      app = syncApp({ withJsi: false });
    });

    it('adds no headers package, no dependency on one and no build phase', () => {
      expect(app.thrown).toBeNull();
      expect(resolveHeadersXCFramework).not.toHaveBeenCalled();
      expect(fs.existsSync(path.join(app.outDir, 'expo', 'ExpoModulesJSIHeaders'))).toBe(false);
      expect(app.assetManifest()).not.toContain('ExpoModulesJSIHeaders');
      expect(app.result.scriptPhases.map((p) => p.id)).not.toContain('expo-modules-jsi.build');
    });
  });
});

describe('a precompiled expo-widgets whose widget extension references its source package', () => {
  const logs = captureConsole({ each: true });

  afterEach(() => {
    emitDirectPackage.mockReset();
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  /** Syncs expo-widgets with an artifact, and a checked-in manifest when `withManifest`. */
  function sync({ withManifest }) {
    const tmp = makeTempDir('expo-spm-widgets-');
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const moduleRoot = path.join(tmp, 'expo-widgets');
    const podspecDir = mixedModule(moduleRoot, 'ExpoWidgets');
    if (withManifest) {
      fs.writeFileSync(path.join(moduleRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
      runDumpPackage.mockReturnValue(
        dumpedManifest('expo-widgets', 'ExpoWidgets', { onCoreHeaders: true })
      );
    }
    const project = path.join(tmp, 'app', 'ios', 'App.xcodeproj');
    fs.mkdirSync(project, { recursive: true });
    fs.writeFileSync(
      path.join(project, 'project.pbxproj'),
      'relativePath = build/generated/autolinking/expo/direct/expo-widgets;\n'
    );
    resolveExpoModules.mockReturnValue(
      modulesOf([coreAt(core), ['expo-widgets', [['ExpoWidgets', podspecDir]]]])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoWidgets: metadataEntry(moduleRoot, 'ExpoWidgets'),
    });
    hasPrecompiledArtifact.mockReturnValue(true);
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) => ({
      id: frameworkName,
      frameworkName,
    }));
    emitDirectPackage.mockReturnValue({
      ok: {
        packageDep: { name: 'expo-widgets', path: moduleRoot },
        productDeps: [{ name: 'ExpoWidgets', package: 'expo-widgets' }],
        spmProductNames: [],
        partlyProvidedPackages: [],
      },
    });
    providerWrittenTo(path.join(tmp, 'out'));
    let result = null;
    const thrown = thrownBy(() => {
      result = runPlugin(tmp);
    });
    return {
      thrown,
      project,
      frameworks: result?.flavoredFrameworks.map((f) => f.frameworkName).sort(),
    };
  }

  it('is built from its checked-in manifest, though it has an artifact', () => {
    const { thrown, frameworks } = sync({ withManifest: true });
    expect(thrown).toBeNull();
    expect(frameworks).toEqual(['ExpoModulesCore']);
    expect(emitDirectPackage).toHaveBeenCalledWith(
      expect.objectContaining({ packageName: 'expo-widgets' })
    );
    expect(printed(logs.log)).toContain('source via direct checked-in manifest (1): expo-widgets');
  });

  it('fails the sync naming the widget extension, not buildFromSource, when it cannot be built from source', () => {
    const { thrown, project } = sync({ withManifest: false });
    expect(thrown).toBeInstanceOf(UnsupportedModulesError);
    expect(thrown.unsupported).toEqual([
      expect.objectContaining({
        reason: 'build-from-source-unsupported',
        podName: 'ExpoWidgets',
        cause: expect.objectContaining({ reason: 'mixed-no-manifest' }),
      }),
    ]);
    const error = printed(logs.error);
    expect(error).toContain(project);
    expect(error).toContain('build/generated/autolinking/expo/direct/expo-widgets');
    expect(error).not.toContain('listed in buildFromSource');
    expect(error).not.toContain('Remove "expo-widgets"');
    expect(error).toContain('Report it at https://github.com/expo/expo/issues');
  });
});

describe('the xcconfig of the widget extension', () => {
  captureConsole({ each: true });

  afterEach(() => {
    emitDirectPackage.mockReset();
    runDumpPackage.mockReset();
    restoreModuleMocks();
  });

  const spmPackage = (productName) => ({
    url: `https://example.com/${productName}.git`,
    productName,
    version: { exact: '1.0.0' },
  });
  const rnCoreBinaries = [
    '"$(RN_SPM_REACT_BINARY)"',
    '"$(RN_SPM_REACT_NATIVE_DEPENDENCIES_BINARY)"',
    '"$(RN_SPM_HERMES_BINARY)"',
  ];

  /**
   * Syncs an app with expo-widgets (depending on ExpoModulesCore and ExpoUI, which links the
   * UILib Swift package) and expo-file-system (linking FsLib), which the widget does not use.
   * Every pod is precompiled, except ExpoWidgets when `widgetsFromSource`.
   */
  function sync({ widgetsFromSource }) {
    const tmp = makeTempDir('expo-spm-widget-xcconfig-');
    fs.mkdirSync(path.join(tmp, 'app', 'ios'), { recursive: true });
    const core = pureSwiftModule(path.join(tmp, 'expo-modules-core'), 'ExpoModulesCore', spec());
    const uiRoot = path.join(tmp, 'expo-ui');
    const ui = pureSwiftModule(uiRoot, 'ExpoUI', spec("  s.dependency 'ExpoModulesCore'"));
    const fileSystemRoot = path.join(tmp, 'expo-file-system');
    const fileSystem = pureSwiftModule(
      fileSystemRoot,
      'ExpoFileSystem',
      spec("  s.dependency 'ExpoModulesCore'")
    );
    const widgetsRoot = path.join(tmp, 'expo-widgets');
    const widgets = pureSwiftModule(
      widgetsRoot,
      'ExpoWidgets',
      spec("  s.dependency 'ExpoModulesCore'", "  s.dependency 'ExpoUI'")
    );
    if (widgetsFromSource) {
      fs.writeFileSync(path.join(widgetsRoot, 'Package.swift'), '// swift-tools-version: 6.0\n');
      runDumpPackage.mockReturnValue(
        dumpedManifest('expo-widgets', 'ExpoWidgets', { onCoreHeaders: true })
      );
      emitDirectPackage.mockReturnValue({
        ok: {
          packageDep: { name: 'expo-widgets', path: widgetsRoot },
          productDeps: [{ name: 'ExpoWidgets', package: 'expo-widgets' }],
          spmProductNames: [],
          partlyProvidedPackages: [],
        },
      });
    }
    resolveExpoModules.mockReturnValue(
      modulesOf([
        coreAt(core),
        ['expo-file-system', [['ExpoFileSystem', fileSystem]]],
        ['@expo/ui', [['ExpoUI', ui]]],
        ['expo-widgets', [['ExpoWidgets', widgets]]],
      ])
    );
    prebuiltMetadata.mockReturnValue({
      ExpoUI: metadataEntry(uiRoot, 'ExpoUI', { spmPackages: [spmPackage('UILib')] }),
      ExpoFileSystem: metadataEntry(fileSystemRoot, 'ExpoFileSystem', {
        spmPackages: [spmPackage('FsLib')],
      }),
    });
    resolveFlavoredFramework.mockImplementation(({ frameworkName }) =>
      widgetsFromSource && frameworkName === 'ExpoWidgets'
        ? null
        : { id: frameworkName, frameworkName }
    );
    resolveSpmDependencyFrameworks.mockReturnValue([
      { id: 'expo-fs-lib', frameworkName: 'FsLib' },
      { id: 'expo-ui-lib', frameworkName: 'UILib' },
    ]);
    providerWrittenTo(path.join(tmp, 'out'));
    const thrown = thrownBy(() => runPlugin(tmp));
    const xcconfig = path.join(tmp, 'app', 'ios', 'ExpoSPM', 'ExpoWidgetsExtension.xcconfig');
    return { tmp, thrown, xcconfig };
  }

  const linkerFlags = (xcconfig) => {
    const lines = fs
      .readFileSync(xcconfig, 'utf8')
      .split('\n')
      .filter((line) => /^OTHER_LDFLAGS\b/.test(line));
    expect(lines).toHaveLength(1);
    return lines[0].replace(/^OTHER_LDFLAGS\s*=\s*/, '').split(' ');
  };

  it('includes the React Native SwiftPM xcconfig', () => {
    const { thrown, xcconfig } = sync({ widgetsFromSource: false });
    expect(thrown).toBeNull();
    expect(fs.readFileSync(xcconfig, 'utf8').split('\n')).toContain(
      '#include "../ReactNativeSPM/ReactNativeSPM.xcconfig"'
    );
  });

  it('links only the frameworks of a precompiled ExpoWidgets and its dependencies', () => {
    const { thrown, xcconfig } = sync({ widgetsFromSource: false });
    expect(thrown).toBeNull();
    expect(linkerFlags(xcconfig)).toEqual([
      '-ObjC',
      ...rnCoreBinaries,
      '"$(RN_SPM_EXPOMODULESCORE_BINARY)"',
      '"$(RN_SPM_EXPOUI_BINARY)"',
      '"$(RN_SPM_EXPOWIDGETS_BINARY)"',
      '"$(RN_SPM_EXPO_UI_LIB_BINARY)"',
    ]);
  });

  it('links only the frameworks the dependencies of a source ExpoWidgets need', () => {
    const { thrown, xcconfig } = sync({ widgetsFromSource: true });
    expect(thrown).toBeNull();
    expect(linkerFlags(xcconfig)).toEqual([
      '-ObjC',
      ...rnCoreBinaries,
      '"$(RN_SPM_EXPOMODULESCORE_BINARY)"',
      '"$(RN_SPM_EXPOUI_BINARY)"',
      '"$(RN_SPM_EXPO_UI_LIB_BINARY)"',
    ]);
  });

  it('leaves an unchanged xcconfig untouched on the next sync', () => {
    const { tmp, xcconfig } = sync({ widgetsFromSource: false });
    const past = new Date('2020-01-01T00:00:00Z');
    fs.utimesSync(xcconfig, past, past);
    expect(thrownBy(() => runPlugin(tmp))).toBeNull();
    expect(fs.statSync(xcconfig).mtime).toEqual(past);
  });
});
