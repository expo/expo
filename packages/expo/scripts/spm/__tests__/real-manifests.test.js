'use strict';

const fs = require('fs');
const path = require('path');

const {
  HEADERS_STAND_INS,
  dumpModuleManifest,
  emitDirectPackage,
  headersStandInsOf,
  rnLibraryPlaceholdersOf,
  RN_LIBRARY_PLACEHOLDERS,
  settingsPackagesOf,
} = require('../direct');
const { gateProducts, indexAutolinkConditions } = require('../plugin');
const { makeTempDir, removeTempDirs } = require('./helpers');

const REPO_ROOT = path.resolve(__dirname, '../../../../..');

const REPO_FOLDERS = { '@expo/ui': 'expo-ui' };

/**
 * Copies a repository package the way npm installs it: the package's `.npmignore` strips
 * iOS test directories, so a manifest can exclude a directory that is missing from the install.
 */
function installLikeNpm(packageName, destination) {
  const source = path.join(REPO_ROOT, 'packages', REPO_FOLDERS[packageName] ?? packageName);
  const moduleRoot = path.join(destination, 'node_modules', packageName);
  fs.cpSync(source, moduleRoot, {
    recursive: true,
    filter: (file) => {
      const relative = path.relative(source, file);
      return relative !== 'node_modules' && !/^ios\/[^/]*Tests$/.test(relative);
    },
  });
  return moduleRoot;
}

afterEach(removeTempDirs);

const CORE_ONLY = ['ExpoModulesCoreHeaders'];

const DIRECT_MANIFESTS = [
  ['@expo/ui', 'ExpoUI', ['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders']],
  ['expo-age-range', 'ExpoAgeRange', CORE_ONLY],
  ['expo-ai', 'ExpoAI', CORE_ONLY],
  [
    'expo-app-intents',
    'ExpoAppIntents',
    ['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders', 'ExpoUIHeaders'],
  ],
  ['expo-apple-authentication', 'ExpoAppleAuthentication', CORE_ONLY],
  ['expo-asset', 'ExpoAsset', CORE_ONLY],
  ['expo-background-fetch', 'ExpoBackgroundFetch', CORE_ONLY],
  ['expo-battery', 'ExpoBattery', CORE_ONLY],
  ['expo-blur', 'ExpoBlur', CORE_ONLY],
  ['expo-brightness', 'ExpoBrightness', CORE_ONLY],
  ['expo-camera', ['ExpoCamera', 'ExpoCameraBarcodeScanning'], CORE_ONLY],
  ['expo-cellular', 'ExpoCellular', CORE_ONLY],
  ['expo-document-picker', 'ExpoDocumentPicker', CORE_ONLY],
  ['expo-font', 'ExpoFont', CORE_ONLY],
  ['expo-haptics', 'ExpoHaptics', CORE_ONLY],
  ['expo-hinge', 'ExpoHinge', ['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders']],
  ['expo-insights', 'ExpoInsights', ['ExpoModulesCoreHeaders', 'EASClientHeaders']],
  ['expo-keep-awake', 'ExpoKeepAwake', CORE_ONLY],
  ['expo-linear-gradient', 'ExpoLinearGradient', CORE_ONLY],
  ['expo-linking', 'ExpoLinking', CORE_ONLY],
  ['expo-live-photo', 'ExpoLivePhoto', CORE_ONLY],
  ['expo-local-authentication', 'ExpoLocalAuthentication', CORE_ONLY],
  ['expo-location', ['ExpoLocation', 'ExpoLocationMotionActivity'], CORE_ONLY],
  ['expo-mail-composer', 'ExpoMailComposer', CORE_ONLY],
  ['expo-mesh-gradient', 'ExpoMeshGradient', CORE_ONLY],
  ['expo-network', 'ExpoNetwork', CORE_ONLY],
  [
    'expo-observe',
    'ExpoObserve',
    [
      'ExpoModulesCoreHeaders',
      'EASClientHeaders',
      'EXUpdatesInterfaceHeaders',
      'ExpoObserveInterfaceHeaders',
    ],
  ],
  ['expo-print', 'ExpoPrint', CORE_ONLY],
  ['expo-router', 'ExpoRouter', CORE_ONLY],
  ['expo-secure-store', 'ExpoSecureStore', CORE_ONLY],
  ['expo-sensors', 'ExpoSensors', CORE_ONLY],
  ['expo-sms', 'ExpoSMS', CORE_ONLY],
  ['expo-speech', 'ExpoSpeech', CORE_ONLY],
  ['expo-sqlite', ['ExpoSQLite', 'ExpoSQLiteVec'], CORE_ONLY],
  ['expo-status-bar', 'ExpoStatusBar', CORE_ONLY],
  ['expo-store-review', 'ExpoStoreReview', CORE_ONLY],
  ['expo-symbols', 'ExpoSymbols', CORE_ONLY],
  [
    'expo-updates',
    'EXUpdates',
    [
      'ExpoModulesCoreHeaders',
      'EXUpdatesInterfaceHeaders',
      'ExpoObserveInterfaceHeaders',
      'EASClientHeaders',
      'EXManifestsHeaders',
      'ExpoStructuredHeadersHeaders',
    ],
  ],
  ['expo-web-browser', 'ExpoWebBrowser', CORE_ONLY],
  [
    'expo-widgets',
    'ExpoWidgets',
    ['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders', 'ExpoUIHeaders'],
  ],
];

