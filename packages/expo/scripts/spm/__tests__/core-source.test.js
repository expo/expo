'use strict';

const fs = require('fs');
const path = require('path');

jest.mock('../cli', () => ({
  resolveExpoModules: jest.fn(),
  prebuiltMetadata: jest.fn(() => ({})),
  generateModulesProvider: jest.fn(),
  runDumpPackage: jest.fn(),
}));
// Every module has precompiled artifacts, so only the core mode decides how one is linked.
jest.mock('../flavored-frameworks', () => ({
  ...jest.requireActual('../flavored-frameworks'),
  resolveFlavoredFramework: jest.fn(({ frameworkName }) => ({
    id: frameworkName,
    frameworkName,
    flavors: {},
  })),
  hasPrecompiledArtifact: jest.fn(() => true),
  resolveSpmDependencyFrameworks: jest.fn(() => []),
  prepareCompileInterfaces: jest.fn(() => '/abs/interfaces'),
  frameworkSource: jest.fn(() => null),
  resolveHeadersXCFramework: jest.fn(({ moduleRoot }) => path.join(moduleRoot, 'prebuilds')),
}));

const { generateModulesProvider, resolveExpoModules, runDumpPackage } = require('../cli');
const {
  captureConsole,
  makeTempDir,
  printed,
  removeTempDirs,
  runPlugin,
  spec,
  thrownBy,
} = require('./helpers');

afterAll(removeTempDirs);

const react = {
  packageRef: { name: 'ReactNative', path: '/abs/xcframeworks' },
  products: [{ name: 'ReactHeaders', package: 'ReactNative' }],
};

const target = (name, targetPath, dependencies = [], fields = {}) => ({
  name,
  type: 'regular',
  path: targetPath,
  dependencies,
  ...fields,
});
const productDependency = (name) => ({ product: [name, name, null, null] });
const dumped = (name, product, targets) => ({
  name,
  platforms: [{ platformName: 'ios', version: '16.4' }],
  dependencies: [],
  products: [{ name: product, type: { library: ['automatic'] }, targets: [product] }],
  targets,
});

const CORE_MANIFEST = dumped('expo-modules-core', 'ExpoModulesCore', [
  target('ExpoModulesCore_common_cpp', 'common/cpp', [], {
    sources: ['fabric'],
    publicHeadersPath: 'include',
  }),
  target('ExpoModulesCoreObjC', 'ios/ExpoModulesCoreObjC', [], { publicHeadersPath: 'include' }),
  target('ExpoModulesCore', 'ios/ExpoModulesCore'),
]);
const CORE_SPM_CONFIG = {
  products: [
    {
      name: 'ExpoModulesCore',
      targets: [
        { type: 'cpp', name: 'ExpoModulesCore_common_cpp', includeDirectories: ['.'] },
        {
          type: 'cpp',
          name: 'ExpoModulesCoreObjC',
          dependencies: ['React', 'ExpoModulesCore_common_cpp'],
          compilerFlags: {
            common: [
              '-DEXPO_MODULES_CORE_VERSION=${PACKAGE_VERSION}',
              '-DREACT_NATIVE_TARGET_VERSION=${REACT_NATIVE_MINOR_VERSION}',
            ],
          },
        },
        {
          type: 'swift',
          name: 'ExpoModulesCore',
          dependencies: ['React', 'ExpoModulesCore_common_cpp', 'ExpoModulesCoreObjC'],
          linkedFrameworks: ['UIKit'],
        },
      ],
    },
    { name: 'ExpoModulesWorkletsAdapter', sourceOnly: true, targets: [] },
  ],
};

