/**
 * Links a module whose checked-in Package.swift depends on a headers stand-in, such as the
 * ExpoModulesCoreHeaders product, through that manifest instead of a generated one. It names
 * its Expo dependencies by paths relative to `<outDir>/direct/<package>`, so this writes those
 * neighbours:
 *
 *   direct/<package>     → relative symlink to the module root
 *   direct/<stand-in>    → compile-only Expo product: a relative symlink to its prebuilt
 *                          headers xcframework, plus dependencies on the packages its
 *                          interface needs, as HEADERS_STAND_INS lists them, and, when its
 *                          entry sets `reactHeaders`, on React Native's header products.
 *                          Where React Native is built from source, it depends on the package
 *                          that builds the product from source instead
 *   direct/<placeholder> → a React Native library's product, as RN_LIBRARY_PLACEHOLDERS
 *                          lists them
 *   direct/<settings>    → constants generated from the app, as SETTINGS_PACKAGES lists them
 *
 * It also generates a package beside them for a sourceOnly companion, from its spm.config.json
 * entry, as `companionPackage` plans it.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const { runDumpPackage } = require('./cli');
const { pluginError, rerunSpmUpdate } = require('./diagnostics');
const {
  REACT_CXX_CONFIG_DEFINES,
  dumpedIosFloor,
  escapeSwiftString,
  raiseFloor,
} = require('./manifests');
const { reactPackageDeclarations, reactProductDependencies } = require('./react-descriptor');
const { swiftHeaderTarget } = require('./swift-headers');
const { SETTINGS_PACKAGES, settingsPackageFiles } = require('./settings-packages');

const JSI_HEADERS = 'ExpoModulesJSIHeaders';
const MACROS_PACKAGE = 'expo-modules-macros';
// Written into the package by an earlier generator; nothing reads it now.
const LEGACY_STUBS_DIR = '.stubs';

/**
 * The headers stand-ins a checked-in manifest can depend on, by package and product name. Each
 * is compile-only `productName` of the npm package `packageName`, over its prebuilt
 * `<productName>Headers.xcframework`, and depends on the stand-ins in `standIns` and on the
 * packages in `packages`, whose paths `emitDirectPackage` is given. A stand-in with
 * `reactHeaders` also depends on React Native's header products, so a module that imports
 * React gets them through it, as does a stand-in that depends on it.
 *
 * ExpoModulesCore's interface re-exports ExpoModulesJSI, so its stand-in brings the JSI
 * headers package along; it must not declare a JSI headers target of its own, because SwiftPM
 * rejects two targets of one name in a graph. SwiftPM loads the macro plugin into every target
 * that depends, at any depth, on a target that depends on the plugin's product, so module
 * manifests need no flags to load it.
 */
const HEADERS_STAND_INS = {
  ExpoModulesCoreHeaders: {
    packageName: 'expo-modules-core',
    productName: 'ExpoModulesCore',
    standIns: [],
    packages: [
      { name: JSI_HEADERS, product: JSI_HEADERS },
      { name: MACROS_PACKAGE, product: 'ExpoModulesMacrosPlugin' },
    ],
    reactHeaders: true,
  },
  ExpoModulesWorkletsHeaders: {
    packageName: 'expo-modules-core',
    productName: 'ExpoModulesWorklets',
    standIns: ['ExpoModulesCoreHeaders'],
    packages: [],
    reactHeaders: false,
  },
  ExpoUIHeaders: {
    packageName: '@expo/ui',
    productName: 'ExpoUI',
    standIns: ['ExpoModulesCoreHeaders', 'ExpoModulesWorkletsHeaders'],
    packages: [],
  },
  EASClientHeaders: {
    packageName: 'expo-eas-client',
    productName: 'EASClient',
    standIns: ['ExpoModulesCoreHeaders'],
    packages: [],
  },
  EXUpdatesInterfaceHeaders: {
    packageName: 'expo-updates-interface',
    productName: 'EXUpdatesInterface',
    standIns: ['ExpoModulesCoreHeaders'],
    packages: [],
  },
  ExpoObserveInterfaceHeaders: {
    packageName: 'expo-observe-interface',
    productName: 'ExpoObserveInterface',
    standIns: [],
    packages: [],
  },
  EXManifestsHeaders: {
    packageName: 'expo-manifests',
    productName: 'EXManifests',
    standIns: ['ExpoModulesCoreHeaders'],
    packages: [],
  },
  ExpoStructuredHeadersHeaders: {
    packageName: 'expo-structured-headers',
    productName: 'ExpoStructuredHeaders',
    standIns: [],
    packages: [],
  },
  ExpoMediaSessionHeaders: {
    packageName: 'expo-media-session',
    productName: 'ExpoMediaSession',
    standIns: ['ExpoModulesCoreHeaders'],
    packages: [],
  },
};

/**
 * The React Native libraries a checked-in manifest can depend on, by placeholder package. React
 * Native's sync links the library's package at `libs/<productName>`, a path that differs per app.
 * `packageSwiftVersions`, when set, names the library versions that ship a Package.swift.
 */
const RN_LIBRARY_PLACEHOLDERS = {
  RNWorkletsHeaders: { packageName: 'react-native-worklets', productName: 'RNWorklets' },
  RNScreensHeaders: {
    packageName: 'react-native-screens',
    productName: 'RNScreens',
    packageSwiftVersions: '4.31.x or 5.x',
  },
};