const SETTINGS_PACKAGES_OF = {
  'expo-observe': ['ExpoObserveSettings'],
  'expo-sqlite': ['ExpoSQLiteConfig'],
  'expo-updates': ['ExpoUpdatesSettings'],
};

const RN_LIBRARY_PLACEHOLDERS_OF = {
  'expo-router': ['RNScreensHeaders'],
};

// These run the real `swift package dump-package`, so they read the checked-in manifests as
// SwiftPM does rather than a recorded dump of them.
it.each(DIRECT_MANIFESTS)(
  'links the real %s, installed from npm, directly through its checked-in Package.swift',
  (packageName, productNames, standIns) => {
    const tmp = makeTempDir('spm-real-manifest-');
    const moduleRoot = installLikeNpm(packageName, path.join(tmp, 'app'));
    const iosEntries = fs.readdirSync(path.join(moduleRoot, 'ios'));
    expect(iosEntries.filter((entry) => entry.endsWith('Tests'))).toEqual([]);

    const { manifest } = dumpModuleManifest(moduleRoot, packageName);
    expect(headersStandInsOf(manifest)).toEqual(standIns);
    const settingsPackages = settingsPackagesOf(manifest);
    expect(settingsPackages).toEqual(SETTINGS_PACKAGES_OF[packageName] ?? []);
    const placeholders = rnLibraryPlaceholdersOf(manifest);
    expect(placeholders).toEqual(RN_LIBRARY_PLACEHOLDERS_OF[packageName] ?? []);

    const outDir = path.join(tmp, 'out');
    const reactNativeLibsDir = path.join(tmp, 'libs');
    for (const name of placeholders) {
      fs.mkdirSync(path.join(reactNativeLibsDir, RN_LIBRARY_PLACEHOLDERS[name].productName), {
        recursive: true,
      });
    }
    const headersXCFrameworks = Object.fromEntries(
      standIns.map((name) => [name, path.join(tmp, 'headers', `${name}.xcframework`)])
    );
    Object.values(headersXCFrameworks).forEach((xcframework) =>
      fs.mkdirSync(xcframework, { recursive: true })
    );
    const macrosPackageRoot = path.join(tmp, 'app', 'node_modules', 'expo-modules-macros');
    fs.mkdirSync(macrosPackageRoot, { recursive: true });
    fs.writeFileSync(
      path.join(macrosPackageRoot, 'Package.swift'),
      '// swift-tools-version: 6.2\n'
    );

    const { ok } = emitDirectPackage({
      moduleRoot,
      packageName,
      outDir,
      headersXCFrameworks,
      jsiHeadersPkgPath: path.join(outDir, 'ExpoModulesJSIHeaders'),
      macrosPackageRoot,
      placeholders,
      reactNativeLibsDir,
      settingsPackages,
      settingsInputs: {
        env: {},
        podfileProperties: {},
        autolinkedPackages: new Set([packageName]),
        packageVersion: () => '1.0.0',
        moduleVersion: () => '1.0.0',
      },
      manifest,
    });

    const swiftPackageName = packageName.startsWith('@')
      ? packageName.slice(1).replace('/', '-')
      : packageName;
    const link = path.join(outDir, 'direct', packageName);
    expect(ok.packageDep).toEqual({ name: swiftPackageName, path: link });
    expect(ok.productDeps).toEqual(
      [productNames].flat().map((name) => ({ name, package: swiftPackageName }))
    );
    expect(fs.realpathSync(link)).toBe(fs.realpathSync(moduleRoot));
    for (const name of [...placeholders, ...settingsPackages]) {
      expect(fs.existsSync(path.join(outDir, 'direct', name, 'Package.swift'))).toBe(true);
    }
  },
  60_000
);

