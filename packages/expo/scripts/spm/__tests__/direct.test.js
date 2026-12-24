'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

jest.mock('../cli', () => ({
  runDumpPackage: jest.fn(() =>
    JSON.stringify({ name: 'ExpoHaptics', products: [{ name: 'ExpoHaptics' }] })
  ),
}));

const { runDumpPackage } = require('../cli');
const { isPluginError } = require('../diagnostics');
const {
  companionPackage,
  dumpModuleManifest,
  emitCompanionPackage,
  emitDirectPackage,
  headersStandInsOf,
  rnLibraryPlaceholdersOf,
  settingsPackagesOf,
} = require('../direct');
const { rerunSpmUpdate, thrownBy } = require('./helpers');

const hapticsManifest = {
  name: 'expo-haptics',
  products: [{ name: 'ExpoHaptics' }, { name: 'ExpoHapticsExtras' }],
};

/** A dumped manifest whose one target depends on `dependencies`. */
const manifestDependingOn = (...dependencies) => ({
  name: 'expo-haptics',
  products: [{ name: 'ExpoHaptics' }],
  targets: [{ name: 'ExpoHaptics', type: 'regular', dependencies }],
});

describe('headersStandInsOf', () => {
  // Verbatim shape from `swift package dump-package` (Swift 6.4) of a manifest with
  // `.product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders")`.
  const coreHeadersProduct = {
    product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null],
  };

  it('is ExpoModulesCoreHeaders when a target depends on the ExpoModulesCoreHeaders product', () => {
    expect(
      headersStandInsOf({
        ...manifestDependingOn(),
        targets: [
          { name: 'ExpoHapticsObjC', type: 'regular', dependencies: [] },
          { name: 'ExpoHaptics', type: 'regular', dependencies: [coreHeadersProduct] },
        ],
      })
    ).toEqual(['ExpoModulesCoreHeaders']);
  });

  // `.byName(name:)` and a bare string both dump as `byName`; SwiftPM resolves the name to
  // a product of a package dependency when no target has it.
  it.each([
    ['without a condition', { byName: ['ExpoModulesCoreHeaders', null] }],
    ['with a condition', { byName: ['ExpoModulesCoreHeaders', { platformNames: ['ios'] }] }],
  ])('is ExpoModulesCoreHeaders for a dependency by name %s', (_, dependency) => {
    expect(headersStandInsOf(manifestDependingOn(dependency))).toEqual(['ExpoModulesCoreHeaders']);
  });

  it.each([
    ['no target dependencies', manifestDependingOn()],
    ['a dependency on another name', manifestDependingOn({ byName: ['ExpoModulesCore', null] })],
    [
      'another product',
      manifestDependingOn({ product: ['ExpoModulesCore', 'ExpoModulesCore', null, null] }),
    ],
    ['a target of that name', manifestDependingOn({ target: ['ExpoModulesCoreHeaders', null] })],
    [
      'only a package dependency',
      {
        ...manifestDependingOn(),
        dependencies: [{ fileSystem: [{ identity: 'expomodulescoreheaders' }] }],
      },
    ],
    ['no targets', { name: 'expo-haptics', products: [] }],
  ])('is empty for a manifest with %s', (_, manifest) => {
    expect(headersStandInsOf(manifest)).toEqual([]);
  });

  it.each([
    [
      'product',
      { product: ['ExpoModulesWorkletsHeaders', 'ExpoModulesWorkletsHeaders', null, null] },
    ],
    ['name', { byName: ['ExpoModulesWorkletsHeaders', null] }],
  ])(
    'is both headers packages for a %s dependency on ExpoModulesWorkletsHeaders alone',
    (_, dependency) => {
      expect(headersStandInsOf(manifestDependingOn(dependency))).toEqual([
        'ExpoModulesCoreHeaders',
        'ExpoModulesWorkletsHeaders',
      ]);
    }
  );

  it.each([
    ['product', { product: ['ExpoUIHeaders', 'ExpoUIHeaders', null, null] }],
    ['name', { byName: ['ExpoUIHeaders', null] }],
  ])(
    'is the ExpoUI headers package after the ones it depends on for a %s dependency on ExpoUIHeaders alone',
    (_, dependency) => {
      expect(headersStandInsOf(manifestDependingOn(dependency))).toEqual([
        'ExpoModulesCoreHeaders',
        'ExpoModulesWorkletsHeaders',
        'ExpoUIHeaders',
      ]);
    }
  );

  it.each([
    ['EASClientHeaders', ['ExpoModulesCoreHeaders', 'EASClientHeaders']],
    ['EXUpdatesInterfaceHeaders', ['ExpoModulesCoreHeaders', 'EXUpdatesInterfaceHeaders']],
    ['EXManifestsHeaders', ['ExpoModulesCoreHeaders', 'EXManifestsHeaders']],
    ['ExpoStructuredHeadersHeaders', ['ExpoStructuredHeadersHeaders']],
    ['ExpoMediaSessionHeaders', ['ExpoModulesCoreHeaders', 'ExpoMediaSessionHeaders']],
    ['ExpoObserveInterfaceHeaders', ['ExpoObserveInterfaceHeaders']],
  ])('is %s after the ones it depends on for a dependency on it alone', (standIn, expected) => {
    expect(
      headersStandInsOf(manifestDependingOn({ product: [standIn, standIn, null, null] }))
    ).toEqual(expected);
    expect(headersStandInsOf(manifestDependingOn({ byName: [standIn, null] }))).toEqual(expected);
  });

  it('is empty for a dependency by name that a target of the manifest has', () => {
    expect(
      headersStandInsOf({
        ...manifestDependingOn(),
        targets: [
          {
            name: 'ExpoHaptics',
            type: 'regular',
            dependencies: [{ byName: ['ExpoModulesCoreHeaders', null] }],
          },
          { name: 'ExpoModulesCoreHeaders', type: 'regular', dependencies: [] },
        ],
      })
    ).toEqual([]);
  });

  it('names each headers package once when targets depend on both', () => {
    expect(
      headersStandInsOf(
        manifestDependingOn(
          { byName: ['ExpoModulesWorkletsHeaders', null] },
          { product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null] }
        )
      )
    ).toEqual(['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders']);
  });
});

describe('dumpModuleManifest', () => {
  const moduleRoot = path.join(os.tmpdir(), 'expo-haptics');
  const dump = () => dumpModuleManifest(moduleRoot, 'expo-haptics');

  it('returns the JSON the tool printed and its parse', () => {
    const json = JSON.stringify(hapticsManifest);
    runDumpPackage.mockReturnValueOnce(json);
    expect(dump()).toEqual({ json, manifest: hapticsManifest });
    expect(runDumpPackage).toHaveBeenLastCalledWith(moduleRoot);
  });

  it('uses the JSON the parallel batch already dumped', () => {
    runDumpPackage.mockClear();
    const json = JSON.stringify(hapticsManifest);
    expect(dumpModuleManifest(moduleRoot, 'expo-haptics', { json })).toEqual({
      json,
      manifest: hapticsManifest,
    });
    expect(runDumpPackage).not.toHaveBeenCalled();
  });

  describe('when the Package.swift cannot be evaluated', () => {
    const failWith = (error) =>
      runDumpPackage.mockImplementationOnce(() => {
        throw error;
      });

    it('names the package, the first line the tool printed, and how to fix it', () => {
      const error = Object.assign(new Error('Command failed: swift package dump-package'), {
        status: 1,
        stderr: '\nerror: Invalid manifest\nPackage.swift:3:1: error: expected expression\n',
      });
      failWith(error);
      const thrown = thrownBy(dump);
      expect(thrown.message).toContain(
        "expo-haptics's Package.swift could not be evaluated: error: Invalid manifest."
      );
      expect(thrown.message).toContain('`swift package dump-package`');
      expect(thrown.message).toContain(moduleRoot);
      expect(thrown.message).toContain('xcode-select');
      expect(thrown.message).toContain(rerunSpmUpdate);
      expect(thrown.cause).toBe(error);
    });

    it('says the swift command was not found when it is missing', () => {
      failWith(Object.assign(new Error('spawnSync swift ENOENT'), { code: 'ENOENT' }));
      expect(thrownBy(dump).message).toContain(
        "expo-haptics's Package.swift could not be evaluated: the swift command was not found."
      );
    });

    it('reports a dump that failed in the parallel batch the same way', () => {
      runDumpPackage.mockClear();
      const error = Object.assign(new Error('Command failed'), {
        stderr: 'error: Invalid manifest\n',
      });
      const thrown = thrownBy(() => dumpModuleManifest(moduleRoot, 'expo-haptics', { error }));
      expect(thrown.message).toContain(
        "expo-haptics's Package.swift could not be evaluated: error: Invalid manifest."
      );
      expect(thrown.cause).toBe(error);
      expect(runDumpPackage).not.toHaveBeenCalled();
    });

    it('says what the tool printed is not a manifest', () => {
      runDumpPackage.mockReturnValueOnce('warning: not JSON');
      const thrown = thrownBy(dump);
      expect(thrown.message).toContain("expo-haptics's Package.swift could not be evaluated:");
      expect(thrown.cause).toBeInstanceOf(SyntaxError);
    });
  });
});