// react-native-screens declares iOS 15.1, and the React Native products a stand-in depends on
// need iOS 15. SwiftPM refuses a product whose floor is above that of the package that depends
// on it.
const PLACEHOLDER_IOS_FLOOR = '15.1';

/**
 * The direct package a companion's spm.config.json dependency maps to, by dependency name.
 * The ExpoModulesCore stand-in brings React Native's headers and the ExpoModulesJSI headers
 * package, so React, Hermes, ReactNativeDependencies and ExpoModulesJSI map to it.
 */
const COMPANION_DEPENDENCIES = {
  ExpoModulesCore: 'ExpoModulesCoreHeaders',
  ExpoModulesWorklets: 'ExpoModulesWorkletsHeaders',
  React: 'ExpoModulesCoreHeaders',
  Hermes: 'ExpoModulesCoreHeaders',
  ReactNativeDependencies: 'ExpoModulesCoreHeaders',
  'expo-modules-jsi/ExpoModulesJSI': 'ExpoModulesCoreHeaders',
  ...Object.fromEntries(
    Object.entries(RN_LIBRARY_PLACEHOLDERS).map(([name, { productName }]) => [productName, name])
  ),
};

// Any other field asks for a build the generated package would silently leave out.
// `swiftLanguageVersions` changes nothing: the generated target has no Swift sources.
const COMPANION_PRODUCT_FIELDS = new Set([
  'name',
  'podName',
  'sourceOnly',
  'autolinkWhen',
  'platforms',
  'externalDependencies',
  'swiftLanguageVersions',
  'targets',
]);
const COMPANION_TARGET_FIELDS = new Set([
  'type',
  'name',
  'path',
  'pattern',
  'headerPattern',
  'dependencies',
  'linkedFrameworks',
  'includeDirectories',
  'compilerFlags',
]);
// The generated target compiles C, Objective-C and Objective-C++ alike.
const COMPANION_TARGET_TYPES = new Set(['objc', 'cpp']);
// The generated target compiles every Objective-C source and exposes every header in its folder,
// so an entry that names its folder must select exactly those.
const COMPANION_SOURCE_PATTERN = '**/*.{m,mm}';
const COMPANION_HEADER_PATTERN = '**/*.h';
// Only a definition renders without `unsafeFlags`, which SwiftPM refuses in a dependency.
const COMPANION_DEFINE = /^-D([A-Za-z_]\w*)(?:=(.*))?$/;
// The generated manifest renders only an iOS floor, from a version string.
const COMPANION_PLATFORM = /^iOS\("[\d.]+"\)$/;

/**
 * The products a dumped manifest's targets depend on, as `{ target, product, package }` names,
 * `package` null for a `byName` dependency. A `byName` dependency counts: SwiftPM resolves it to
 * that product when no target of the package has the name.
 */
function productDependenciesOf(manifest) {
  const targets = manifest.targets ?? [];
  const targetNames = new Set(targets.map((target) => target.name));
  return targets.flatMap((target) =>
    (target.dependencies ?? [])
      .filter(
        (dependency) =>
          dependency.product != null ||
          (dependency.byName != null && !targetNames.has(dependency.byName[0]))
      )
      .map((dependency) => ({
        target: target.name,
        product: dependency.product?.[0] ?? dependency.byName[0],
        package: dependency.product?.[1] ?? null,
      }))
  );
}

function productDependencyNamesOf(manifest) {
  return productDependenciesOf(manifest).map(({ product }) => product);
}

/**
 * The headers stand-ins a dumped manifest compiles against, with the stand-ins they depend on,
 * each once and after its dependencies. Only a manifest written to be built as it stands can
 * name one, so the list is empty for any other.
 */
function headersStandInsOf(manifest) {
  return withDependedStandIns(
    productDependencyNamesOf(manifest).filter((name) => Object.hasOwn(HEADERS_STAND_INS, name))
  );
}

/** The stand-ins `names`, with the stand-ins they depend on, each once and after those. */
function withDependedStandIns(names) {
  const standIns = new Set();
  const add = (name) => {
    if (standIns.has(name)) return;
    HEADERS_STAND_INS[name].standIns.forEach(add);
    standIns.add(name);
  };
  names.forEach(add);
  return [...standIns];
}

/**
 * The React Native library placeholders a dumped manifest depends on. Like a headers stand-in,
 * one is reachable only when the manifest is built as it stands.
 */
function rnLibraryPlaceholdersOf(manifest) {
  const names = productDependencyNamesOf(manifest);
  return Object.keys(RN_LIBRARY_PLACEHOLDERS).filter((name) => names.includes(name));
}

/** The settings packages a dumped manifest depends on. */
function settingsPackagesOf(manifest) {
  const names = productDependencyNamesOf(manifest);
  return Object.keys(SETTINGS_PACKAGES).filter((name) => names.includes(name));
}

/**
 * Where a companion target's sources are, relative to its module, and which of its folders holds
 * the public headers. An entry in the checked-in manifest shape has no `path`, `pattern` or
 * `headerPattern`: its folder is `ios/<target name>`, with the public headers in `include`. Any
 * other entry must name its folder and select every Objective-C source and header in it, which
 * are all public.
 */