describe('the sqlite-vec gate of the real expo-sqlite', () => {
  // The fields prebuilt-metadata publishes for each product of the installed spm.config.json.
  const metadataOf = (moduleRoot) =>
    new Map(
      JSON.parse(fs.readFileSync(path.join(moduleRoot, 'spm.config.json'), 'utf8')).products.map(
        ({ name, podName, manifestOnly, autolinkWhen }) => [
          podName,
          { packageRoot: moduleRoot, productName: name, manifestOnly, autolinkWhen },
        ]
      )
    );

  it.each([
    ['unset', {}, ['ExpoSQLite']],
    ['"true"', { 'expo.sqlite.withSQLiteVecExtension': 'true' }, ['ExpoSQLite', 'ExpoSQLiteVec']],
  ])(
    'links %s withSQLiteVecExtension to the products its checked-in Package.swift exports',
    (_, podfileProperties, linkedProducts) => {
      const moduleRoot = installLikeNpm(
        'expo-sqlite',
        path.join(makeTempDir('spm-real-gate-'), 'app')
      );
      const { manifest } = dumpModuleManifest(moduleRoot, 'expo-sqlite');
      const emitted = [
        {
          identity: { moduleRoot },
          linkedAs: 'manifest',
          emission: {
            productDeps: manifest.products.map(({ name }) => ({ name, package: manifest.name })),
          },
        },
      ];

      const { productDependencies } = gateProducts(
        emitted,
        indexAutolinkConditions(metadataOf(moduleRoot)),
        { declaredPodNames: new Set(), autolinkedPackages: new Set(), podfileProperties }
      );

      expect(productDependencies.map(({ name }) => name)).toEqual(linkedProducts);
    },
    60_000
  );
});

/** The targets a product of a dumped manifest builds, with every target they depend on. */
function targetsBuiltBy(manifest, productName) {
  const targets = new Map(manifest.targets.map((target) => [target.name, target]));
  const built = new Map();
  const visit = (name) => {
    if (built.has(name) || !targets.has(name)) return;
    built.set(name, targets.get(name));
    for (const dependency of targets.get(name).dependencies ?? []) {
      visit((dependency.byName ?? dependency.target)?.[0]);
    }
  };
  manifest.products.find((product) => product.name === productName)?.targets.forEach(visit);
  return [...built.values()];
}

/** Whether a dumped target compiles `file`, a path relative to the package root. */
function compiles(target, file) {
  const inTarget = path.relative(target.path ?? path.join('Sources', target.name), file);
  if (inTarget.startsWith('..')) return false;
  const under = (entry) => inTarget === entry || inTarget.startsWith(`${entry}/`);
  return !(target.exclude ?? []).some(under) && (target.sources?.some(under) ?? true);
}

describe('the motion-activity companion of the real expo-location', () => {
  const MOTION_PRODUCT = 'ExpoLocationMotionActivity';

  // The loader finds the registration by name, so a rename on one side silently disables motion.
  it('loads the registration class by the name the companion exports to Objective-C', () => {
    const companion = path.join(REPO_ROOT, 'packages', 'expo-location', 'ios', 'motion-activity');
    const read = (file) => fs.readFileSync(path.join(companion, file), 'utf8');
    const registration = read('ExpoLocationMotionActivity/MotionActivityRegistration.swift');
    const loader = read('ExpoLocationMotionActivityObjC/EXLocationMotionActivityLoader.m');

    const exported = {
      className: registration.match(/@objc\((\w+)\)\s*public final class/)?.[1],
      selector: registration.match(/@objc\s+public static func (\w+)\(\)/)?.[1],
    };
    const lookedUp = {
      className: loader.match(/NSClassFromString\(@"(\w+)"\)/)?.[1],
      selector: loader.match(/NSSelectorFromString\(@"(\w+)"\)/)?.[1],
    };
    expect(exported.className).toBeDefined();
    expect(exported.selector).toBeDefined();
    expect(lookedUp).toEqual(exported);
  });

  // The plugin withholds a gated product by not depending on it, so ExpoLocation links
  // CoreMotion unless every source that imports it builds only in the companion.
  it('builds every source importing CoreMotion, and ExpoLocation builds none', () => {
    const moduleRoot = installLikeNpm('expo-location', makeTempDir('spm-real-manifest-'));
    const { manifest } = dumpModuleManifest(moduleRoot, 'expo-location');
    const coreMotionSources = fs
      .readdirSync(moduleRoot, { recursive: true })
      .filter((file) => file.startsWith('ios/') && /\.(swift|h|m|mm)$/.test(file))
      .filter((file) =>
        /^\s*((@\w+\s+)*import\s+((typealias|struct|class|enum|protocol|let|var|func)\s+)?CoreMotion\b|@import\s+CoreMotion\b|#(import|include)\s+[<"]CoreMotion\/)/m.test(
          fs.readFileSync(path.join(moduleRoot, file), 'utf8')
        )
      );
    expect(coreMotionSources).not.toEqual([]);

    const builders = (file) =>
      ['ExpoLocation', MOTION_PRODUCT].filter((product) =>
        targetsBuiltBy(manifest, product).some((target) => compiles(target, file))
      );
    expect(Object.fromEntries(coreMotionSources.map((file) => [file, builders(file)]))).toEqual(
      Object.fromEntries(coreMotionSources.map((file) => [file, [MOTION_PRODUCT]]))
    );
  }, 60_000);
});