/** An app at `<tmp>/app` with expo-modules-core, expo-modules-jsi and one module per route. */
function makeApp() {
  const tmp = makeTempDir('expo-spm-core-source-');
  const write = (file, contents) => {
    fs.mkdirSync(path.dirname(path.join(tmp, file)), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, file),
      typeof contents === 'string' ? contents : JSON.stringify(contents)
    );
  };
  const manifests = new Map();
  const addModule = (packageName, podName, { manifest, source = 'A.swift', ...fields } = {}) => {
    write(`${packageName}/package.json`, { name: packageName, version: '59.0.6' });
    write(`${packageName}/ios/${source}`, '');
    write(`${packageName}/ios/${podName}.podspec`, spec());
    if (manifest != null) {
      write(`${packageName}/Package.swift`, '');
      manifests.set(path.join(tmp, packageName), manifest);
    }
    const podspecDir = path.join(tmp, packageName, 'ios');
    return { packageName, pods: [{ podName, podspecDir }], ...fields };
  };
  const core = addModule('expo-modules-core', 'ExpoModulesCore', { manifest: CORE_MANIFEST });
  write('expo-modules-core/spm.config.json', CORE_SPM_CONFIG);
  write('expo-modules-core/node_modules/expo-modules-macros/package.json', {});
  write('expo-modules-core/node_modules/expo-modules-macros/Package.swift', '');
  write('expo-modules-core/node_modules/expo-modules-macros/apple/ExpoModulesMacros', '');
  write('app/node_modules/react-native/package.json', { version: '0.89.1' });
  const jsi = addModule('expo-modules-jsi', 'ExpoModulesJSI');
  write('expo-modules-jsi/prebuilds/ios-arm64/arm64-apple-ios.spi.swiftinterface', '');
  const modules = [
    core,
    jsi,
    addModule('expo-direct', 'ExpoDirect', {
      manifest: dumped('expo-direct', 'ExpoDirect', [
        target('ExpoDirect', 'ios', [
          productDependency('ExpoModulesCoreHeaders'),
          productDependency('ExpoUIHeaders'),
        ]),
      ]),
    }),
    addModule('@expo/ui', 'ExpoUI', {
      manifest: dumped('expo-ui', 'ExpoUI', [
        target('ExpoUI', 'ios', [productDependency('ExpoModulesCoreHeaders')]),
      ]),
    }),
    addModule('expo-mirrored', 'ExpoMirrored', {
      manifest: dumped('expo-mirrored', 'ExpoMirrored', [target('ExpoMirrored', 'ios')]),
    }),
    addModule('expo-swift', 'ExpoSwift'),
  ];
  runDumpPackage.mockImplementation((root) => JSON.stringify(manifests.get(root)));
  const setModules = (list, buildFromSource = []) =>
    resolveExpoModules.mockReturnValue({ modules: list, extraDependencies: [], buildFromSource });
  setModules(modules);
  generateModulesProvider.mockImplementation(() => {
    write('out/expo/ExpoModulesProvider.swift', 'ExpoModule.self\n');
    return path.join(tmp, 'out/expo/ExpoModulesProvider.swift');
  });
  return {
    tmp,
    modules,
    addModule,
    setModules,
    read: (file) => fs.readFileSync(path.join(tmp, 'out/expo', file), 'utf8'),
  };
}