function companionTargetFolder(target) {
  const fields = [target.path, target.pattern, target.headerPattern];
  if (fields.every((field) => field === undefined)) {
    return { targetPath: `ios/${target.name}`, publicHeadersPath: 'include' };
  }
  if (
    typeof target.path === 'string' &&
    target.pattern === COMPANION_SOURCE_PATTERN &&
    target.headerPattern === COMPANION_HEADER_PATTERN
  ) {
    return { targetPath: target.path, publicHeadersPath: '.' };
  }
  throw pluginError({
    what: fields.includes(undefined)
      ? 'Its target sets only some of "path", "pattern" and "headerPattern".'
      : `Its target selects ${JSON.stringify(target.path)} with "pattern": ${JSON.stringify(target.pattern)} and "headerPattern": ${JSON.stringify(target.headerPattern)}.`,
    why: `A target with none of them is in ios/${target.name}, with its public headers in include. Otherwise it needs a "path", "pattern": "${COMPANION_SOURCE_PATTERN}" and "headerPattern": "${COMPANION_HEADER_PATTERN}".`,
  });
}

/**
 * The `{ name, value }` definitions a companion target's `compilerFlags` make, `value` null for
 * `-DNAME`. Throws when a flag is anything but `-DNAME` or `-DNAME=VALUE`.
 */
function compilerDefines(compilerFlags = []) {
  const why =
    'SwiftPM refuses unsafeFlags in a package that another package depends on, so the generated package declares only definitions.';
  if (!Array.isArray(compilerFlags)) {
    throw pluginError({
      what: `Its target's "compilerFlags" is not a list of -DNAME and -DNAME=VALUE flags.`,
      why,
    });
  }
  return compilerFlags.map((flag) => {
    const match = typeof flag === 'string' ? flag.match(COMPANION_DEFINE) : null;
    if (match == null) {
      throw pluginError({
        what: `Its target's compiler flag ${JSON.stringify(flag)} is not -DNAME or -DNAME=VALUE.`,
        why,
      });
    }
    const [, name, value] = match;
    return { name, value: value ?? null };
  });
}

const quotedNames = (names) => names.map((name) => `"${name}"`).join(', ');

/**
 * The package to generate for a companion product, from its spm.config.json entry:
 * `{ name, platforms, target, targetPath, publicHeadersPath, defines, standIns, placeholders }`,
 * with the folder as `companionTargetFolder` resolves it, the definitions as `compilerDefines`
 * reads them, and `standIns` as `headersStandInsOf` orders them. Throws a plugin error that says
 * why when there is no entry, or when the generator cannot build what it declares: anything but
 * one Objective-C or C++ target, a field it does not render, a folder `companionTargetFolder`
 * rejects, a compiler flag other than a definition, a platform other than an iOS version, or a
 * dependency COMPANION_DEPENDENCIES does not map.
 */
function companionPackage(product) {
  if (product == null) {
    throw pluginError({
      what: 'Its spm.config.json has no entry for it, or the file cannot be read.',
    });
  }
  const unrendered = (fields, allowed) => Object.keys(fields).filter((key) => !allowed.has(key));
  const unrenderedProductFields = unrendered(product, COMPANION_PRODUCT_FIELDS);
  if (unrenderedProductFields.length > 0) {
    throw pluginError({
      what: `Its entry sets ${quotedNames(unrenderedProductFields)}, which the generated package cannot declare.`,
    });
  }
  const platforms = product.platforms ?? [];
  if (!Array.isArray(platforms)) throw pluginError({ what: 'Its "platforms" is not a list.' });
  const platform = platforms.find(
    (candidate) => typeof candidate !== 'string' || !COMPANION_PLATFORM.test(candidate)
  );
  if (platform !== undefined) {
    throw pluginError({
      what: `Its platform ${JSON.stringify(platform)} is not an iOS floor such as iOS("16.4").`,
    });
  }
  if (!Array.isArray(product.targets)) throw pluginError({ what: 'Its "targets" is not a list.' });
  if (product.targets.length !== 1) {
    throw pluginError({
      what: `It declares ${product.targets.length} targets, and the generated package builds exactly one.`,
    });
  }
  const [target] = product.targets;
  if (target === null || typeof target !== 'object')
    throw pluginError({ what: 'Its target is not an object.' });
  if (!COMPANION_TARGET_TYPES.has(target.type)) {
    throw pluginError({
      what: `Its target type ${JSON.stringify(target.type)} is not supported. The generated package builds only an "objc" or a "cpp" target.`,
    });
  }
  if (typeof target.name !== 'string') throw pluginError({ what: 'Its target has no name.' });
  const unrenderedTargetFields = unrendered(target, COMPANION_TARGET_FIELDS);
  if (unrenderedTargetFields.length > 0) {
    throw pluginError({
      what: `Its target sets ${quotedNames(unrenderedTargetFields)}, which the generated package cannot declare.`,
    });
  }
  const folder = companionTargetFolder(target);
  const defines = compilerDefines(target.compilerFlags);
  const dependencies = [...(product.externalDependencies ?? []), ...(target.dependencies ?? [])];
  const unmapped = dependencies.filter((name) => !Object.hasOwn(COMPANION_DEPENDENCIES, name));
  if (unmapped.length > 0) {
    throw pluginError({
      what: `It depends on ${quotedNames(unmapped)}, which no package the plugin generates provides.`,
    });
  }
  const packages = new Set(dependencies.map((name) => COMPANION_DEPENDENCIES[name]));
  return {
    name: product.name,
    platforms,
    target,
    ...folder,
    defines,
    standIns: withDependedStandIns(
      Object.keys(HEADERS_STAND_INS).filter((name) => packages.has(name))
    ),
    placeholders: Object.keys(RN_LIBRARY_PLACEHOLDERS).filter((name) => packages.has(name)),
  };
}