// @expo/log-box is linked at `direct/@expo/log-box`, so each package path in its manifest must
// resolve from there to a package the plugin writes.
it('links the real @expo/log-box with every package its manifest depends on beside it', () => {
  const tmp = makeTempDir('spm-real-manifest-');
  const moduleRoot = installLikeNpm('@expo/log-box', path.join(tmp, 'app'));
  const { manifest } = dumpModuleManifest(moduleRoot, '@expo/log-box');
  expect(headersStandInsOf(manifest)).toEqual(CORE_ONLY);
  expect(settingsPackagesOf(manifest)).toEqual(['ExpoLogBoxSettings']);

  const outDir = path.join(tmp, 'out');
  const coreHeaders = path.join(tmp, 'headers', 'ExpoModulesCoreHeaders.xcframework');
  fs.mkdirSync(coreHeaders, { recursive: true });
  const macrosPackageRoot = path.join(tmp, 'app', 'node_modules', 'expo-modules-macros');
  fs.mkdirSync(macrosPackageRoot, { recursive: true });
  fs.writeFileSync(path.join(macrosPackageRoot, 'Package.swift'), '// swift-tools-version: 6.2\n');
  emitDirectPackage({
    moduleRoot,
    packageName: '@expo/log-box',
    outDir,
    headersXCFrameworks: { ExpoModulesCoreHeaders: coreHeaders },
    jsiHeadersPkgPath: path.join(outDir, 'ExpoModulesJSIHeaders'),
    macrosPackageRoot,
    settingsPackages: settingsPackagesOf(manifest),
    settingsInputs: {
      env: {},
      podfileProperties: {},
      autolinkedPackages: new Set(['@expo/log-box']),
    },
    manifest,
  });

  const link = path.join(outDir, 'direct', '@expo', 'log-box');
  const dependencyPaths = manifest.dependencies.map(({ fileSystem: [{ path: resolved }] }) =>
    path.resolve(link, path.relative(fs.realpathSync(moduleRoot), resolved))
  );
  expect(dependencyPaths).toEqual([
    path.join(outDir, 'direct', 'ExpoModulesCoreHeaders'),
    path.join(outDir, 'direct', 'ExpoLogBoxSettings'),
  ]);
  for (const dependencyPath of dependencyPaths) {
    expect(fs.existsSync(path.join(dependencyPath, 'Package.swift'))).toBe(true);
  }
}, 60_000);

// A binary built with the minimum supported Xcode would drop @expo/ui's iOS 27.1 SDK features.
const SOURCE_BUILT_STAND_IN_PRODUCTS = ['ExpoUI'];