describe('emitDirectPackage', () => {
  const savedBuildDir = process.env.BUILD_DIR;
  let root;
  let outDir;
  let pkgDir;
  let coreHeadersXCFramework;
  let jsiHeadersPkgPath;
  let macrosPackageRoot;

  const emit = (react = null, codegenPkgPath = null) =>
    emitDirectPackage({
      moduleRoot: path.join(root, 'expo-haptics'),
      packageName: 'expo-haptics',
      outDir,
      headersXCFrameworks: { ExpoModulesCoreHeaders: coreHeadersXCFramework },
      jsiHeadersPkgPath,
      macrosPackageRoot,
      react,
      codegenPkgPath,
      manifest: hapticsManifest,
    });
  const manifest = () => fs.readFileSync(path.join(pkgDir, 'Package.swift'), 'utf8');

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'direct-emit-'));
    outDir = path.join(root, 'out');
    pkgDir = path.join(outDir, 'direct', 'ExpoModulesCoreHeaders');
    jsiHeadersPkgPath = path.join(outDir, 'ExpoModulesJSIHeaders');
    macrosPackageRoot = path.join(root, 'node_modules', 'expo-modules-macros');
    fs.mkdirSync(macrosPackageRoot, { recursive: true });
    fs.writeFileSync(
      path.join(macrosPackageRoot, 'Package.swift'),
      '// swift-tools-version: 6.2\n'
    );
    fs.mkdirSync(path.join(root, 'expo-haptics'));
    coreHeadersXCFramework = path.join(
      root,
      'expo-modules-core',
      'headers',
      'ExpoModulesCoreHeaders.xcframework'
    );
    fs.mkdirSync(coreHeadersXCFramework, { recursive: true });
    fs.writeFileSync(path.join(coreHeadersXCFramework, 'Info.plist'), '<plist/>');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    if (savedBuildDir === undefined) {
      delete process.env.BUILD_DIR;
    } else {
      process.env.BUILD_DIR = savedBuildDir;
    }
  });

  it('declares one product over the ExpoModulesCore headers binary target', () => {
    emit();
    expect(manifest().match(/\.binaryTarget\(/g)).toHaveLength(1);
    expect(manifest()).toContain(
      '.binaryTarget(name: "ExpoModulesCoreHeaders", path: "ExpoModulesCoreHeaders.xcframework")'
    );
    expect(manifest().match(/\.library\(/g)).toHaveLength(1);
    expect(manifest()).toMatch(
      /\.library\(name: "ExpoModulesCoreHeaders", targets: \["ExpoModulesCoreHeaders"/
    );
  });

  // The ExpoModulesJSI headers package declares that target too, and SwiftPM rejects a
  // graph with two targets of one name.
  it('declares no ExpoModulesJSIHeaders target, and depends on the JSI headers package by path', () => {
    emit();
    expect(manifest()).not.toMatch(/\.(binaryTarget|target)\(name: "ExpoModulesJSIHeaders"/);
    expect(manifest()).toContain(
      '.package(name: "ExpoModulesJSIHeaders", path: "../../ExpoModulesJSIHeaders")'
    );
    expect(manifest()).toContain(
      '.product(name: "ExpoModulesJSIHeaders", package: "ExpoModulesJSIHeaders")'
    );
  });

  it('fails, writing no package, when there is no JSI headers package', () => {
    jsiHeadersPkgPath = null;
    expect(emit).toThrow(
      'expo-haptics is built from its own Package.swift and needs the ExpoModulesJSI headers, but expo-modules-jsi is not autolinked.'
    );
    expect(emit).toThrow('re-export ExpoModulesJSI');
    expect(emit).toThrow('"expo": { "autolinking": { "exclude": [...] } }');
    expect(emit).toThrow(rerunSpmUpdate);
    expect(fs.existsSync(path.join(outDir, 'direct'))).toBe(false);
  });

  it('gives its dependents the macro plugin through the expo-modules-macros package', () => {
    emit();
    expect(manifest()).toContain(
      '.package(name: "expo-modules-macros", path: "../../../node_modules/expo-modules-macros")'
    );
    expect(manifest()).toMatch(
      /\.target\(\s*name: "ExpoModulesCoreHeadersDependencies",\s*dependencies: \[[^\]]*\.product\(name: "ExpoModulesMacrosPlugin", package: "expo-modules-macros"\)/
    );
  });

  describe("gives its dependents React Native's header products", () => {
    const dependenciesTarget = () =>
      manifest().match(
        /\.target\(\s*name: "ExpoModulesCoreHeadersDependencies",\s*dependencies: \[([^\]]*)\]/
      )[1];

    it('from a local React Native package and the app codegen package', () => {
      emit(
        {
          packageRef: { name: 'ReactNative', path: '/abs/react-native' },
          products: [
            { name: 'ReactHeaders', package: 'ReactNative' },
            { name: 'ReactNativeHeaders', package: 'ReactNative' },
            { name: 'ReactNativeDependenciesHeaders', package: 'ReactNative' },
            { name: 'ReactAppHeaders', package: 'React-GeneratedCode' },
          ],
        },
        '/abs/app/ios'
      );
      expect(manifest()).toContain('.package(name: "ReactNative", path: "/abs/react-native")');
      expect(manifest()).toContain('.package(name: "React-GeneratedCode", path: "/abs/app/ios")');
      for (const [name, pkg] of [
        ['ReactHeaders', 'ReactNative'],
        ['ReactNativeHeaders', 'ReactNative'],
        ['ReactNativeDependenciesHeaders', 'ReactNative'],
        ['ReactAppHeaders', 'React-GeneratedCode'],
      ]) {
        expect(dependenciesTarget()).toContain(`.product(name: "${name}", package: "${pkg}")`);
      }
    });

    it('from a remote React Native package', () => {
      emit(
        {
          packageRef: { name: 'ReactNative', url: 'https://example/rn.git', version: '0.87.0' },
          products: [{ name: 'ReactHeaders', package: 'ReactNative' }],
        },
        '/abs/app/ios'
      );
      expect(manifest()).toContain('.package(url: "https://example/rn.git", exact: "0.87.0")');
      expect(dependenciesTarget()).toContain(
        '.product(name: "ReactHeaders", package: "ReactNative")'
      );
    });
  });

  it('links no macro plugin into the build folder', () => {
    process.env.BUILD_DIR = path.join(root, 'Build', 'Products');
    emit();
    expect(fs.existsSync(path.join(root, 'Build'))).toBe(false);
  });

  it('fails, writing no package, when expo-modules-macros is too old to be a Swift package', () => {
    fs.rmSync(path.join(macrosPackageRoot, 'Package.swift'));
    expect(emit).toThrow(
      `expo-haptics is built from its own Package.swift and needs the Expo Swift macros as a Swift package, but expo-modules-macros at ${macrosPackageRoot} has no Package.swift.`
    );
    expect(emit).toThrow('expo-modules-macros 0.29.0 or later');
    expect(emit).toThrow('npx expo install --fix');
    expect(emit).toThrow(rerunSpmUpdate);
    expect(fs.existsSync(path.join(outDir, 'direct'))).toBe(false);
  });

  it('places the ExpoModulesCore headers xcframework in the package by link', () => {
    emit();
    const link = path.join(pkgDir, 'ExpoModulesCoreHeaders.xcframework');
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.realpathSync(link)).toBe(fs.realpathSync(coreHeadersXCFramework));
    expect(fs.existsSync(path.join(pkgDir, 'ExpoModulesJSIHeaders.xcframework'))).toBe(false);
  });

  it('replaces the xcframework an earlier plugin generated in the package', () => {
    const generated = path.join(pkgDir, 'ExpoModulesCoreHeaders.xcframework');
    fs.mkdirSync(path.join(generated, 'ios-arm64'), { recursive: true });
    emit();
    expect(fs.realpathSync(generated)).toBe(fs.realpathSync(coreHeadersXCFramework));
  });

  it('removes the stubs directory an earlier plugin generated in the package', () => {
    const stubs = path.join(pkgDir, '.stubs');
    fs.mkdirSync(path.join(stubs, 'ExpoModulesCore'), { recursive: true });
    emit();
    expect(fs.existsSync(stubs)).toBe(false);
  });

  it('moves the xcframework link when the ExpoModulesCore headers come from another path', () => {
    emit();
    coreHeadersXCFramework = path.join(root, 'other', 'ExpoModulesCoreHeaders.xcframework');
    fs.mkdirSync(coreHeadersXCFramework, { recursive: true });
    emit();
    const link = path.join(pkgDir, 'ExpoModulesCoreHeaders.xcframework');
    expect(fs.realpathSync(link)).toBe(fs.realpathSync(coreHeadersXCFramework));
  });

  it('links a scoped package under its scope directory', () => {
    const moduleRoot = path.join(root, 'node_modules', '@acme', 'widgets');
    fs.mkdirSync(moduleRoot, { recursive: true });
    const { ok } = emitDirectPackage({
      moduleRoot,
      packageName: '@acme/widgets',
      outDir,
      headersXCFrameworks: { ExpoModulesCoreHeaders: coreHeadersXCFramework },
      jsiHeadersPkgPath,
      macrosPackageRoot,
      manifest: hapticsManifest,
    });
    const link = path.join(outDir, 'direct', '@acme', 'widgets');
    expect(ok.packageDep.path).toBe(link);
    expect(fs.realpathSync(link)).toBe(fs.realpathSync(moduleRoot));
  });

  // That package is written under its SwiftPM package name, which need not be the npm name.
  it('removes the package an earlier sync generated from the manifest', () => {
    const generated = path.join(outDir, 'expo-source', 'ExpoHapticsPackage');
    fs.mkdirSync(generated, { recursive: true });
    fs.writeFileSync(path.join(generated, 'Package.swift'), '// generated\n');
    emitDirectPackage({
      moduleRoot: path.join(root, 'expo-haptics'),
      packageName: 'expo-haptics',
      outDir,
      headersXCFrameworks: { ExpoModulesCoreHeaders: coreHeadersXCFramework },
      jsiHeadersPkgPath,
      macrosPackageRoot,
      manifest: { ...hapticsManifest, name: 'ExpoHapticsPackage' },
    });
    expect(fs.existsSync(generated)).toBe(false);
  });

  it('links the products of the manifest it is given, without dumping it again', () => {
    runDumpPackage.mockClear();
    const { ok } = emit();
    expect(runDumpPackage).not.toHaveBeenCalled();
    expect(ok.packageDep).toEqual({
      name: 'expo-haptics',
      path: path.join(outDir, 'direct', 'expo-haptics'),
    });
    expect(ok.productDeps).toEqual([
      { name: 'ExpoHaptics', package: 'expo-haptics' },
      { name: 'ExpoHapticsExtras', package: 'expo-haptics' },
    ]);
  });

  it('names the third-party products the manifest depends on as provided, and no headers stand-in', () => {
    const { ok } = emitDirectPackage({
      moduleRoot: path.join(root, 'expo-haptics'),
      packageName: 'expo-haptics',
      outDir,
      headersXCFrameworks: { ExpoModulesCoreHeaders: coreHeadersXCFramework },
      jsiHeadersPkgPath,
      macrosPackageRoot,
      manifest: manifestDependingOn(
        { product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null] },
        { product: ['SDWebImageWebPCoder', 'SDWebImageWebPCoder', null, null] },
        { byName: ['SDWebImage', null] }
      ),
    });
    expect(ok.spmProductNames).toEqual(['SDWebImageWebPCoder', 'SDWebImage']);
  });

  it('names the remote packages the manifest declares', () => {
    const { ok } = emitDirectPackage({
      moduleRoot: path.join(root, 'expo-haptics'),
      packageName: 'expo-haptics',
      outDir,
      headersXCFrameworks: { ExpoModulesCoreHeaders: coreHeadersXCFramework },
      jsiHeadersPkgPath,
      macrosPackageRoot,
      manifest: {
        ...manifestDependingOn({ product: ['Reachability', 'Reachability.swift', null, null] }),
        dependencies: [
          {
            sourceControl: [
              {
                identity: 'reachability.swift',
                location: {
                  remote: [{ urlString: 'https://github.com/ashleymills/Reachability.swift' }],
                },
              },
            ],
          },
        ],
      },
    });
    expect(ok.spmPackageNames).toEqual(['reachability.swift']);
  });

  it('gives its dependents the iOS floor its manifest declares', () => {
    const { ok } = emitDirectPackage({
      moduleRoot: path.join(root, 'expo-haptics'),
      packageName: 'expo-haptics',
      outDir,
      headersXCFrameworks: { ExpoModulesCoreHeaders: coreHeadersXCFramework },
      jsiHeadersPkgPath,
      macrosPackageRoot,
      react: null,
      codegenPkgPath: null,
      minimumIosDeploymentTarget: '16.4',
      manifest: {
        ...hapticsManifest,
        platforms: [
          { platformName: 'macos', version: '13.0' },
          { platformName: 'ios', version: '17.0' },
        ],
      },
    });
    expect(ok.iosDeploymentTarget).toBe('17.0');
  });

  describe('with the ExpoModulesWorklets headers', () => {
    let workletsHeadersXCFramework;
    let workletsPkgDir;
    const workletsManifest = () =>
      fs.readFileSync(path.join(workletsPkgDir, 'Package.swift'), 'utf8');

    beforeEach(() => {
      workletsPkgDir = path.join(outDir, 'direct', 'ExpoModulesWorkletsHeaders');
      workletsHeadersXCFramework = path.join(
        root,
        'expo-modules-core',
        'headers',
        'ExpoModulesWorkletsHeaders.xcframework'
      );
      fs.mkdirSync(workletsHeadersXCFramework, { recursive: true });
      emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: {
          ExpoModulesCoreHeaders: coreHeadersXCFramework,
          ExpoModulesWorkletsHeaders: workletsHeadersXCFramework,
        },
        jsiHeadersPkgPath,
        macrosPackageRoot,
        manifest: hapticsManifest,
      });
    });

    it('declares one product over the ExpoModulesWorklets headers binary target', () => {
      expect(workletsManifest().match(/\.binaryTarget\(/g)).toHaveLength(1);
      expect(workletsManifest()).toContain(
        '.binaryTarget(name: "ExpoModulesWorkletsHeaders", path: "ExpoModulesWorkletsHeaders.xcframework")'
      );
      expect(workletsManifest()).toMatch(
        /\.library\(name: "ExpoModulesWorkletsHeaders", targets: \["ExpoModulesWorkletsHeaders"/
      );
    });

    it('places the ExpoModulesWorklets headers xcframework in the package by link', () => {
      const link = path.join(workletsPkgDir, 'ExpoModulesWorkletsHeaders.xcframework');
      expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
      expect(fs.realpathSync(link)).toBe(fs.realpathSync(workletsHeadersXCFramework));
    });

    it('depends on the ExpoModulesCore headers package beside it, and on nothing else', () => {
      expect(workletsManifest()).toContain(
        '.package(name: "ExpoModulesCoreHeaders", path: "../ExpoModulesCoreHeaders")'
      );
      expect(workletsManifest()).toMatch(
        /\.target\(\s*name: "ExpoModulesWorkletsHeadersDependencies",\s*dependencies: \[\s*\.product\(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"\),\s*\]/
      );
      expect(workletsManifest().match(/\.package\(/g)).toHaveLength(1);
    });

    it('also writes the ExpoModulesCore headers package', () => {
      expect(manifest()).toContain(
        '.binaryTarget(name: "ExpoModulesCoreHeaders", path: "ExpoModulesCoreHeaders.xcframework")'
      );
    });
  });

  describe('with the ExpoUI headers', () => {
    let uiHeadersXCFramework;
    let uiPkgDir;
    const uiManifest = () => fs.readFileSync(path.join(uiPkgDir, 'Package.swift'), 'utf8');

    beforeEach(() => {
      uiPkgDir = path.join(outDir, 'direct', 'ExpoUIHeaders');
      uiHeadersXCFramework = path.join(root, 'expo-ui', 'headers', 'ExpoUIHeaders.xcframework');
      const workletsHeadersXCFramework = path.join(
        root,
        'expo-modules-core',
        'headers',
        'ExpoModulesWorkletsHeaders.xcframework'
      );
      fs.mkdirSync(uiHeadersXCFramework, { recursive: true });
      fs.mkdirSync(workletsHeadersXCFramework, { recursive: true });
      emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: {
          ExpoModulesCoreHeaders: coreHeadersXCFramework,
          ExpoModulesWorkletsHeaders: workletsHeadersXCFramework,
          ExpoUIHeaders: uiHeadersXCFramework,
        },
        jsiHeadersPkgPath,
        macrosPackageRoot,
        manifest: hapticsManifest,
      });
    });

    it('declares one product over the ExpoUI headers binary target', () => {
      expect(uiManifest().match(/\.binaryTarget\(/g)).toHaveLength(1);
      expect(uiManifest()).toContain(
        '.binaryTarget(name: "ExpoUIHeaders", path: "ExpoUIHeaders.xcframework")'
      );
      expect(uiManifest()).toMatch(/\.library\(name: "ExpoUIHeaders", targets: \["ExpoUIHeaders"/);
    });

    it('places the ExpoUI headers xcframework in the package by link', () => {
      const link = path.join(uiPkgDir, 'ExpoUIHeaders.xcframework');
      expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
      expect(fs.realpathSync(link)).toBe(fs.realpathSync(uiHeadersXCFramework));
    });

    it('depends on the ExpoModulesCore and ExpoModulesWorklets headers packages beside it, and on nothing else', () => {
      expect(uiManifest()).toContain(
        '.package(name: "ExpoModulesCoreHeaders", path: "../ExpoModulesCoreHeaders")'
      );
      expect(uiManifest()).toContain(
        '.package(name: "ExpoModulesWorkletsHeaders", path: "../ExpoModulesWorkletsHeaders")'
      );
      expect(uiManifest()).toMatch(
        /\.target\(\s*name: "ExpoUIHeadersDependencies",\s*dependencies: \[\s*\.product\(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"\),\s*\.product\(name: "ExpoModulesWorkletsHeaders", package: "ExpoModulesWorkletsHeaders"\),\s*\]/
      );
      expect(uiManifest().match(/\.package\(/g)).toHaveLength(2);
    });
  });

  describe.each([
    ['EASClientHeaders', 'expo-eas-client', ['ExpoModulesCoreHeaders']],
    ['EXUpdatesInterfaceHeaders', 'expo-updates-interface', ['ExpoModulesCoreHeaders']],
    ['EXManifestsHeaders', 'expo-manifests', ['ExpoModulesCoreHeaders']],
    ['ExpoStructuredHeadersHeaders', 'expo-structured-headers', []],
    ['ExpoMediaSessionHeaders', 'expo-media-session', ['ExpoModulesCoreHeaders']],
    ['ExpoObserveInterfaceHeaders', 'expo-observe-interface', []],
  ])('with the %s headers', (standIn, packageName, dependedStandIns) => {
    let headersXCFramework;
    let standInPkgDir;
    const standInManifest = () =>
      fs.readFileSync(path.join(standInPkgDir, 'Package.swift'), 'utf8');

    const emit = (minimumIosDeploymentTarget) =>
      emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: {
          ExpoModulesCoreHeaders: coreHeadersXCFramework,
          [standIn]: headersXCFramework,
        },
        jsiHeadersPkgPath,
        macrosPackageRoot,
        minimumIosDeploymentTarget,
        manifest: hapticsManifest,
      });

    beforeEach(() => {
      standInPkgDir = path.join(outDir, 'direct', standIn);
      headersXCFramework = path.join(root, packageName, 'headers', `${standIn}.xcframework`);
      fs.mkdirSync(headersXCFramework, { recursive: true });
      emit(undefined);
    });

    it.each([
      [null, '15.1'],
      ['13.4', '15.1'],
      ['16.4', '16.4'],
    ])(
      'declares the iOS floor for a minimum iOS deployment target of %s as %s',
      (target, floor) => {
        emit(target);
        expect(standInManifest()).toContain(`platforms: [.iOS("${floor}")],`);
      }
    );

    it('declares one product over its headers binary target', () => {
      expect(standInManifest().match(/\.binaryTarget\(/g)).toHaveLength(1);
      expect(standInManifest()).toContain(
        `.binaryTarget(name: "${standIn}", path: "${standIn}.xcframework")`
      );
      expect(standInManifest()).toContain(`.library(name: "${standIn}", targets: ["${standIn}"`);
    });

    it('places its headers xcframework in the package by link', () => {
      const link = path.join(standInPkgDir, `${standIn}.xcframework`);
      expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
      expect(fs.realpathSync(link)).toBe(fs.realpathSync(headersXCFramework));
    });

    it('depends only on the headers packages beside it that it needs', () => {
      for (const dependency of dependedStandIns) {
        expect(standInManifest()).toContain(
          `.package(name: "${dependency}", path: "../${dependency}")`
        );
      }
      expect(standInManifest().match(/\.package\(/g) ?? []).toHaveLength(dependedStandIns.length);
    });
  });

  describe('with an RN library placeholder', () => {
    let reactNativeLibsDir;
    const placeholderProduct = (name) => ({ product: [name, name, null, null] });
    const emitDependingOn = (dependency, minimumIosDeploymentTarget) => {
      const manifest = manifestDependingOn(dependency);
      return emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: {},
        jsiHeadersPkgPath,
        macrosPackageRoot,
        placeholders: rnLibraryPlaceholdersOf(manifest),
        reactNativeLibsDir,
        minimumIosDeploymentTarget,
        manifest,
      });
    };

    beforeEach(() => {
      reactNativeLibsDir = path.join(root, 'libs');
      fs.mkdirSync(reactNativeLibsDir);
      for (const [npmName, productName] of [
        ['react-native-worklets', 'RNWorklets'],
        ['react-native-screens', 'RNScreens'],
      ]) {
        const packageRoot = path.join(root, 'node_modules', npmName);
        fs.mkdirSync(packageRoot, { recursive: true });
        fs.writeFileSync(path.join(packageRoot, 'Package.swift'), `// ${productName}\n`);
        fs.symlinkSync(packageRoot, path.join(reactNativeLibsDir, productName));
      }
    });

    it.each([
      ['RNWorkletsHeaders', 'RNWorklets'],
      ['RNScreensHeaders', 'RNScreens'],
    ])("depends for %s on React Native's %s package through its libs link", (name, product) => {
      emitDependingOn(placeholderProduct(name), '16.4');
      const placeholderDir = path.join(outDir, 'direct', name);
      const manifest = fs.readFileSync(path.join(placeholderDir, 'Package.swift'), 'utf8');
      expect(manifest).toContain(`.package(path: "../../../libs/${product}")`);
      expect(manifest.match(/\.package\(/g)).toHaveLength(1);
      expect(manifest).toContain('platforms: [.iOS("16.4")],');
      expect(path.resolve(placeholderDir, `../../../libs/${product}`)).toBe(
        path.join(reactNativeLibsDir, product)
      );
      expect(manifest).toContain(`.library(name: "${name}", targets: ["${name}Dependencies"])`);
      expect(manifest).toMatch(
        new RegExp(
          `\\.target\\(\\s*name: "${name}Dependencies",\\s*dependencies: \\[\\s*\\.product\\(name: "${product}", package: "${product}"\\),`
        )
      );
      expect(
        fs.existsSync(path.join(placeholderDir, `${name}Dependencies`, `${name}Dependencies.swift`))
      ).toBe(true);
    });

    it("declares react-native-screens' iOS floor when the Expo modules declare none", () => {
      emitDependingOn(placeholderProduct('RNScreensHeaders'), null);
      const manifest = fs.readFileSync(
        path.join(outDir, 'direct', 'RNScreensHeaders', 'Package.swift'),
        'utf8'
      );
      expect(manifest).toContain('platforms: [.iOS("15.1")],');
    });

    it("raises a core floor below react-native-screens' to 15.1", () => {
      emitDependingOn(placeholderProduct('RNScreensHeaders'), '15.0');
      expect(
        fs.readFileSync(path.join(outDir, 'direct', 'RNScreensHeaders', 'Package.swift'), 'utf8')
      ).toContain('platforms: [.iOS("15.1")],');
    });

    it('reports each package it reaches by path, expo-modules-macros at its checkout', () => {
      const macrosCheckout = path.join(root, 'checkouts', 'SwiftMacrosKit');
      fs.mkdirSync(macrosCheckout, { recursive: true });
      fs.writeFileSync(path.join(macrosCheckout, 'Package.swift'), '// swift-tools-version: 6.2\n');
      const manifest = manifestDependingOn(
        { product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null] },
        placeholderProduct('RNScreensHeaders')
      );
      const { ok } = emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: { ExpoModulesCoreHeaders: coreHeadersXCFramework },
        jsiHeadersPkgPath,
        macrosPackageRoot: macrosCheckout,
        placeholders: rnLibraryPlaceholdersOf(manifest),
        reactNativeLibsDir,
        manifest,
      });
      const directDir = path.join(outDir, 'direct');
      expect(ok.localPackages).toEqual([
        { name: 'ExpoModulesCoreHeaders', path: path.join(directDir, 'ExpoModulesCoreHeaders') },
        { name: 'ExpoModulesJSIHeaders', path: jsiHeadersPkgPath },
        { name: 'expo-modules-macros', path: macrosCheckout },
        { name: 'RNScreensHeaders', path: path.join(directDir, 'RNScreensHeaders') },
        { name: 'RNScreens', path: path.join(reactNativeLibsDir, 'RNScreens') },
      ]);
    });

    it('reports each local package its own manifest declares', () => {
      const telemetryKit = path.join(root, 'expo-haptics', 'Vendor', 'TelemetryKit');
      const manifest = {
        ...manifestDependingOn(placeholderProduct('RNWorkletsHeaders')),
        dependencies: [
          { fileSystem: [{ identity: 'telemetrykit', path: telemetryKit }] },
          {
            sourceControl: [
              {
                identity: 'swift-collections',
                location: { remote: [{ urlString: 'https://github.com/apple/swift-collections' }] },
              },
            ],
          },
        ],
      };
      const { ok } = emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: {},
        jsiHeadersPkgPath,
        macrosPackageRoot,
        placeholders: rnLibraryPlaceholdersOf(manifest),
        reactNativeLibsDir,
        manifest,
      });
      expect(ok.localPackages).toContainEqual({ name: null, path: telemetryKit });
      expect(ok.localPackages.map((pkg) => pkg.path)).not.toContain(
        'https://github.com/apple/swift-collections'
      );
    });

    it('emits a headers stand-in and a placeholder for a manifest that names both', () => {
      const manifest = manifestDependingOn(
        { product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null] },
        placeholderProduct('RNScreensHeaders')
      );
      emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: { ExpoModulesCoreHeaders: coreHeadersXCFramework },
        jsiHeadersPkgPath,
        macrosPackageRoot,
        placeholders: rnLibraryPlaceholdersOf(manifest),
        reactNativeLibsDir,
        minimumIosDeploymentTarget: '16.4',
        manifest,
      });
      const directDir = path.join(outDir, 'direct');
      expect(fs.existsSync(path.join(directDir, 'ExpoModulesCoreHeaders', 'Package.swift'))).toBe(
        true
      );
      expect(
        fs.readFileSync(path.join(directDir, 'RNScreensHeaders', 'Package.swift'), 'utf8')
      ).toContain('.package(path: "../../../libs/RNScreens")');
    });

    it("names the library's product as provided, so no pod dependency on it is reported", () => {
      const emission = emitDependingOn(placeholderProduct('RNScreensHeaders'), '16.4');
      expect(emission.ok.spmProductNames).toEqual(['RNScreens']);
    });

    it.each([
      ['React Native linked no RNWorklets package', (link) => fs.rmSync(link)],
      [
        'the RNWorklets link points at nothing',
        (link) => fs.rmSync(fs.realpathSync(link), { recursive: true }),
      ],
    ])('fails, writing no package, when %s', (_, breakLink) => {
      const workletsLibLink = path.join(reactNativeLibsDir, 'RNWorklets');
      breakLink(workletsLibLink);
      const thrown = thrownBy(() => emitDependingOn(placeholderProduct('RNWorkletsHeaders')));
      expect(thrown.message).toContain(
        `expo-haptics's Package.swift depends on RNWorkletsHeaders, but React Native linked no RNWorklets package at ${workletsLibLink}.`
      );
      expect(thrown.message).toContain('npx expo install react-native-worklets');
      expect(thrown.message).toContain(rerunSpmUpdate);
      expect(fs.existsSync(path.join(outDir, 'direct'))).toBe(false);
    });
  });

  describe('with a settings package', () => {
    const settingsProduct = {
      product: ['ExpoUpdatesSettings', 'ExpoUpdatesSettings', null, null],
    };
    const settingsDir = () => path.join(outDir, 'direct', 'ExpoUpdatesSettings');
    const settingsFile = (file) => fs.readFileSync(path.join(settingsDir(), file), 'utf8');
    const settingsSource = () =>
      settingsFile('Sources/ExpoUpdatesSettings/ExpoUpdatesSettings.swift');
    const emitWithSettings = ({ autolinked = ['expo-updates'], env = {} } = {}) => {
      const manifest = manifestDependingOn(settingsProduct);
      return emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: {},
        jsiHeadersPkgPath,
        macrosPackageRoot,
        settingsPackages: settingsPackagesOf(manifest),
        settingsInputs: { env, podfileProperties: {}, autolinkedPackages: new Set(autolinked) },
        manifest,
      });
    };

    it('is found among the products a manifest depends on', () => {
      expect(settingsPackagesOf(manifestDependingOn(settingsProduct))).toEqual([
        'ExpoUpdatesSettings',
      ]);
      expect(
        settingsPackagesOf(
          manifestDependingOn({
            product: ['ExpoModulesCoreHeaders', 'ExpoModulesCoreHeaders', null, null],
          })
        )
      ).toEqual([]);
    });

    // The plugin checks an app Swift package against these for a SwiftPM identity clash.
    it('is listed among the local packages the module reaches by path', () => {
      expect(emitWithSettings().ok.localPackages).toContainEqual({
        name: 'ExpoUpdatesSettings',
        path: settingsDir(),
      });
    });

    it('is written where the manifest finds it, at ../ExpoUpdatesSettings', () => {
      emitWithSettings({ env: { EX_UPDATES_CUSTOM_INIT: '1' } });
      expect(path.resolve(outDir, 'direct', 'expo-haptics', '../ExpoUpdatesSettings')).toBe(
        settingsDir()
      );
      expect(settingsFile('Package.swift')).toContain(
        '.library(name: "ExpoUpdatesSettings", targets: ["ExpoUpdatesSettings"]),'
      );
      expect(settingsSource()).toContain('public let customInit: Bool = true\n');
      expect(settingsSource()).toContain('public let copyEmbeddedAssets: Bool = false\n');
    });

    it.each([
      [['expo-updates', 'expo-dev-client'], 'true'],
      [['expo-updates'], 'false'],
    ])('with %j autolinked, sets usesDevClient to %s in Debug', (autolinked, value) => {
      emitWithSettings({ autolinked });
      expect(settingsSource()).toContain(
        `#if DEBUG\npublic let usesDevClient: Bool = ${value}\n#else\npublic let usesDevClient: Bool = false\n#endif\n`
      );
    });

    it('changes no file in it when emitted again with the same inputs', () => {
      emitWithSettings();
      const snapshot = () =>
        fs
          .readdirSync(settingsDir(), { recursive: true })
          .sort()
          .map((entry) => {
            const stat = fs.lstatSync(path.join(settingsDir(), entry), { bigint: true });
            return [entry, stat.ino, stat.mtimeNs];
          });
      const first = snapshot();
      emitWithSettings();
      expect(snapshot()).toEqual(first);
    });

    // A scoped package is linked one directory deeper, so its manifest names `../../<name>`.
    it('is written where the manifest of a scoped package finds it, at ../../<name>', () => {
      const manifest = manifestDependingOn({
        product: ['ExpoLogBoxSettings', 'ExpoLogBoxSettings', null, null],
      });
      emitDirectPackage({
        moduleRoot: path.join(root, 'log-box'),
        packageName: '@expo/log-box',
        outDir,
        headersXCFrameworks: {},
        jsiHeadersPkgPath,
        macrosPackageRoot,
        settingsPackages: settingsPackagesOf(manifest),
        settingsInputs: {
          env: { EXPO_UNSTABLE_LOG_BOX: '1' },
          podfileProperties: {},
          autolinkedPackages: new Set(['@expo/log-box']),
        },
        manifest,
      });
      const link = path.join(outDir, 'direct', '@expo', 'log-box');
      const settings = path.resolve(link, '../../ExpoLogBoxSettings');
      expect(settings).toBe(path.join(outDir, 'direct', 'ExpoLogBoxSettings'));
      expect(
        fs.readFileSync(
          path.join(settings, 'Sources', 'ExpoLogBoxSettings', 'ExpoLogBoxSettings.swift'),
          'utf8'
        )
      ).toContain('public let enabled: Bool = true\n');
    });

    it('fails, writing no package, when expo-updates is not autolinked', () => {
      const thrown = thrownBy(() => emitWithSettings({ autolinked: ['expo-dev-client'] }));
      expect(thrown.message).toContain(
        "expo-haptics's Package.swift depends on ExpoUpdatesSettings, but expo-updates is not autolinked."
      );
      expect(thrown.message).toContain(rerunSpmUpdate);
      expect(fs.existsSync(path.join(outDir, 'direct'))).toBe(false);
    });

    it('writes ExpoSQLiteConfig, with its C header, at ../ExpoSQLiteConfig', () => {
      const manifest = manifestDependingOn({
        product: ['ExpoSQLiteConfig', 'ExpoSQLiteConfig', null, null],
      });
      emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: {},
        jsiHeadersPkgPath,
        macrosPackageRoot,
        settingsPackages: settingsPackagesOf(manifest),
        settingsInputs: {
          env: {},
          podfileProperties: { 'expo.sqlite.useSQLCipher': 'true' },
          autolinkedPackages: new Set(['expo-sqlite']),
        },
        manifest,
      });
      const configDir = path.resolve(outDir, 'direct', 'expo-haptics', '../ExpoSQLiteConfig');
      const files = fs
        .readdirSync(configDir, { recursive: true })
        .filter((entry) => fs.statSync(path.join(configDir, entry)).isFile());
      expect(files.sort()).toEqual([
        'Package.swift',
        'Sources/ExpoSQLiteConfig/ExpoSQLiteConfig.swift',
        'Sources/ExpoSQLiteConfigC/ExpoSQLiteConfigC.c',
        'Sources/ExpoSQLiteConfigC/include/ExpoSQLiteConfig/ExpoSQLiteConfig.h',
      ]);
      expect(
        fs.readFileSync(
          path.join(
            configDir,
            'Sources/ExpoSQLiteConfigC/include/ExpoSQLiteConfig/ExpoSQLiteConfig.h'
          ),
          'utf8'
        )
      ).toContain('#define EXPO_SQLITE_USE_SQLCIPHER 1\n');
    });

    describe('for expo-sqlite', () => {
      const sqliteManifest = {
        name: 'expo-sqlite',
        products: [{ name: 'ExpoSQLite' }, { name: 'ExpoSQLiteVec' }],
        targets: [
          {
            name: 'ExpoSQLiteC',
            type: 'regular',
            dependencies: [{ product: ['ExpoSQLiteConfig', 'ExpoSQLiteConfig', null, null] }],
          },
        ],
      };
      const emitSQLite = (podfileProperties) =>
        emitDirectPackage({
          moduleRoot: path.join(root, 'expo-sqlite'),
          packageName: 'expo-sqlite',
          outDir,
          headersXCFrameworks: {},
          jsiHeadersPkgPath,
          macrosPackageRoot,
          settingsPackages: settingsPackagesOf(sqliteManifest),
          settingsInputs: {
            env: {},
            podfileProperties,
            autolinkedPackages: new Set(['expo-sqlite']),
          },
          manifest: sqliteManifest,
        });
      // The plugin's autolinkWhen gate decides whether the app links ExpoSQLiteVec.
      it('lists the ExpoSQLiteVec product whatever withSQLiteVecExtension is', () => {
        expect(
          emitSQLite({ 'expo.sqlite.withSQLiteVecExtension': 'false' }).ok.productDeps.map(
            ({ name }) => name
          )
        ).toEqual(['ExpoSQLite', 'ExpoSQLiteVec']);
      });
    });
  });

  describe('with ExpoObserveSettings', () => {
    const observeDir = () => path.join(outDir, 'direct', 'ExpoObserveSettings');
    const observeFile = (file) => fs.readFileSync(path.join(observeDir(), file), 'utf8');
    const observeSwift = () => observeFile('Sources/ExpoObserveSettings/ExpoObserveSettings.swift');
    const observeHeader = () =>
      observeFile('Sources/ExpoObserveSettingsC/include/ExpoObserveSettings/ExpoObserveSettings.h');
    const versions = { 'expo-observe': '7.0.1', 'react-native': '0.88.0', expo: '58.0.0' };
    const emitWithObserveSettings = (env = {}) => {
      const manifest = manifestDependingOn({
        product: ['ExpoObserveSettings', 'ExpoObserveSettings', null, null],
      });
      return emitDirectPackage({
        moduleRoot: path.join(root, 'expo-haptics'),
        packageName: 'expo-haptics',
        outDir,
        headersXCFrameworks: {},
        jsiHeadersPkgPath,
        macrosPackageRoot,
        settingsPackages: settingsPackagesOf(manifest),
        settingsInputs: {
          env,
          podfileProperties: {},
          autolinkedPackages: new Set(['expo-observe']),
          packageVersion: (packageName) => versions[packageName],
          moduleVersion: (packageName) => versions[packageName],
        },
        manifest,
      });
    };

    it('is written with its C header where the manifest finds it, at ../ExpoObserveSettings', () => {
      emitWithObserveSettings();
      expect(observeSwift()).toContain('public let EXPO_SDK_VERSION: String = "58.0.0"\n');
      expect(observeHeader()).toContain('#define EXPO_SDK_VERSION "58.0.0"\n');
    });

    it('changes no file in it when emitted again with the same inputs', () => {
      emitWithObserveSettings({ EAS_BUILD_ID: 'build-1' });
      const snapshot = () =>
        fs
          .readdirSync(observeDir(), { recursive: true })
          .sort()
          .map((entry) => {
            const stat = fs.lstatSync(path.join(observeDir(), entry), { bigint: true });
            return [entry, stat.ino, stat.mtimeNs];
          });
      const first = snapshot();
      emitWithObserveSettings({ EAS_BUILD_ID: 'build-1' });
      expect(snapshot()).toEqual(first);
    });

    it('drops the EAS build id from both files when EAS_BUILD_ID is unset on the next sync', () => {
      emitWithObserveSettings({ EAS_BUILD_ID: 'build-1' });
      expect(observeHeader()).toContain('#define EXPO_EAS_BUILD_ID "build-1"\n');
      emitWithObserveSettings();
      expect(observeSwift()).not.toContain('EAS_BUILD_ID');
      expect(observeHeader()).not.toContain('EAS_BUILD_ID');
    });
  });

  it('changes no file in the package when emitted again with the same inputs', () => {
    emit();
    const snapshot = () =>
      fs
        .readdirSync(pkgDir, { recursive: true })
        .sort()
        .map((entry) => {
          const stat = fs.lstatSync(path.join(pkgDir, entry), { bigint: true });
          return [entry, stat.ino, stat.mtimeNs];
        });
    const first = snapshot();
    emit();
    expect(snapshot()).toEqual(first);
  });
});