/**
 * Module manifests depend on the product, so it keeps the package's name. A binary target
 * cannot have dependencies, so the `<name>Dependencies` source target carries them.
 *
 * @param dependencies `{ name, product, path }` for each package the stand-in depends on, `path`
 *   relative to the stand-in.
 * @param reactDependencies `{ packages, products }`: React Native's package declarations and
 *   product dependencies, as `react-descriptor.js` writes them, empty for no React headers.
 */
function standInManifest(name, productName, dependencies, reactDependencies, iosDeploymentTarget) {
  const dependenciesTarget = `${name}Dependencies`;
  const lines = (indent, entries) => entries.map((entry) => `${indent}${entry},\n`).join('');
  const packages = [
    ...dependencies.map((d) => `.package(name: "${d.name}", path: "${d.path}")`),
    ...reactDependencies.packages,
  ];
  const products = [
    ...dependencies.map((d) => `.product(name: "${d.product}", package: "${d.name}")`),
    ...reactDependencies.products,
  ];
  return `// swift-tools-version: 6.0
// AUTO-GENERATED by expo/scripts/spm/direct.js — do not edit.
// Compile-only ${productName}. The runtime framework is linked and embedded by React
// Native outside SwiftPM.
import PackageDescription

let package = Package(
    name: "${name}",
    platforms: [.iOS("${raiseFloor(iosDeploymentTarget, PLACEHOLDER_IOS_FLOOR)}")],
    products: [
        .library(name: "${name}", targets: ["${name}", "${dependenciesTarget}"]),
    ],
    dependencies: [
${lines('        ', packages)}    ],
    targets: [
        .binaryTarget(name: "${name}", path: "${name}.xcframework"),
        .target(
            name: "${dependenciesTarget}",
            dependencies: [
${lines('                ', products)}            ],
            path: "${dependenciesTarget}"
        ),
    ]
)
`;
}

/**
 * A stand-in for a product built from source: whatever depends on it links and compiles against
 * the real product, which brings its own dependencies along.
 *
 * @param source `{ name, path, product }` of the package that builds it, `path` relative to the
 *   stand-in.
 */
function sourceStandInManifest(name, source, iosDeploymentTarget) {
  const dependenciesTarget = `${name}Dependencies`;
  const productDependency = `.product(name: "${source.product}", package: "${source.name}")`;
  const swiftHeader = source.swiftHeader
    ? swiftHeaderTarget(source.product, productDependency)
    : null;
  const targetNames = [dependenciesTarget, ...(swiftHeader != null ? [swiftHeader.name] : [])];
  return `// swift-tools-version: 6.0
// AUTO-GENERATED by expo/scripts/spm/direct.js — do not edit.
// Stands in for ${source.product}, built from source because React Native is.
import PackageDescription

let package = Package(
    name: "${name}",
    platforms: [.iOS("${raiseFloor(iosDeploymentTarget, PLACEHOLDER_IOS_FLOOR)}")],
    products: [
        .library(name: "${name}", targets: [${targetNames.map((target) => `"${target}"`).join(', ')}]),
    ],
    dependencies: [
        .package(name: "${source.name}", path: "${source.path}"),
    ],
    targets: [
        .target(
            name: "${dependenciesTarget}",
            dependencies: [
                ${productDependency},
            ],
            path: "${dependenciesTarget}"
        ),${swiftHeader != null ? `\n        ${swiftHeader.manifest},` : ''}
    ]
)
`;
}

/**
 * The placeholder's source target must not be named `productName`: SwiftPM rejects two
 * targets of one name in a graph, and the library's package declares that one.
 *
 * @param libraryPath the library's `libs/<productName>` link, relative to the placeholder.
 */
function placeholderManifest(name, libraryPath, iosDeploymentTarget) {
  const { productName } = RN_LIBRARY_PLACEHOLDERS[name];
  const dependenciesTarget = `${name}Dependencies`;
  return `// swift-tools-version: 6.0
// AUTO-GENERATED by expo/scripts/spm/direct.js — do not edit.
// Stands in for ${productName}, as React Native's sync links it.
import PackageDescription

let package = Package(
    name: "${name}",
    platforms: [.iOS("${raiseFloor(iosDeploymentTarget, PLACEHOLDER_IOS_FLOOR)}")],
    products: [
        .library(name: "${name}", targets: ["${dependenciesTarget}"]),
    ],
    dependencies: [
        .package(path: "${libraryPath}"),
    ],
    targets: [
        .target(
            name: "${dependenciesTarget}",
            dependencies: [
                .product(name: "${productName}", package: "${productName}"),
            ],
            path: "${dependenciesTarget}"
        ),
    ]
)
`;
}

/** The iOS floor a companion's Package.swift declares, or null when it declares none. */
function companionIosFloor({ platforms, placeholders }, minimumIosDeploymentTarget) {
  const declaredIos =
    platforms.map((platform) => platform.match(/^iOS\("(.+)"\)$/)?.[1]).find(Boolean) ?? null;
  return raiseFloor(
    raiseFloor(declaredIos, minimumIosDeploymentTarget),
    placeholders.length > 0 ? PLACEHOLDER_IOS_FLOOR : null
  );
}

/**
 * Mirrors the settings style of manifests.js. `includeDirectories` are relative to the target's
 * folder, as SwiftPM reads a header search path, and the definitions apply to C and C++ alike.
 *
 * @param packageName the npm package whose spm.config.json declares the companion.
 */