// An app installed from npm links each stand-in's product from its package's published binary.
describe('the real packages behind the headers stand-ins', () => {
  it('publish the iOS prebuilds their stand-ins compile against', () => {
    const problems = Object.values(HEADERS_STAND_INS)
      .filter(({ productName }) => !SOURCE_BUILT_STAND_IN_PRODUCTS.includes(productName))
      .flatMap(({ packageName, productName }) => {
        const root = path.join(REPO_ROOT, 'packages', REPO_FOLDERS[packageName] ?? packageName);
        const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
        const config = readJson('spm.config.json');
        const product = config.products.find(({ name }) => name === productName) ?? {};
        const { scripts } = readJson('package.json');
        const checks = {
          publishPrebuilds: config.publishPrebuilds === true,
          headersXCFramework: product.headersXCFramework === true,
          'binary build': product.sourceOnly !== true && product.customBuild === undefined,
          'precompile-ios': scripts?.['precompile-ios'] === 'et prebuild-package-for-publish',
          prepack: scripts?.prepack === 'expo-module prepack',
        };
        return Object.entries(checks)
          .filter(([, passed]) => !passed)
          .map(([check]) => `${productName} (${packageName}): ${check}`);
      });
    expect(problems).toEqual([]);
  });
});

function workspacePackageRoots() {
  const packagesDir = path.join(REPO_ROOT, 'packages');
  const roots = [];
  for (const entry of fs.readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const fullPath = path.join(packagesDir, entry.name);
    if (entry.name.startsWith('@')) {
      for (const scoped of fs.readdirSync(fullPath, { withFileTypes: true })) {
        if (scoped.isDirectory()) roots.push(path.join(fullPath, scoped.name));
      }
    } else {
      roots.push(fullPath);
    }
  }
  return roots;
}

// The SwiftPM plugin requires a Debug + Release-stub XCFramework pair for every debug-only module,
// with no source fallback, so every debug-only Apple package with spm.config.json must publish
// iOS prebuilds and declare its precompile-ios Turbo dependencies.
describe('the real debug-only Apple packages', () => {
  it('publish the iOS prebuilds required by SwiftPM', () => {
    const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
    const debugOnlyRoots = workspacePackageRoots().filter((root) => {
      const moduleConfigPath = path.join(root, 'expo-module.config.json');
      const spmConfigPath = path.join(root, 'spm.config.json');
      if (!fs.existsSync(moduleConfigPath) || !fs.existsSync(spmConfigPath)) return false;
      const moduleConfig = readJson(moduleConfigPath);
      return (moduleConfig.apple ?? moduleConfig.ios)?.debugOnly === true;
    });
    expect(debugOnlyRoots.length).toBeGreaterThan(0);

    const rootTurbo = readJson(path.join(REPO_ROOT, 'turbo.json'));
    const defaultTurboDependsOn = rootTurbo.tasks?.['precompile-ios']?.dependsOn ?? [];

    const problems = debugOnlyRoots.flatMap((root) => {
      const config = readJson(path.join(root, 'spm.config.json'));
      const pkg = readJson(path.join(root, 'package.json'));
      const packageTurboPath = path.join(root, 'turbo.json');
      const packageTurbo = fs.existsSync(packageTurboPath) ? readJson(packageTurboPath) : null;
      const turboDependsOn =
        packageTurbo?.tasks?.['precompile-ios']?.dependsOn ?? defaultTurboDependsOn;

      const packageChecks = {
        publishPrebuilds: config.publishPrebuilds === true,
        'precompile-ios': pkg.scripts?.['precompile-ios'] === 'et prebuild-package-for-publish',
        prepack: pkg.scripts?.prepack === 'expo-module prepack',
        '.npmignore': fs.existsSync(path.join(root, '.npmignore')),
        'react-native': Boolean(
          pkg.devDependencies?.['react-native'] || pkg.peerDependencies?.['react-native']
        ),
        '@expo/internal-scripts': Boolean(pkg.devDependencies?.['@expo/internal-scripts']),
      };
      const packageProblems = Object.entries(packageChecks)
        .filter(([, passed]) => !passed)
        .map(([check]) => `${pkg.name}: ${check}`);

      const productProblems = (config.products ?? []).flatMap((product) => {
        const expoDepPackages = [
          ...new Set(
            (product.externalDependencies ?? [])
              .filter((dep) => dep.includes('/'))
              .map((dep) => {
                const parts = dep.split('/');
                return parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
              })
          ),
        ];
        const productChecks = {
          'binary build': product.sourceOnly !== true && product.customBuild === undefined,
          ...Object.fromEntries(
            expoDepPackages.map((depPackage) => [
              `turbo dependsOn ${depPackage}#precompile-ios`,
              turboDependsOn.includes(`${depPackage}#precompile-ios`),
            ])
          ),
        };
        return Object.entries(productChecks)
          .filter(([, passed]) => !passed)
          .map(([check]) => `${product.name} (${pkg.name}): ${check}`);
      });

      return [...packageProblems, ...productProblems];
    });

    expect(problems).toEqual([]);
  });
});