// The worklets adapter's entry in the shape that names its folder and source patterns.
const workletsAdapter = {
  name: 'ExpoModulesWorkletsAdapter',
  podName: 'ExpoModulesWorkletsAdapter',
  sourceOnly: true,
  platforms: ['iOS("16.4")'],
  autolinkWhen: { podName: 'RNWorklets' },
  externalDependencies: [
    'ReactNativeDependencies',
    'React',
    'Hermes',
    'expo-modules-jsi/ExpoModulesJSI',
    'ExpoModulesWorklets',
    'RNWorklets',
  ],
  targets: [
    {
      type: 'objc',
      name: 'ExpoModulesWorkletsAdapter',
      path: 'ios/WorkletsAdapter',
      pattern: '**/*.{m,mm}',
      headerPattern: '**/*.h',
      dependencies: [
        'Hermes',
        'React',
        'ReactNativeDependencies',
        'expo-modules-jsi/ExpoModulesJSI',
        'ExpoModulesCore',
        'ExpoModulesWorklets',
        'RNWorklets',
      ],
      linkedFrameworks: ['Foundation'],
      includeDirectories: ['.'],
    },
  ],
};

// expo-modules-core's entry, as its checked-in Package.swift lays out the target folder.
const coreWorkletsAdapter = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../../../expo-modules-core/spm.config.json'), 'utf8')
).products.find((product) => product.name === 'ExpoModulesWorkletsAdapter');