function companionManifest(
  packageName,
  { name, platforms, target, publicHeadersPath, defines, standIns, placeholders },
  minimumIosDeploymentTarget
) {
  const dependencies = [...standIns, ...placeholders];
  const lines = (indent, entries) => entries.map((entry) => `${indent}${entry},\n`).join('');
  const ios = companionIosFloor({ platforms, placeholders }, minimumIosDeploymentTarget);
  const platformsArgument = ios != null ? `\n    platforms: [.iOS("${ios}")],` : '';
  const packages = dependencies.map((dependency) => `.package(path: "../${dependency}")`);
  const products = dependencies.map(
    (dependency) => `.product(name: "${dependency}", package: "${dependency}")`
  );
  const settings = [
    ...(target.includeDirectories ?? []).map((directory) => `.headerSearchPath("${directory}")`),
    ...defines.map((define) =>
      define.value == null
        ? `.define("${define.name}")`
        : `.define("${define.name}", to: "${escapeSwiftString(define.value)}")`
    ),
  ];
  const cSettings = settings.join(', ');
  const cxxSettings = [...REACT_CXX_CONFIG_DEFINES, ...settings].join(', ');
  const linkedFrameworks = (target.linkedFrameworks ?? [])
    .map((framework) => `.linkedFramework("${framework}")`)
    .join(', ');
  const targetArguments = [
    `name: "${target.name}"`,
    `dependencies: [\n${lines('                ', products)}            ]`,
    `path: "${target.name}"`,
    `publicHeadersPath: "${publicHeadersPath}"`,
    ...(cSettings ? [`cSettings: [${cSettings}]`] : []),
    `cxxSettings: [${cxxSettings}]`,
    ...(linkedFrameworks ? [`linkerSettings: [${linkedFrameworks}]`] : []),
  ];
  return `// swift-tools-version: 6.0
// AUTO-GENERATED by expo/scripts/spm/direct.js — do not edit.
// The ${name} product of ${packageName}, as its spm.config.json declares it.
import PackageDescription

let package = Package(
    name: "${name}",${platformsArgument}
    products: [
        .library(name: "${name}", targets: ["${target.name}"]),
    ],
    dependencies: [
${lines('        ', packages)}    ],
    targets: [
        .target(
${targetArguments.map((argument) => `            ${argument}`).join(',\n')}
        ),
    ],
    cxxLanguageStandard: .cxx20
)
`;
}

/**
 * SwiftPM names a package by the last component of its path and does not resolve links, so
 * the library is declared through React Native's `libs/<productName>` link, never its real
 * directory: that would be a second package with the same targets.
 */
function emitRNLibraryPlaceholder(directDir, name, libraryLink, iosDeploymentTarget) {
  const pkgDir = path.join(directDir, name);
  writeIfChanged(path.join(pkgDir, `${name}Dependencies`, `${name}Dependencies.swift`), '');
  writeIfChanged(
    path.join(pkgDir, 'Package.swift'),
    placeholderManifest(name, path.relative(pkgDir, libraryLink), iosDeploymentTarget)
  );
}

function relativeSymlink(target, link) {
  const relative = path.relative(path.dirname(link), target);
  try {
    if (fs.readlinkSync(link) === relative) return;
  } catch {}
  fs.rmSync(link, { recursive: true, force: true });
  fs.symlinkSync(relative, link);
}

/** @param files contents by path relative to `dir`. */
function writeFiles(dir, files) {
  for (const [file, contents] of Object.entries(files)) {
    writeIfChanged(path.join(dir, file), contents);
  }
}

function writeIfChanged(file, contents) {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === contents) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

/**
 * @param packageRoots the directory of each package in `HEADERS_STAND_INS[name].packages`. The
 *   stand-in leaves out a package whose directory is null.
 */
function emitStandInPackage(
  directDir,
  name,
  headersXCFramework,
  packageRoots,
  reactDependencies,
  minimumIosDeploymentTarget
) {
  const { productName, standIns, packages, reactHeaders } = HEADERS_STAND_INS[name];
  const pkgDir = path.join(directDir, name);
  fs.mkdirSync(pkgDir, { recursive: true });
  fs.rmSync(path.join(pkgDir, LEGACY_STUBS_DIR), { recursive: true, force: true });
  relativeSymlink(headersXCFramework, path.join(pkgDir, `${name}.xcframework`));
  writeIfChanged(path.join(pkgDir, `${name}Dependencies`, `${name}Dependencies.swift`), '');
  const dependencies = [
    ...standIns.map((standIn) => ({
      name: standIn,
      product: standIn,
      root: path.join(directDir, standIn),
    })),
    ...packages
      .filter((dependency) => packageRoots[dependency.name] != null)
      .map((dependency) => ({ ...dependency, root: packageRoots[dependency.name] })),
  ].map(({ root, ...dependency }) => ({ ...dependency, path: path.relative(pkgDir, root) }));
  writeIfChanged(
    path.join(pkgDir, 'Package.swift'),
    standInManifest(
      name,
      productName,
      dependencies,
      reactHeaders ? reactDependencies : { packages: [], products: [] },
      minimumIosDeploymentTarget
    )
  );
}