describe('with React Native built from source', () => {
  const logs = captureConsole({ each: true });
  let app;
  beforeEach(() => {
    app = makeApp();
  });
  const sync = (context) => runPlugin(app.tmp, { react, core: 'source', ...context });

  it('links no precompiled framework, though every module has one', () => {
    const { flavoredFrameworks, productDependencies } = sync();
    expect(flavoredFrameworks).toEqual([]);
    expect(productDependencies.map(({ name }) => name).sort()).toEqual([
      'ExpoDirect',
      'ExpoMirrored',
      'ExpoModulesCore',
      'ExpoSwift',
      'ExpoSwiftHeaders',
      'ExpoUI',
    ]);
  });

  it('generates a package that builds ExpoModulesCore from its sources', () => {
    sync();
    const pkg = 'expo-source/expo-modules-core';
    const manifest = app.read(`${pkg}/Package.swift`);
    expect(manifest).toContain('path: "root/common/cpp",\n            sources: ["fabric"]');
    expect(manifest).toContain('.define("EXPO_MODULES_CORE_VERSION", to: "59.0.6")');
    expect(manifest).toContain('.define("REACT_NATIVE_TARGET_VERSION", to: "89")');
    expect(manifest).toContain('.product(name: "ReactHeaders", package: "ReactNative")');
    expect(manifest).toContain('.product(name: "ExpoModulesMacrosPlugin"');
    expect(manifest).toContain('swiftLanguageModes: [.v6]');
    expect(manifest).not.toContain('ExpoModulesWorkletsAdapter');
    expect(app.read(`${pkg}/ExpoModulesCore/ExpoModulesCore+Exports.swift`)).toContain(
      [
        '@_exported import UIKit',
        '@_exported import ExpoModulesCore_common_cpp',
        '@_exported import ExpoModulesCoreObjC',
      ].join('\n')
    );
    const sources = path.join(app.tmp, 'out/expo', pkg, 'ExpoModulesCore');
    expect(path.resolve(sources, fs.readlinkSync(path.join(sources, 'src')))).toBe(
      path.join(app.tmp, 'expo-modules-core/ios/ExpoModulesCore')
    );
  });

  it('points each headers stand-in at the package that builds its product', () => {
    sync();
    const core = app.read('direct/ExpoModulesCoreHeaders/Package.swift');
    expect(core).toContain(
      '.package(name: "expo-modules-core", path: "../../expo-source/expo-modules-core")'
    );
    expect(core).toContain('.product(name: "ExpoModulesCore", package: "expo-modules-core")');
    expect(core).not.toContain('binaryTarget');
    const ui = app.read('direct/ExpoUIHeaders/Package.swift');
    expect(ui).toContain('.package(name: "expo-ui", path: "../@expo/ui")');
    expect(ui).toContain('.product(name: "ExpoUI", package: "expo-ui")');
  });

  it.each(['ExpoSwift', 'expo-mirrored'])('compiles %s against that ExpoModulesCore', (name) => {
    sync();
    const manifest = app.read(`expo-source/${name}/Package.swift`);
    expect(manifest).toContain('.product(name: "ExpoModulesCore", package: "expo-modules-core")');
    expect(manifest).not.toContain('"-F"');
    expect(manifest).not.toContain('-load-plugin-executable');
    const define = '-DEXPO_MODULES_CORE_FROM_SOURCE=1';
    expect(manifest).toContain(`cxxSettings: [.unsafeFlags(["${define}"])`);
    expect(manifest).toContain(`swiftSettings: [.unsafeFlags(["-Xcc", "${define}"])`);
  });

  it('gives the app target a module map for each Swift module', () => {
    const { packageDependencies, productDependencies } = sync();
    const name = 'ExpoSwiftHeaders';
    const pkg = `expo-source/${name}`;
    expect(packageDependencies).toContainEqual({
      name,
      path: path.join(app.tmp, 'out/expo', pkg),
    });
    expect(productDependencies).toContainEqual({ name, package: name });
    const include = path.join(app.tmp, 'out/expo', pkg, name, 'include');
    expect(fs.readdirSync(include).sort()).toEqual([
      'ExpoDirect',
      'ExpoMirrored',
      'ExpoModulesCore',
      'ExpoSwift',
      'ExpoUI',
      'module.modulemap',
    ]);
    expect(app.read(`${pkg}/${name}/include/ExpoUI/module.modulemap`)).toContain(
      'module ExpoUI {\n  header "ExpoUI-Swift.h"'
    );
    expect(app.read(`${pkg}/${name}/include/ExpoUI/ExpoUI-Swift.h`)).toContain(
      '#import <ExpoUI-Swift.h>'
    );
  });

  it('removes the module map of a module that is no longer linked', () => {
    const moduleMap = path.join(
      app.tmp,
      'out/expo/expo-source/ExpoSwiftHeaders/ExpoSwiftHeaders/include/ExpoSwift/module.modulemap'
    );
    sync();
    expect(fs.existsSync(moduleMap)).toBe(true);
    app.setModules(app.modules.filter(({ packageName }) => packageName !== 'expo-swift'));
    sync();
    expect(fs.existsSync(moduleMap)).toBe(false);
  });

  it.each([
    ['expo-source/expo-modules-core', 'ExpoModulesCore'],
    ['direct/ExpoUIHeaders', 'ExpoUI'],
  ])('gives the packages that depend on %s the framework path of its Swift header', (pkg, name) => {
    sync();
    expect(app.read(`${pkg}/Package.swift`)).toMatch(
      new RegExp(`\\.library\\(name: "\\w+", targets: \\[.*"${name}SwiftHeader"\\]\\)`)
    );
    expect(app.read(`${pkg}/${name}SwiftHeader/include/${name}/${name}-Swift.h`)).toContain(
      `@import ${name};`
    );
  });

  it('accepts a buildFromSource entry that names ExpoModulesCore', () => {
    app.setModules(app.modules, ['ExpoModulesCore']);
    expect(sync().flavoredFrameworks).toEqual([]);
  });

  it('fails for a module that only its precompiled framework could link', () => {
    app.setModules([
      ...app.modules,
      app.addModule('expo-mixed', 'ExpoMixed', { source: 'ExpoMixed.mm' }),
    ]);
    expect(thrownBy(sync)?.unsupported).toEqual([
      expect.objectContaining({ podName: 'ExpoMixed', reason: 'build-from-source-unsupported' }),
    ]);
    expect(printed(logs.error)).toContain('Because React Native is built from source');
    expect(printed(logs.error)).not.toContain('expotools.js prebuild');
  });

  it('fails for a debug-only module', () => {
    app.setModules([
      ...app.modules,
      app.addModule('expo-dev-menu', 'EXDevMenu', { debugOnly: true }),
    ]);
    expect(thrownBy(sync)?.message).toContain('EXDevMenu (expo-dev-menu) cannot be linked');
  });

  it('fails for a stand-in whose module is not autolinked', () => {
    app.setModules(app.modules.filter(({ packageName }) => packageName !== '@expo/ui'));
    expect(thrownBy(sync)?.message).toContain('ExpoUIHeaders, but @expo/ui is not autolinked');
  });

  it.each([undefined, 'prebuilt'])('links the precompiled frameworks when core is %s', (core) => {
    const { flavoredFrameworks } = sync({ core });
    expect(flavoredFrameworks.map(({ id }) => id)).toContain('ExpoModulesCore');
    expect(fs.existsSync(path.join(app.tmp, 'out/expo/expo-source'))).toBe(false);
  });
});