const CXX_CONFIG_DEFINES =
  '.define("DEBUG", .when(configuration: .debug)), .define("NDEBUG", .when(configuration: .release))';

/** The worklets adapter's entry with its target's `fields` replaced. */
const workletsAdapterWith = (fields) => ({
  ...workletsAdapter,
  targets: [{ ...workletsAdapter.targets[0], ...fields }],
});

/** The worklets adapter's entry with one objc target that depends on `dependencies` alone. */
const companionDependingOn = (...dependencies) => ({
  ...workletsAdapter,
  externalDependencies: dependencies,
  targets: [{ ...workletsAdapter.targets[0], dependencies }],
});

describe('companionPackage', () => {
  it('depends on both Expo headers packages and the RNWorklets placeholder for the worklets adapter', () => {
    expect(companionPackage(workletsAdapter)).toMatchObject({
      name: 'ExpoModulesWorkletsAdapter',
      standIns: ['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders'],
      placeholders: ['RNWorkletsHeaders'],
    });
  });

  // The ExpoModulesCore headers package brings React Native's headers and the JSI headers.
  it('depends on the ExpoModulesCore headers package alone for React', () => {
    expect(companionPackage(companionDependingOn('React'))).toMatchObject({
      standIns: ['ExpoModulesCoreHeaders'],
      placeholders: [],
    });
  });

  it("plans expo-modules-core's entry from the target folder its Package.swift declares", () => {
    expect(companionPackage(coreWorkletsAdapter)).toMatchObject({
      name: 'ExpoModulesWorkletsAdapter',
      targetPath: 'ios/ExpoModulesWorkletsAdapter',
      publicHeadersPath: 'include',
      defines: [{ name: 'WORKLETS_STABLE_API_TARGET', value: '"0.14.0"' }],
      standIns: ['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders'],
      placeholders: ['RNWorkletsHeaders'],
    });
  });

  it('plans an entry that names its folder from that folder, with every header public', () => {
    expect(companionPackage(workletsAdapter)).toMatchObject({
      targetPath: 'ios/WorkletsAdapter',
      publicHeadersPath: '.',
      defines: [],
    });
  });

  it.each([
    [['-DFOO'], [{ name: 'FOO', value: null }]],
    [
      ['-DFOO=1', '-D_BAR2='],
      [
        { name: 'FOO', value: '1' },
        { name: '_BAR2', value: '' },
      ],
    ],
  ])('plans the compiler flags %j as definitions', (compilerFlags, defines) => {
    expect(companionPackage(workletsAdapterWith({ compilerFlags }))).toMatchObject({ defines });
  });

  const shapeReason =
    'A target with none of them is in ios/ExpoModulesWorkletsAdapter, with its public headers in include. Otherwise it needs a "path", "pattern": "**/*.{m,mm}" and "headerPattern": "**/*.h".';
  const definitionsOnly =
    'SwiftPM refuses unsafeFlags in a package that another package depends on, so the generated package declares only definitions.';

  it.each([
    ['no entry', null, 'Its spm.config.json has no entry for it, or the file cannot be read.'],
    [
      'an external dependency no direct package provides',
      { ...workletsAdapter, externalDependencies: ['React', 'SDWebImage'] },
      'It depends on "SDWebImage", which no package the plugin generates provides.',
    ],
    [
      'a target dependency no direct package provides',
      {
        ...workletsAdapter,
        targets: [{ ...workletsAdapter.targets[0], dependencies: ['ExpoModulesCore', 'Lottie'] }],
      },
      'It depends on "Lottie", which no package the plugin generates provides.',
    ],
    [
      'no targets',
      { ...workletsAdapter, targets: [] },
      'It declares 0 targets, and the generated package builds exactly one.',
    ],
    [
      'two targets',
      { ...workletsAdapter, targets: [workletsAdapter.targets[0], workletsAdapter.targets[0]] },
      'It declares 2 targets, and the generated package builds exactly one.',
    ],
    [
      'a Swift target',
      { ...workletsAdapter, targets: [{ ...workletsAdapter.targets[0], type: 'swift' }] },
      'Its target type "swift" is not supported. The generated package builds only an "objc" or a "cpp" target.',
    ],
    [
      'a source pattern that selects more than Objective-C files',
      {
        ...workletsAdapter,
        targets: [{ ...workletsAdapter.targets[0], pattern: '**/*.{m,mm,swift}' }],
      },
      `Its target selects "ios/WorkletsAdapter" with "pattern": "**/*.{m,mm,swift}" and "headerPattern": "**/*.h". ${shapeReason}`,
    ],
    [
      'a source pattern that selects less than every Objective-C file',
      { ...workletsAdapter, targets: [{ ...workletsAdapter.targets[0], pattern: '**/*.m' }] },
      `Its target selects "ios/WorkletsAdapter" with "pattern": "**/*.m" and "headerPattern": "**/*.h". ${shapeReason}`,
    ],
    [
      'no header pattern',
      {
        ...workletsAdapter,
        targets: [{ ...workletsAdapter.targets[0], headerPattern: undefined }],
      },
      `Its target sets only some of "path", "pattern" and "headerPattern". ${shapeReason}`,
    ],
    [
      'targets that are not a list',
      { ...workletsAdapter, targets: {} },
      'Its "targets" is not a list.',
    ],
    [
      'a target with no name',
      { ...workletsAdapter, targets: [{ ...workletsAdapter.targets[0], name: undefined }] },
      'Its target has no name.',
    ],
    [
      'a target path that is not a string',
      { ...workletsAdapter, targets: [{ ...workletsAdapter.targets[0], path: 5 }] },
      'Its target selects 5 with "pattern": "**/*.{m,mm}" and "headerPattern": "**/*.h".',
    ],
    [
      'an unknown target field',
      workletsAdapterWith({ swiftSettings: [], linkerFlags: [] }),
      'Its target sets "swiftSettings", "linkerFlags", which the generated package cannot declare.',
    ],
    [
      'platforms that are not a list',
      { ...workletsAdapter, platforms: 'iOS("16.4")' },
      'Its "platforms" is not a list.',
    ],
    [
      'a platform that is not a string',
      { ...workletsAdapter, platforms: [1] },
      'Its platform 1 is not an iOS floor such as iOS("16.4").',
    ],
    [
      'an iOS platform in Swift syntax',
      { ...workletsAdapter, platforms: ['iOS(.v17)'] },
      'Its platform "iOS(.v17)" is not an iOS floor such as iOS("16.4").',
    ],
    [
      'a platform other than iOS',
      { ...workletsAdapter, platforms: ['tvOS("16")'] },
      'Its platform "tvOS(\\"16\\")" is not an iOS floor such as iOS("16.4").',
    ],
    [
      'a compiler flag other than a definition',
      workletsAdapterWith({ compilerFlags: ['-DWORKLETS=1', '-fno-objc-arc'] }),
      `Its target's compiler flag "-fno-objc-arc" is not -DNAME or -DNAME=VALUE. ${definitionsOnly}`,
    ],
    [
      'a definition whose name is not a C identifier',
      workletsAdapterWith({ compilerFlags: ['-D1WORKLETS'] }),
      `Its target's compiler flag "-D1WORKLETS" is not -DNAME or -DNAME=VALUE.`,
    ],
    [
      'compiler flags that are not a list',
      workletsAdapterWith({ compilerFlags: '-DWORKLETS' }),
      `Its target's "compilerFlags" is not a list of -DNAME and -DNAME=VALUE flags. ${definitionsOnly}`,
    ],
    [
      'compiler flags by build configuration',
      workletsAdapterWith({ compilerFlags: { common: ['-DWORKLETS'], debug: ['-DDEV'] } }),
      `Its target's "compilerFlags" is not a list of -DNAME and -DNAME=VALUE flags.`,
    ],
    ['a null target', { ...workletsAdapter, targets: [null] }, 'Its target is not an object.'],
    ['a string target', { ...workletsAdapter, targets: ['x'] }, 'Its target is not an object.'],
    [
      'a path but no source or header pattern',
      workletsAdapterWith({ pattern: undefined, headerPattern: undefined }),
      'Its target sets only some of "path", "pattern" and "headerPattern".',
    ],
    [
      'patterns but no path',
      workletsAdapterWith({ path: undefined }),
      'Its target sets only some of "path", "pattern" and "headerPattern".',
    ],
    [
      'an unknown product field',
      { ...coreWorkletsAdapter, swiftSettings: [] },
      'Its entry sets "swiftSettings", which the generated package cannot declare.',
    ],
    [
      'Swift packages of its own',
      {
        ...workletsAdapter,
        spmPackages: [
          { url: 'https://example/lottie.git', productName: 'Lottie', version: { exact: '4.5.0' } },
        ],
      },
      'Its entry sets "spmPackages", which the generated package cannot declare.',
    ],
  ])('fails, saying why, for an entry with %s', (_, product, reason) => {
    expect(() => companionPackage(product)).toThrow(reason);
  });
});