/** @param source as `emitDirectPackage` takes it in `standInSources`. */
function emitSourceStandInPackage(directDir, name, source, minimumIosDeploymentTarget) {
  const pkgDir = path.join(directDir, name);
  writeIfChanged(path.join(pkgDir, `${name}Dependencies`, `${name}Dependencies.swift`), '');
  if (source.swiftHeader) {
    writeFiles(pkgDir, swiftHeaderTarget(source.product, '').files);
  }
  writeIfChanged(
    path.join(pkgDir, 'Package.swift'),
    sourceStandInManifest(
      name,
      { ...source, path: path.relative(pkgDir, source.path) },
      raiseFloor(source.iosDeploymentTarget, minimumIosDeploymentTarget)
    )
  );
}

/**
 * Wire one module through its own checked-in manifest. Returns the emission shape
 * `manifests.js#emitPackage` returns, so the plugin links it like any manifest package, plus
 * `localPackages`: `{ name, path }` for each package the module reaches by path that the plugin
 * does not hand React Native.
 *
 * @param headersXCFrameworks the headers xcframework of each stand-in to emit, by stand-in
 *   name: every one `headersStandInsOf(manifest)` lists that `standInSources` does not.
 * @param standInSources `{ name, path, product, iosDeploymentTarget }` of the package that builds
 *   the product of each stand-in from source, by stand-in name.
 * @param jsiHeadersPkgPath the ExpoModulesJSI headers package the plugin emits, or null when
 *   expo-modules-jsi is not autolinked.
 * @param macrosPackageRoot the expo-modules-macros package that expo-modules-core resolves.
 * @param react React Native's ReactDescriptor, or null when React Native passes none.
 * @param codegenPkgPath the app's React-GeneratedCode package, or null when there is none.
 * @param placeholders the RN library placeholders to emit: every one
 *   `rnLibraryPlaceholdersOf(manifest)` lists.
 * @param reactNativeLibsDir the `libs` directory of React Native's sync output, where it links
 *   each library that ships a Package.swift.
 * @param minimumIosDeploymentTarget the Expo modules' iOS floor. Each placeholder declares it, or
 *   PLACEHOLDER_IOS_FLOOR when that is higher or the floor is null.
 * @param settingsPackages the settings packages to emit: every one `settingsPackagesOf(manifest)`
 *   lists.
 * @param settingsInputs what their constants are read from, as SETTINGS_PACKAGES describes it.
 * @param manifest the module's manifest, as `dumpModuleManifest` parsed it.
 */
function emitDirectPackage({
  moduleRoot,
  packageName,
  outDir,
  headersXCFrameworks,
  standInSources,
  jsiHeadersPkgPath,
  macrosPackageRoot,
  react,
  codegenPkgPath,
  placeholders = [],
  reactNativeLibsDir,
  minimumIosDeploymentTarget,
  settingsPackages = [],
  settingsInputs,
  manifest,
}) {
  const { directDir, localPackages } = emitDirectNeighbours({
    dependent: packageName,
    builtFrom: 'its own Package.swift',
    outDir,
    headersXCFrameworks,
    standInSources,
    placeholders,
    settingsPackages,
    settingsInputs,
    jsiHeadersPkgPath,
    macrosPackageRoot,
    react,
    codegenPkgPath,
    reactNativeLibsDir,
    minimumIosDeploymentTarget,
  });
  const link = path.join(directDir, packageName);
  fs.mkdirSync(path.dirname(link), { recursive: true });
  relativeSymlink(moduleRoot, link);
  fs.rmSync(path.join(outDir, 'expo-source', manifest.name), { recursive: true, force: true });

  return {
    ok: {
      packageDep: { name: manifest.name, path: link },
      productDeps: manifest.products.map((p) => ({ name: p.name, package: manifest.name })),
      spmProductNames: [
        ...new Set([
          ...productDependencyNamesOf(manifest).filter(
            (name) =>
              !Object.hasOwn(HEADERS_STAND_INS, name) &&
              !Object.hasOwn(RN_LIBRARY_PLACEHOLDERS, name)
          ),
          ...placeholders.map((name) => RN_LIBRARY_PLACEHOLDERS[name].productName),
        ]),
      ],
      spmPackageNames: (manifest.dependencies ?? []).flatMap((dependency) =>
        (dependency.sourceControl ?? [])
          .filter((declared) => declared.location?.remote != null && declared.identity != null)
          .map((declared) => declared.identity)
      ),
      partlyProvidedPackages: [],
      localPackages: [...localPackages, ...declaredLocalPackages(manifest)],
      iosDeploymentTarget: dumpedIosFloor(manifest),
    },
  };
}

/** `{ name, path }` for each package a dumped manifest declares by path, `name` null if unnamed. */
function declaredLocalPackages(manifest) {
  return (manifest.dependencies ?? []).flatMap((dependency) =>
    (dependency.fileSystem ?? []).map((declared) => ({
      name: declared.nameForTargetDependencyResolutionOnly ?? null,
      path: declared.path,
    }))
  );
}

/**
 * Generates a companion's package, as `companionPackage` planned it, beside the stand-ins and
 * placeholders it depends on. The parameters are those of `emitDirectPackage`, where
 * `moduleRoot` and `packageName` name the module whose spm.config.json declares the companion.
 *
 * @param macrosPackageRoot the expo-modules-macros package, or null to leave the macro plugin out
 *   of the ExpoModulesCore headers package. Only a Swift module uses the macros, and the plugin's
 *   package depends on swift-syntax, which SwiftPM must fetch.
 */
function emitCompanionPackage({
  moduleRoot,
  packageName,
  companion,
  outDir,
  headersXCFrameworks,
  standInSources,
  jsiHeadersPkgPath,
  macrosPackageRoot,
  react,
  codegenPkgPath,
  reactNativeLibsDir,
  minimumIosDeploymentTarget,
}) {
  if (!fs.existsSync(path.join(moduleRoot, companion.targetPath))) {
    throw pluginError({
      what: `${packageName} has no folder ${companion.targetPath} for the ${companion.target.name} target at ${moduleRoot}.`,
      why:
        companion.publicHeadersPath === 'include'
          ? 'An entry without "path" takes its target from ios/<target name>, with the public headers in include.'
          : 'Its spm.config.json entry names that folder as "path".',
    });
  }
  const { directDir, localPackages } = emitDirectNeighbours({
    dependent: companion.name,
    builtFrom: `a Package.swift generated from ${packageName}'s spm.config.json`,
    outDir,
    headersXCFrameworks,
    standInSources,
    placeholders: companion.placeholders,
    jsiHeadersPkgPath,
    macrosPackageRoot,
    react,
    codegenPkgPath,
    reactNativeLibsDir,
    minimumIosDeploymentTarget,
  });
  const pkgDir = path.join(directDir, companion.name);
  fs.mkdirSync(pkgDir, { recursive: true });
  relativeSymlink(
    path.join(moduleRoot, companion.targetPath),
    path.join(pkgDir, companion.target.name)
  );
  writeIfChanged(
    path.join(pkgDir, 'Package.swift'),
    companionManifest(packageName, companion, minimumIosDeploymentTarget)
  );

  return {
    ok: {
      packageDep: { name: companion.name, path: pkgDir },
      productDeps: [{ name: companion.name, package: companion.name }],
      spmProductNames: [],
      partlyProvidedPackages: [],
      localPackages,
      iosDeploymentTarget: companionIosFloor(companion, minimumIosDeploymentTarget),
    },
  };
}

/** Throws when one of the `packages` that ExpoModulesCore's interface needs, by name, is missing. */
function assertInterfacePackages(
  { dependent, builtFrom, packages },
  { jsiHeadersPkgPath, macrosPackageRoot }
) {
  if (packages.has(JSI_HEADERS) && jsiHeadersPkgPath == null) {
    throw pluginError({
      what: `${dependent} is built from ${builtFrom} and needs the ExpoModulesJSI headers, but expo-modules-jsi is not autolinked.`,
      why: 'The ExpoModulesCore headers it compiles against re-export ExpoModulesJSI.',
      how: `expo-modules-core depends on expo-modules-jsi, so reinstall your JavaScript dependencies, and remove expo-modules-jsi from \`"expo": { "autolinking": { "exclude": [...] } }\` in your package.json if it is listed there. ${rerunSpmUpdate()}`,
    });
  }
  if (
    macrosPackageRoot != null &&
    packages.has(MACROS_PACKAGE) &&
    !fs.existsSync(path.join(macrosPackageRoot, 'Package.swift'))
  ) {
    throw pluginError({
      what: `${dependent} is built from ${builtFrom} and needs the Expo Swift macros as a Swift package, but ${MACROS_PACKAGE} at ${macrosPackageRoot} has no Package.swift.`,
      why: `SwiftPM builds the macro plugin from that package, and versions of ${MACROS_PACKAGE} before 0.29.0 ship it only as a prebuilt binary.`,
      how: `expo-modules-core must depend on ${MACROS_PACKAGE} 0.29.0 or later. Run \`npx expo install --fix\` to align the Expo package versions. ${rerunSpmUpdate()}`,
    });
  }
}

/**
 * Writes `<outDir>/direct` with the stand-ins in `headersXCFrameworks` and `standInSources`, the
 * `placeholders` and the `settingsPackages`, once every package they need is known to exist.
 * Returns that directory, and `localPackages`: the packages written there, with each package and
 * React Native library link they depend on.
 *
 * @param dependent the package that depends on them, as errors name it.
 * @param builtFrom the Package.swift `dependent` is built from, as errors describe it.
 */
function emitDirectNeighbours({
  dependent,
  builtFrom,
  outDir,
  headersXCFrameworks,
  standInSources = {},
  placeholders,
  settingsPackages = [],
  settingsInputs,
  jsiHeadersPkgPath,
  macrosPackageRoot,
  react,
  codegenPkgPath,
  reactNativeLibsDir,
  minimumIosDeploymentTarget,
}) {
  const standIns = Object.keys(headersXCFrameworks);
  const packages = new Set(
    standIns.flatMap((name) =>
      HEADERS_STAND_INS[name].packages.map((dependency) => dependency.name)
    )
  );
  assertInterfacePackages(
    { dependent, builtFrom, packages },
    { jsiHeadersPkgPath, macrosPackageRoot }
  );
  const libraryLinks = rnLibraryLinks(dependent, placeholders, reactNativeLibsDir);
  const settings = settingsPackageContents(dependent, settingsPackages, settingsInputs);
  const directDir = path.join(outDir, 'direct');
  fs.mkdirSync(directDir, { recursive: true });
  const packageRoots = { [JSI_HEADERS]: jsiHeadersPkgPath, [MACROS_PACKAGE]: macrosPackageRoot };
  const localPackages = [
    ...[...standIns, ...Object.keys(standInSources)].map((name) => ({
      name,
      path: path.join(directDir, name),
    })),
    ...[...packages]
      .filter((name) => packageRoots[name] != null)
      .map((name) => ({ name, path: packageRoots[name] })),
    ...Object.entries(libraryLinks).flatMap(([name, libraryLink]) => [
      { name, path: path.join(directDir, name) },
      { name: RN_LIBRARY_PLACEHOLDERS[name].productName, path: libraryLink },
    ]),
    ...settings.map(({ name }) => ({ name, path: path.join(directDir, name) })),
  ];
  const reactDependencies = {
    packages: react != null ? reactPackageDeclarations(react, codegenPkgPath) : [],
    products: react != null ? reactProductDependencies(react) : [],
  };
  for (const name of standIns) {
    emitStandInPackage(
      directDir,
      name,
      headersXCFrameworks[name],
      packageRoots,
      reactDependencies,
      minimumIosDeploymentTarget
    );
  }
  for (const [name, source] of Object.entries(standInSources)) {
    emitSourceStandInPackage(directDir, name, source, minimumIosDeploymentTarget);
  }
  for (const [name, libraryLink] of Object.entries(libraryLinks)) {
    emitRNLibraryPlaceholder(directDir, name, libraryLink, minimumIosDeploymentTarget);
  }
  for (const contents of settings) {
    for (const [file, text] of Object.entries(settingsPackageFiles(contents))) {
      writeIfChanged(path.join(directDir, contents.name, file), text);
    }
  }
  return { directDir, localPackages };
}