describe('emitCompanionPackage', () => {
  let root;
  let moduleRoot;
  let outDir;
  let reactNativeLibsDir;
  let workletsLibLink;
  let headersXCFrameworks;
  let jsiHeadersPkgPath;
  let macrosPackageRoot;
  const companionDir = () => path.join(outDir, 'direct', 'ExpoModulesWorkletsAdapter');
  const companionManifest = () =>
    fs.readFileSync(path.join(companionDir(), 'Package.swift'), 'utf8');
  const emit = (product = workletsAdapter, minimumIosDeploymentTarget) =>
    emitCompanionPackage({
      moduleRoot,
      packageName: 'expo-modules-core',
      companion: companionPackage(product),
      outDir,
      headersXCFrameworks,
      jsiHeadersPkgPath,
      macrosPackageRoot,
      react: null,
      codegenPkgPath: null,
      reactNativeLibsDir,
      minimumIosDeploymentTarget,
    });

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'direct-companion-'));
    moduleRoot = path.join(root, 'node_modules', 'expo-modules-core');
    fs.mkdirSync(path.join(moduleRoot, 'ios', 'WorkletsAdapter'), { recursive: true });
    outDir = path.join(root, 'out');
    jsiHeadersPkgPath = path.join(outDir, 'ExpoModulesJSIHeaders');
    macrosPackageRoot = path.join(root, 'node_modules', 'expo-modules-macros');
    fs.mkdirSync(macrosPackageRoot, { recursive: true });
    fs.writeFileSync(
      path.join(macrosPackageRoot, 'Package.swift'),
      '// swift-tools-version: 6.2\n'
    );
    headersXCFrameworks = Object.fromEntries(
      ['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders'].map((name) => [
        name,
        path.join(moduleRoot, 'headers', `${name}.xcframework`),
      ])
    );
    for (const xcframework of Object.values(headersXCFrameworks)) {
      fs.mkdirSync(xcframework, { recursive: true });
    }
    reactNativeLibsDir = path.join(root, 'libs');
    workletsLibLink = path.join(reactNativeLibsDir, 'RNWorklets');
    const workletsPackageRoot = path.join(root, 'node_modules', 'react-native-worklets');
    fs.mkdirSync(workletsPackageRoot, { recursive: true });
    fs.writeFileSync(path.join(workletsPackageRoot, 'Package.swift'), '// RNWorklets\n');
    fs.mkdirSync(reactNativeLibsDir);
    fs.symlinkSync(workletsPackageRoot, workletsLibLink);
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('reports the stand-ins and the placeholder it reaches by path', () => {
    const directDir = path.join(outDir, 'direct');
    expect(emit().ok.localPackages).toEqual([
      { name: 'ExpoModulesCoreHeaders', path: path.join(directDir, 'ExpoModulesCoreHeaders') },
      {
        name: 'ExpoModulesWorkletsHeaders',
        path: path.join(directDir, 'ExpoModulesWorkletsHeaders'),
      },
      { name: 'ExpoModulesJSIHeaders', path: jsiHeadersPkgPath },
      { name: 'expo-modules-macros', path: macrosPackageRoot },
      { name: 'RNWorkletsHeaders', path: path.join(directDir, 'RNWorkletsHeaders') },
      { name: 'RNWorklets', path: workletsLibLink },
    ]);
  });

  it('generates the package of the worklets adapter from its entry', () => {
    emit();
    expect(companionManifest()).toBe(`// swift-tools-version: 6.0
// AUTO-GENERATED by expo/scripts/spm/direct.js — do not edit.
// The ExpoModulesWorkletsAdapter product of expo-modules-core, as its spm.config.json declares it.
import PackageDescription

let package = Package(
    name: "ExpoModulesWorkletsAdapter",
    platforms: [.iOS("16.4")],
    products: [
        .library(name: "ExpoModulesWorkletsAdapter", targets: ["ExpoModulesWorkletsAdapter"]),
    ],
    dependencies: [
        .package(path: "../ExpoModulesCoreHeaders"),
        .package(path: "../ExpoModulesWorkletsHeaders"),
        .package(path: "../RNWorkletsHeaders"),
    ],
    targets: [
        .target(
            name: "ExpoModulesWorkletsAdapter",
            dependencies: [
                .product(name: "ExpoModulesCoreHeaders", package: "ExpoModulesCoreHeaders"),
                .product(name: "ExpoModulesWorkletsHeaders", package: "ExpoModulesWorkletsHeaders"),
                .product(name: "RNWorkletsHeaders", package: "RNWorkletsHeaders"),
            ],
            path: "ExpoModulesWorkletsAdapter",
            publicHeadersPath: ".",
            cSettings: [.headerSearchPath(".")],
            cxxSettings: [.define("DEBUG", .when(configuration: .debug)), .define("NDEBUG", .when(configuration: .release)), .headerSearchPath(".")],
            linkerSettings: [.linkedFramework("Foundation")]
        ),
    ],
    cxxLanguageStandard: .cxx20
)
`);
  });

  it.each([
    ['an iOS floor below the Expo floor', ['iOS("15.1")']],
    ['no iOS floor', []],
  ])('raises a companion that declares %s to the Expo floor', (_, platforms) => {
    emit({ ...workletsAdapter, platforms }, '16.4');
    expect(companionManifest()).toContain('    platforms: [.iOS("16.4")],\n');
  });

  it("declares the placeholders' iOS floor when neither it nor the Expo modules declare one", () => {
    emit({ ...workletsAdapter, platforms: [] }, null);
    expect(companionManifest()).toContain('    platforms: [.iOS("15.1")],\n');
  });

  it.each([
    [['iOS("17.0")'], '16.4', '17.0'],
    [['iOS("15.1")'], '16.4', '16.4'],
    [[], null, '15.1'],
  ])(
    'gives its dependents the iOS floor it declares, for platforms %j and Expo floor %s',
    (platforms, minimumIosDeploymentTarget, floor) => {
      const { ok } = emit({ ...workletsAdapter, platforms }, minimumIosDeploymentTarget);
      expect(ok.iosDeploymentTarget).toBe(floor);
      expect(companionManifest()).toContain(`    platforms: [.iOS("${floor}")],\n`);
    }
  );

  it('reaches the target sources through a relative link', () => {
    emit();
    const link = path.join(companionDir(), 'ExpoModulesWorkletsAdapter');
    expect(path.isAbsolute(fs.readlinkSync(link))).toBe(false);
    expect(fs.realpathSync(link)).toBe(
      fs.realpathSync(path.join(moduleRoot, 'ios', 'WorkletsAdapter'))
    );
  });

  it('fails, writing no package, when the folder its entry names is missing', () => {
    fs.rmSync(path.join(moduleRoot, 'ios', 'WorkletsAdapter'), { recursive: true });
    const thrown = thrownBy(() => emit());
    expect(isPluginError(thrown)).toBe(true);
    expect(thrown.what).toBe(
      `expo-modules-core has no folder ios/WorkletsAdapter for the ExpoModulesWorkletsAdapter target at ${moduleRoot}.`
    );
    expect(thrown.why).toBe('Its spm.config.json entry names that folder as "path".');
    expect(fs.existsSync(path.join(outDir, 'direct'))).toBe(false);
  });

  it("fails, naming the folder layout, when the folder of expo-modules-core's entry is missing", () => {
    const thrown = thrownBy(() => emit(coreWorkletsAdapter));
    expect(thrown.what).toBe(
      `expo-modules-core has no folder ios/ExpoModulesWorkletsAdapter for the ExpoModulesWorkletsAdapter target at ${moduleRoot}.`
    );
    expect(thrown.why).toBe(
      'An entry without "path" takes its target from ios/<target name>, with the public headers in include.'
    );
  });

  describe("for expo-modules-core's entry", () => {
    beforeEach(() => {
      fs.mkdirSync(path.join(moduleRoot, 'ios', 'ExpoModulesWorkletsAdapter'));
    });

    it('reaches the target folder its Package.swift declares', () => {
      emit(coreWorkletsAdapter);
      expect(fs.realpathSync(path.join(companionDir(), 'ExpoModulesWorkletsAdapter'))).toBe(
        fs.realpathSync(path.join(moduleRoot, 'ios', 'ExpoModulesWorkletsAdapter'))
      );
    });

    it('publishes the include folder and defines its compiler flags for C and C++', () => {
      emit(coreWorkletsAdapter);
      const settings =
        '.headerSearchPath("."), .define("WORKLETS_STABLE_API_TARGET", to: "\\"0.14.0\\"")';
      expect(companionManifest()).toContain(`            path: "ExpoModulesWorkletsAdapter",
            publicHeadersPath: "include",
            cSettings: [${settings}],
            cxxSettings: [${CXX_CONFIG_DEFINES}, ${settings}],
`);
    });
  });

  it('compiles C++ with the Debug and Release defines when it declares no other setting', () => {
    emit(workletsAdapterWith({ includeDirectories: [], compilerFlags: [] }));
    const manifest = companionManifest();
    expect(manifest).not.toContain('cSettings');
    expect(manifest).toContain(`            cxxSettings: [${CXX_CONFIG_DEFINES}],\n`);
  });

  it('escapes a definition value for a Swift string and defines a name with no value', () => {
    emit(
      workletsAdapterWith({ includeDirectories: [], compilerFlags: ['-DPATH=a\\"b', '-DFLAG'] })
    );
    expect(companionManifest()).toContain(
      '            cSettings: [.define("PATH", to: "a\\\\\\"b"), .define("FLAG")],\n'
    );
  });

  it('writes the headers packages and the placeholder it depends on beside it', () => {
    emit();
    expect(fs.readdirSync(path.join(outDir, 'direct')).sort()).toEqual([
      'ExpoModulesCoreHeaders',
      'ExpoModulesWorkletsAdapter',
      'ExpoModulesWorkletsHeaders',
      'RNWorkletsHeaders',
    ]);
  });

  it('leaves the macros out of the ExpoModulesCore headers package when given no macros package', () => {
    macrosPackageRoot = null;
    emit();
    const coreHeaders = fs.readFileSync(
      path.join(outDir, 'direct', 'ExpoModulesCoreHeaders', 'Package.swift'),
      'utf8'
    );
    expect(coreHeaders).not.toContain('expo-modules-macros');
    expect(coreHeaders).not.toContain('ExpoModulesMacrosPlugin');
  });

  it('fails, writing no package, when React Native linked no RNWorklets package', () => {
    fs.rmSync(workletsLibLink);
    const thrown = thrownBy(() => emit());
    expect(thrown.message).toContain(
      `ExpoModulesWorkletsAdapter's Package.swift depends on RNWorkletsHeaders, but React Native linked no RNWorklets package at ${workletsLibLink}.`
    );
    expect(fs.existsSync(path.join(outDir, 'direct'))).toBe(false);
  });
});