/**
 * The `{ name, constants }` of each of the `settingsPackages`, read from `settingsInputs`. Fails
 * when the npm package whose settings one holds is not autolinked.
 *
 * @param dependent the package that depends on them, as the error names it.
 */
function settingsPackageContents(dependent, settingsPackages, settingsInputs) {
  return settingsPackages.map((name) => {
    const { packageName, constants } = SETTINGS_PACKAGES[name];
    if (!settingsInputs.autolinkedPackages.has(packageName)) {
      throw pluginError({
        what: `${dependent}'s Package.swift depends on ${name}, but ${packageName} is not autolinked.`,
        why: `${name} holds the build settings of ${packageName}, so the plugin generates it only for an app that autolinks ${packageName}.`,
        how: `Install ${packageName} with \`npx expo install ${packageName}\`, or remove ${name} from ${dependent}'s Package.swift. ${rerunSpmUpdate()}`,
      });
    }
    return { name, constants: constants(settingsInputs) };
  });
}

/**
 * React Native's `libs/<productName>` link to the library of each of the `placeholders`, by
 * placeholder. Fails when React Native's sync linked no package there.
 *
 * @param dependent the package that depends on the placeholders, as the error names it.
 */
function rnLibraryLinks(dependent, placeholders, reactNativeLibsDir) {
  const libraryLinks = Object.fromEntries(
    placeholders.map((name) => [
      name,
      path.join(reactNativeLibsDir, RN_LIBRARY_PLACEHOLDERS[name].productName),
    ])
  );
  for (const [name, libraryLink] of Object.entries(libraryLinks)) {
    if (fs.existsSync(libraryLink)) continue;
    const {
      packageName: libraryPackage,
      productName,
      packageSwiftVersions,
    } = RN_LIBRARY_PLACEHOLDERS[name];
    const versions = packageSwiftVersions != null ? ` (${packageSwiftVersions})` : '';
    throw pluginError({
      what: `${dependent}'s Package.swift depends on ${name}, but React Native linked no ${productName} package at ${libraryLink}.`,
      why: `${libraryPackage} is not installed in the app, or the installed version ships no Package.swift, so React Native's sync did not link it.`,
      how: `Install a version of ${libraryPackage} that ships a Package.swift${versions}. \`npx expo install ${libraryPackage}\` can pick a version that does not. ${rerunSpmUpdate()}`,
    });
  }
  return libraryLinks;
}

/**
 * `swift package dump-package` of the checked-in manifest at `moduleRoot`: the JSON the
 * tool printed, and its parse.
 */
function dumpModuleManifest(moduleRoot, packageName) {
  try {
    const json = runDumpPackage(moduleRoot);
    return { json, manifest: JSON.parse(json) };
  } catch (error) {
    throw pluginError(
      {
        what: `${packageName}'s Package.swift could not be evaluated: ${dumpFailureDetail(error)}.`,
        why: `${packageName} is built from source, so the plugin reads its manifest with \`swift package dump-package\` to decide how to build it and to find the products it exports.`,
        how: `Fix the Package.swift in ${moduleRoot}; run \`swift package dump-package\` in that folder to see the full error. If the swift command is missing, install Xcode and select its command line tools with \`sudo xcode-select --switch /Applications/Xcode.app\`. ${rerunSpmUpdate()}`,
      },
      { cause: error }
    );
  }
}

function dumpFailureDetail(error) {
  if (error.code === 'ENOENT') return 'the swift command was not found';
  const output =
    typeof error.stderr === 'string' && error.stderr.trim() ? error.stderr : error.message;
  return output.trim().split('\n')[0];
}

module.exports = {
  HEADERS_STAND_INS,
  JSI_HEADERS,
  MACROS_PACKAGE,
  RN_LIBRARY_PLACEHOLDERS,
  assertInterfacePackages,
  companionPackage,
  compilerDefines,
  dumpModuleManifest,
  emitCompanionPackage,
  emitDirectPackage,
  headersStandInsOf,
  productDependenciesOf,
  relativeSymlink,
  rnLibraryLinks,
  rnLibraryPlaceholdersOf,
  writeFiles,
  writeIfChanged,
  settingsPackagesOf,
};
