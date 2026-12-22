/**
 * Expo SwiftPM autolinking plugin (PREVIEW).
 *
 * Invoked by React Native's `react-native spm` tooling (add / update / build-time
 * sync) via `swiftpmConfig.autolinkingPlugin` in `expo/package.json` (RN 0.89+) or
 * `spm.autolinkingPlugin` in `expo/react-native.config.js` (RN 0.88).
 * It contributes Expo's native modules into RN's SwiftPM autolinking graph, in
 * two forms:
 *
 *   - PRECOMPILED  — modules with built Debug + Release xcframeworks
 *     (ExpoModulesCore, ExpoModulesWorklets, …): declared to
 *     RN as paired dynamic frameworks. RN selects, links, embeds, and signs
 *     them outside SwiftPM. ExpoModulesJSI is the exception: an app build
 *     phase compiles it against the app's React Native.
 *   - SOURCE-BUILT — modules compiled from source (Expo, EXConstants, …):
 *     emitted as a source `Package.swift`. Pure-Swift modules are a single
 *     target; mixed Swift/ObjC modules need a checked-in Package.swift.
 *
 * SwiftPM receives only Expo's invariant source products and a compile-only
 * framework interface tree (headers/module interfaces, never Mach-O binaries).
 * The plugin returns DATA; RN owns the merge into its generated tree.
 *
 * React is referenced through `context.react` (the ReactDescriptor RN passes):
 * a single source of truth for the React package ref + the product set, so this
 * plugin never re-derives RN's package path / identity / product names.
 *
 * NOTE: RN invokes the plugin SYNCHRONOUSLY (`plugin(context)`, no await), so
 * everything shells out via `execFileSync` (see cli.js) rather than awaiting.
 *
 * The logic is split across sibling modules — cli.js (I/O), metadata.js (the
 * prebuilt-metadata document), classify.js (discovery), app-target.js (the app's
 * Xcode target), flavored-frameworks.js (precompiled frameworks),
 * react-descriptor.js + manifests.js (rendering),
 * podspec.js (podspec reading), autolink-gate.js (`autolinkWhen` gates),
 * script-phases.js (build script phases), diagnostics.js (errors and
 * warnings) — with unit tests in __tests__/. This file is just the orchestrator.
 */

'use strict';

const autolinking = require('expo-modules-autolinking/exports');
const fs = require('fs');
const { createRequire } = require('module');
const path = require('path');

const {
  readPodfileProperties,
  resolveAppTarget,
  xcodeProjectsContaining,
} = require('./app-target');
const {
  autolinkConditionKey,
  autolinkConditionLabel,
  autolinkConditionMet,
  selectSpmPackages,
  spmPackageConditionProblem,
} = require('./autolink-gate');
const { resolveExpoModules, generateModulesProvider } = require('./cli');
const {
  collectWatchPaths,
  documentedPackageRoot,
  findModuleRoot,
  moduleNeedsReact,
  scanAppleSources,
} = require('./classify');
const { configureSpmUpdateCommand, spmUpdateCommand } = require('./commands');
const {
  appSwiftPackageCollisionError,
  classifyUnsupported,
  collectDuplicatePods,
  collectPodfileOnlySettings,
  collectRootConflicts,
  createDiagnostics,
  gatedPackageInManifestError,
  invalidAppSwiftPackagesError,
  isPluginError,
  patchedSwiftPackageCollisionError,
  pluginError,
  realPathOrSelf,
  renderBuildFromSourceFallbackWarning,
  renderExtraPodsWarning,
  renderLeftOutCompanionWarning,
  renderPartlyProvidedPackageWarning,
  renderPodfileOnlySettingsWarning,
  renderRootConflictWarning,
  renderUnmappedDependencyWarning,
  renderXcconfigLinkerWarning,
  reportUnsupported,
  BUILD_FROM_SOURCE_OPTION,
  rerunSpmUpdate,
  stopBuild,
  unmappedPodDependencies,
  APP_SWIFT_PACKAGES_PROPERTY,
  USE_PRECOMPILED_MODULES_PROPERTY,
} = require('./diagnostics');
const {
  PRECOMPILED_SOURCE_KINDS,
  artifactBaseDirs,
  assertDistinctFlavoredFrameworks,
  assertHeadersMatchSources,
  byteOrder,
  frameworkSource,
  hasPrecompiledArtifact,
  headersXCFrameworkDirs,
  headersXCFrameworkSearchPaths,
  isReleaseStub,
  prepareCompileInterfaces,
  resolveFlavoredFramework,
  resolveHeadersXCFramework,
  resolveHeadersXCFrameworkWithSource,
  resolveSpmDependencyFrameworks,
} = require('./flavored-frameworks');
const { emitCoreSourcePackage } = require('./core-source');
const {
  HEADERS_STAND_INS,
  companionPackage,
  dumpModuleManifest,
  emitCompanionPackage,
  emitDirectPackage,
  headersStandInsOf,
  productDependenciesOf,
  rnLibraryLinks,
  rnLibraryPlaceholdersOf,
  writeFiles,
  writeIfChanged,
  settingsPackagesOf,
} = require('./direct');
const {
  dumpedIosFloor,
  emitExpoModulesJSIHeadersPackage,
  emitPureSwiftSourcePackage,
  emitSourceManifestPackage,
  JSI_HEADERS,
  raiseFloor,
  resolveTargetPaths,
  spmPackageIdentity,
} = require('./manifests');
const { APP_HEADERS, appSwiftHeadersFiles } = require('./swift-headers');
const { readPrebuiltMetadata } = require('./metadata');
const { linkPatchedPackages } = require('./patched-packages');
const { readPodspecFacts } = require('./podspec');
const { reactNativeSyncPackages } = require('./react-descriptor');
const { scriptPhasesForModules } = require('./script-phases');
const { swiftPMIdentity, swiftPackageProblem } = require('./swift-packages');
const { logBoxEnabled, updatesNativeDebug } = require('./settings-packages');
const {
  guardSQLCipherBuild,
  warnSQLiteProperties,
  warnUnlinkedSQLiteVec,
} = require('./sqlite-guard');

const CORE_POD = 'ExpoModulesCore';
const CORE_PACKAGE = 'expo-modules-core';
const JSI_POD = 'ExpoModulesJSI';
const LOG_BOX_PACKAGE = '@expo/log-box';
/** The `fromSetting` of every module when React Native is built from source. */
const REACT_NATIVE_FROM_SOURCE = 'react-native-source';

/** npm name → autolinked root, only for roots still on disk. */
function collectAutolinkedRoots(autolinking) {
  const roots = new Map();
  for (const [packageName, dependency] of Object.entries(autolinking?.dependencies ?? {})) {
    if (dependency?.root != null && fs.existsSync(dependency.root)) {
      roots.set(packageName, dependency.root);
    }
  }
  return roots;
}

/**
 * Root: documented (if on disk) → autolinked → walk. The product name can differ from
 * the pod name (react-native-skia → RNSkia).
 *
 * `declaringRoot` is the root of the package that lists the pod: the document is keyed
 * by pod name, so it documents only one of two packages that list the same pod. A
 * podspec dir that is gone is its own declaring root, or two missing packages would
 * walk up to one ancestor and pass for one.
 */
function podIdentity(record, pod, packageName, autolinkedRoot, readModuleRoot) {
  const documentedRoot = documentedPackageRoot(record);
  const walkedRoot = autolinkedRoot ?? findModuleRoot(pod.podspecDir);
  const declaringRoot =
    autolinkedRoot == null && !fs.existsSync(pod.podspecDir) ? pod.podspecDir : walkedRoot;
  const moduleRoot = documentedRoot ?? walkedRoot;
  return {
    podName: pod.podName,
    packageName,
    documentedRoot,
    autolinkedRoot,
    declaringRoot,
    moduleRoot,
    productName: record?.productName ?? pod.podName,
    prebuildProduct:
      record != null ? { name: record.productName, sourceOnly: record.sourceOnly } : null,
    iosDeploymentTarget: record?.iosDeploymentTarget ?? null,
    spmPackages: record?.spmPackages ?? [],
    expoDependencies: record?.expoDependencies ?? [],
    autolinkWhen: record?.autolinkWhen ?? null,
    sources: readModuleRoot.sources(moduleRoot),
    podspec: readPodspecFacts({ podName: pod.podName, podspecDir: pod.podspecDir, moduleRoot }),
  };
}

/** `read`, run at most once per module root: several pods can share one. */
function oncePerModuleRoot(read) {
  const results = new Map();
  return (moduleRoot) => {
    if (!results.has(moduleRoot)) results.set(moduleRoot, read(moduleRoot));
    return results.get(moduleRoot);
  };
}

/**
 * Every pod's identity, keyed by the pod, resolved once so every pass agrees on it.
 *
 * @param metadata `readPrebuiltMetadata()`: records by pod name.
 */
function resolvePodIdentities(modules, metadata, autolinkedRoots) {
  const readModuleRoot = { sources: oncePerModuleRoot(scanAppleSources) };
  const identities = new Map();
  for (const mod of modules) {
    for (const pod of mod.pods ?? []) {
      const record = metadata.get(pod.podName);
      if (record?.spmPackagesError != null) throw record.spmPackagesError;
      identities.set(pod, {
        ...podIdentity(
          record,
          pod,
          mod.packageName,
          autolinkedRoots.get(mod.packageName),
          readModuleRoot
        ),
        debugOnly: mod.debugOnly === true,
      });
    }
  }
  return identities;
}

/**
 * `autolinkWhen` by real package root, then product name (first entry wins). Read from the
 * document: autolinking never resolves a companion pod such as expo-camera's barcode scanner.
 */
function indexAutolinkConditions(metadata) {
  const byRoot = new Map();
  for (const { packageRoot, productName, autolinkWhen } of metadata.values()) {
    if (packageRoot == null) continue;
    const root = realPathOrSelf(path.resolve(packageRoot));
    const products = byRoot.get(root) ?? new Map();
    byRoot.set(root, products);
    if (!products.has(productName)) products.set(productName, autolinkWhen);
  }
  return byRoot;
}

/**
 * The gate for one product of the module at `moduleRoot`, or null when it declares
 * none. A product no entry matches stays ungated: withholding one because a path
 * failed to line up would drop a module with no diagnostic at all.
 */
function productAutolinkCondition(autolinkConditions, moduleRoot, productName) {
  return autolinkConditions.get(realPathOrSelf(path.resolve(moduleRoot)))?.get(productName) ?? null;
}

/**
 * The gated products autolinking never resolves as a pod, by real package root: companions
 * such as expo-camera's barcode scanner, which a checked-in manifest links or
 * `linkPrecompiledCompanions` links from its own XCFramework, and expo-modules-core's
 * worklets adapter, whose package `linkGeneratedCompanions` generates. A manifestOnly product
 * is no companion: only its module's checked-in manifest declares it, and CocoaPods never
 * registers it.
 */
function indexGatedCompanions(metadata, resolvedPodNames) {
  const byRoot = new Map();
  for (const [podName, record] of metadata) {
    const {
      packageRoot,
      productName,
      sourceOnly,
      spmPackages,
      spmPackagesError,
      autolinkWhen,
      iosDeploymentTarget,
    } = record;
    if (autolinkWhen == null || packageRoot == null || resolvedPodNames.has(podName)) continue;
    if (record.manifestOnly) continue;
    const root = realPathOrSelf(path.resolve(packageRoot));
    byRoot.set(root, [
      ...(byRoot.get(root) ?? []),
      {
        podName,
        productName,
        sourceOnly,
        spmPackages,
        spmPackagesError,
        autolinkWhen,
        iosDeploymentTarget,
      },
    ]);
  }
  return byRoot;
}

/**
 * Only a checked-in manifest's products have their autolinkWhen checked. A gated pod
 * linked any other way fails the sync whichever way its condition falls. Its module's
 * gated companions are left out, which differs from CocoaPods only where a companion's
 * condition is met. Such a companion fails the sync only when a Podfile property
 * decides it, because the app can switch that off; a pod or npm package condition is
 * met by what the app installs for its own reasons, so refusing it would block the app.
 * A companion linked from its own XCFramework, or whose package pass 3 generated, is not
 * left out.
 *
 * @param linked the precompiled and pure-Swift records, in pass order.
 * @param linkedCompanions the pod names of the companions linked precompiled or generated.
 * @param skippedCompanions why pass 3 generated no package, by companion pod name.
 * @returns the `refusals` that fail the sync, and the `leftOutCompanions` to warn about.
 */
function uncheckedAutolinkConditions(
  linked,
  { gatedCompanions, linkedCompanions, skippedCompanions, manifestRoots, autolinkGate }
) {
  const companionRootsSeen = new Set();
  const refusals = [];
  const leftOutCompanions = [];
  for (const { identity, linkedAs } of linked) {
    const { podName, packageName, moduleRoot, productName, autolinkWhen } = identity;
    const subject = { packageName, moduleRoot, precompiled: linkedAs === 'precompiled' };
    const refusal = { reason: 'unchecked-autolink-condition', ...subject };
    if (autolinkWhen != null) refusals.push({ ...refusal, podName, productName });
    const root = path.resolve(moduleRoot);
    if (manifestRoots.has(root) || companionRootsSeen.has(root)) continue;
    companionRootsSeen.add(root);
    for (const companion of gatedCompanions.get(realPathOrSelf(root)) ?? []) {
      if (linkedCompanions.has(companion.podName)) continue;
      if (!autolinkConditionMet(companion.autolinkWhen, autolinkGate)) continue;
      if (autolinkConditionKey(companion.autolinkWhen) === 'podfileProperty') {
        refusals.push({ ...refusal, ...companion, linkedThrough: podName });
      } else {
        leftOutCompanions.push({
          ...subject,
          ...companion,
          linkedThrough: podName,
          skipReason: skippedCompanions.get(companion.podName),
        });
      }
    }
  }
  return { refusals, leftOutCompanions };
}

/**
 * The gated companions a checked-in manifest does not export, where their condition
 * is met: there CocoaPods would link them. Matched by real path, because a companion's
 * documented root and its module's root can reach one directory through different
 * symlinks.
 */
function companionsNotExportedByManifests(emitted, { gatedCompanions, autolinkGate }) {
  const companionsByRealRoot = new Map();
  for (const [root, companions] of gatedCompanions) {
    const realRoot = realPathOrSelf(root);
    companionsByRealRoot.set(realRoot, [
      ...(companionsByRealRoot.get(realRoot) ?? []),
      ...companions,
    ]);
  }
  return emitted
    .filter((r) => r.linkedAs === 'manifest')
    .flatMap(({ identity: { packageName, moduleRoot }, emission }) => {
      const exported = new Set(emission.productDeps.map((dep) => dep.name));
      return (companionsByRealRoot.get(realPathOrSelf(moduleRoot)) ?? [])
        .filter(
          (companion) =>
            !exported.has(companion.productName) &&
            autolinkConditionMet(companion.autolinkWhen, autolinkGate)
        )
        .map((companion) => ({
          reason: 'companion-not-exported-by-manifest',
          packageName,
          moduleRoot,
          ...companion,
        }));
    });
}

/**
 * A pod nothing covers, with every refusal that applies to it: those recorded at
 * its module root, if any, and what its identity alone says. `classifyUnsupported`
 * reports the most specific of them.
 */
function uncoveredPod(identity, ...refusals) {
  const { podName, packageName, moduleRoot, prebuildProduct, sources } = identity;
  const productName = prebuildProduct?.name ?? null;
  const prebuildable = prebuildProduct != null && !prebuildProduct.sourceOnly;
  const ownReport = {
    reason: sources.hasSources ? 'mixed-no-manifest' : 'no-apple-sources',
    productName,
  };
  const candidates = [
    ...refusals,
    prebuildable ? { reason: 'prebuild-available', productName } : null,
    ownReport,
  ];
  return { podName, packageName, moduleRoot, refusals: candidates.filter((r) => r != null) };
}

/**
 * What the passes decided for each pod, keyed by pod name: CocoaPods pod names are
 * unique, so a name two packages list is one pod. `linkedAs` is `'build-phase'`,
 * `'precompiled'`, `'core-source'` (see `linkCoreSource`), `'manifest'`, `'pure-swift'`,
 * `'umbrella'` (nothing to compile, so nothing linked) or null. ExpoModulesJSI starts as
 * `'build-phase'` (see `linkExpoModulesJSI`). A precompiled record carries its
 * `framework`; `linkPrecompiledPods` documents `buildFromSource`.
 */
function podRecords(identities) {
  const records = new Map();
  for (const identity of identities.values()) {
    if (!records.has(identity.podName)) {
      const linkedAs = identity.podName === JSI_POD ? 'build-phase' : null;
      records.set(identity.podName, { identity, linkedAs });
    }
  }
  return records;
}

/**
 * Before pass 1 — ExpoModulesJSI is never linked precompiled, whatever artifacts exist:
 * it must be compiled against the app's React Native, which the app's "Build
 * ExpoModulesJSI" phase does. Source packages compile against its headers package
 * instead. Returns that package's directory, or null when expo-modules-jsi is not
 * autolinked.
 */
function linkExpoModulesJSI(identities, outDir, cacheDir, appRoot, { reactFromSource }) {
  const identity = [...identities.values()].find((i) => i.podName === JSI_POD);
  if (identity == null) return null;
  const { packageName, moduleRoot, productName } = identity;
  const headers = resolveHeadersXCFramework({ packageName, moduleRoot, productName, cacheDir });
  if (headers == null) {
    const searched = headersXCFrameworkDirs(packageName, moduleRoot);
    throw pluginError({
      what: `${productName}Headers.xcframework (or .tar.gz) was not found in ${searched.join(', ')}.`,
      why: `npm ships only the headers of ${productName}, because the framework must be compiled against the app's React Native: Swift packages compile against those headers, and the app's "Build ${productName}" phase builds the framework.`,
      how: `Reinstall ${packageName} with your package manager. From the Expo repository root, build the headers with \`node tools/bin/expotools.js prebuild ${packageName}\`.`,
    });
  }
  const builtRoot = buildPhaseJsiRoot(appRoot);
  assertHeadersMatchSources(headers, {
    packageName,
    productName,
    sourceRoots: builtRoot == null ? [moduleRoot] : [moduleRoot, builtRoot],
  });
  return emitExpoModulesJSIHeadersPackage(headers, outDir, { withSpi: reactFromSource });
}

/**
 * The expo-modules-jsi the app's "Build ExpoModulesJSI" phase builds, resolved through expo and
 * expo-modules-core as its launcher in script-phases.js does. Null when that chain does not resolve.
 */
function buildPhaseJsiRoot(appRoot) {
  // Not `require.resolve(..., { paths })`: from inside the expo package, Node resolves `expo` to
  // this package itself, whatever the paths.
  const dir = (name, from) =>
    path.dirname(createRequire(path.join(from, 'package.json')).resolve(`${name}/package.json`));
  try {
    return dir('expo-modules-jsi', dir('expo-modules-core', dir('expo', appRoot)));
  } catch {
    return null;
  }
}

/**
 * The entry of the app's `buildFromSource` autolinking option that matches a pod, as
 * `{ entry, exact }`, or undefined. An entry is exact for a pod when it is, character for
 * character, the pod name or the npm package name. Any other entry is a pattern, matched as
 * CocoaPods matches it in `precompiled_modules.rb#build_from_source?`: a regular expression
 * that must match the whole pod name or npm package name. An exact entry wins over a pattern.
 * An exact entry for ExpoModulesCore fails the sync, because every source package compiles
 * against the precompiled one; a pattern matching it leaves it precompiled.
 *
 * @param added exact entries the plugin adds, by entry, to why it added them. A match on one
 *   carries that reason as `addedBecause`.
 */
function buildFromSourceMatcher(userPatterns, added = new Map()) {
  const patterns = [...userPatterns, ...added.keys()];
  const entries = patterns.map((pattern) => {
    try {
      return { pattern, expression: new RegExp(`^${pattern}$`) };
    } catch (error) {
      throw pluginError(
        {
          what: `The buildFromSource entry "${pattern}" in your app's Expo autolinking options is not a valid regular expression: ${error.message}.`,
          why: 'Each entry is matched as a regular expression against the pod name and the npm package name of every module, to choose the modules built from source instead of linked precompiled.',
          how: `Fix the entry in ${BUILD_FROM_SOURCE_OPTION}. ${rerunSpmUpdate()}`,
        },
        { cause: error }
      );
    }
  });
  const matchFor = ({ podName, packageName }) => {
    const exact = patterns.find((pattern) => pattern === podName || pattern === packageName);
    if (exact != null) return { entry: exact, exact: true, addedBecause: added.get(exact) };
    const pattern = entries.find(
      ({ expression }) => expression.test(podName) || expression.test(packageName)
    )?.pattern;
    return pattern != null ? { entry: pattern, exact: false } : undefined;
  };
  const coreMatch = matchFor({ podName: CORE_POD, packageName: CORE_PACKAGE });
  if (coreMatch?.exact) {
    const coreEntry = coreMatch.entry;
    throw pluginError({
      what: `The buildFromSource entry "${coreEntry}" in your app's Expo autolinking options matches ${CORE_POD} (${CORE_PACKAGE}), which Swift Package Manager cannot build from source.`,
      why: `Under Swift Package Manager, ${CORE_POD} is always linked precompiled: every Expo module built from source compiles against its precompiled interface.`,
      how: `Remove "${coreEntry}" from ${BUILD_FROM_SOURCE_OPTION}, or narrow it so it no longer matches ${CORE_POD} or ${CORE_PACKAGE}. ${rerunSpmUpdate()}`,
    });
  }
  return matchFor;
}

/**
 * What turns precompiled Expo modules off, as the CocoaPods template Podfile decides: the Podfile
 * property set to "false" wins, otherwise the environment variable, which defaults to "1".
 */
function precompiledModulesOffBy(podfileProperties) {
  if (podfileProperties[USE_PRECOMPILED_MODULES_PROPERTY] === 'false') return 'podfile-property';
  const env = process.env[USE_PRECOMPILED_MODULES_PROPERTY];
  return env != null && env !== '1' ? 'environment' : null;
}

/** An exact entry outranks a pattern, which outranks the precompiled-modules setting. */
const matchRank = (match) => (match.exact ? 2 : match.fromSetting == null ? 1 : 0);

/** `buildFromSourceMatcher` for the app's entries, then the setting that turns precompiled off. */
function prebuiltReactMatcher(buildFromSource, xcodeRoot, podfileProperties) {
  const matchListedEntries = buildFromSourceMatcher(
    buildFromSource,
    addedBuildFromSource(buildFromSource, xcodeRoot)
  );
  const fromSetting = precompiledModulesOffBy(podfileProperties);
  return fromSetting != null
    ? (identity) => matchListedEntries(identity) ?? { exact: false, fromSetting }
    : matchListedEntries;
}

/**
 * Pass 1 — precompiled runtime frameworks. The declaration is all-or-nothing:
 * once one flavor exists, the resolver requires and prepares both before RN
 * receives the plugin result. No runtime binary enters the SwiftPM graph.
 * A pod name several packages list is looked up from each of them, in order,
 * until one has an artifact. A pod the app builds from source — buildFromSource matches
 * the pod or any package that lists it, an exact entry for any of them winning — is never
 * linked precompiled, unless it is one of `fallbackPods`; when it has an artifact, its
 * record keeps the `buildFromSource` match, so a pattern can fall back and an exact entry
 * be reported should no source route take it. A fallback pod whose artifact does not resolve
 * keeps its match too, marked `precompiledIncomplete`. No buildFromSource entry applies to a
 * debug-only pod. Returns the records it linked, in that order.
 *
 * @param matchBuildFromSource `buildFromSourceMatcher`'s result.
 * @param fallbackPods the match by pod name, for each pod linked precompiled though a pattern
 *   or the precompiled-modules setting matches it.
 */
function linkPrecompiledPods(identities, records, cacheDir, matchBuildFromSource, fallbackPods) {
  const matchesByPod = new Map();
  for (const identity of identities.values()) {
    if (fallbackPods.has(identity.podName) || identity.debugOnly) continue;
    const match = matchBuildFromSource(identity);
    const known = matchesByPod.get(identity.podName);
    if (match != null && (known == null || matchRank(match) > matchRank(known))) {
      matchesByPod.set(identity.podName, match);
    }
  }
  const linked = [];
  for (const identity of identities.values()) {
    const record = records.get(identity.podName);
    if (record.linkedAs != null) continue;
    const lookup = {
      packageName: identity.packageName,
      moduleRoot: identity.moduleRoot,
      frameworkName: identity.productName,
    };
    const match = matchesByPod.get(identity.podName);
    if (match != null) {
      if (
        record.buildFromSource == null &&
        (match.fromSetting === REACT_NATIVE_FROM_SOURCE || hasPrecompiledArtifact(lookup))
      ) {
        record.buildFromSource = match;
      }
      continue;
    }
    const framework = resolveFlavoredFramework({ ...lookup, cacheDir });
    if (framework == null) {
      if (fallbackPods.has(identity.podName)) {
        record.buildFromSource = {
          ...fallbackPods.get(identity.podName),
          precompiledIncomplete: true,
        };
      }
      continue;
    }
    Object.assign(record, { identity, linkedAs: 'precompiled', framework });
    linked.push(record);
  }
  return linked;
}

/**
 * Pass 1, for the gated companions of precompiled modules that a Podfile property decides:
 * where the condition is met, each is linked from its own XCFramework, looked up as a pod's,
 * as CocoaPods' `register_companion_pods` links it. One the app builds from source, or with
 * no XCFramework, stays unlinked, and `uncheckedAutolinkConditions` refuses it. Returns
 * precompiled records, which are not pod records: autolinking never resolves a companion.
 *
 * @param precompiled the records `linkPrecompiledPods` returned.
 */
function linkPrecompiledCompanions(
  precompiled,
  cacheDir,
  { gatedCompanions, autolinkGate, matchBuildFromSource }
) {
  const linked = [];
  const roots = new Set();
  for (const { identity } of precompiled) {
    const { packageName, moduleRoot } = identity;
    const root = realPathOrSelf(path.resolve(moduleRoot));
    if (roots.has(root)) continue;
    roots.add(root);
    const companions = gatedCompanions.get(root) ?? [];
    for (const companion of companions) {
      const { podName, productName, spmPackages, autolinkWhen } = companion;
      if (
        autolinkConditionKey(autolinkWhen) !== 'podfileProperty' ||
        !autolinkConditionMet(autolinkWhen, autolinkGate) ||
        matchBuildFromSource({ podName, packageName }) != null
      ) {
        continue;
      }
      const framework = resolveFlavoredFramework({
        packageName,
        moduleRoot,
        frameworkName: productName,
        cacheDir,
      });
      if (framework == null) continue;
      if (companion.spmPackagesError != null) throw companion.spmPackagesError;
      linked.push({
        identity: { podName, packageName, moduleRoot, productName, spmPackages },
        linkedAs: 'precompiled',
        framework,
      });
    }
  }
  return linked;
}

/**
 * Fails the sync for the debug-only pods pass 1 did not link precompiled. Only a prebuilt
 * pair keeps a debug-only module out of Release builds, so no other route may take them.
 */
function assertDebugOnlyPodsPaired(identities, records, matchBuildFromSource) {
  const unpaired = [...identities.values()].filter(
    (identity) => identity.debugOnly && records.get(identity.podName).linkedAs == null
  );
  if (unpaired.length === 0) return;
  const many = unpaired.length > 1;
  const packages = [...new Set(unpaired.map((identity) => identity.packageName))];
  const entries = [
    ...new Set(unpaired.map((identity) => matchBuildFromSource(identity)?.entry)),
  ].filter((entry) => entry != null);
  const entriesNote =
    entries.length > 0
      ? ` The buildFromSource ${entries.length > 1 ? 'entries' : 'entry'} ${entries
          .map((entry) => `"${entry}"`)
          .join(', ')} cannot build a debug-only module from source.`
      : '';
  throw pluginError({
    what: `No prebuilt Debug/Release pair was found for the debug-only Expo ${many ? 'modules' : 'module'} ${unpaired
      .map(({ productName, packageName }) => `${productName} (${packageName})`)
      .join(', ')}.`,
    why: 'Swift Package Manager links a package product in every build configuration, so a debug-only module is linked only as a prebuilt pair whose Release flavor is an empty stub, to keep development code out of Release builds.',
    how: `From the Expo repository root, build the ${many ? 'pairs' : 'pair'} with \`node tools/bin/expotools.js prebuild ${packages.join(' ')}\`, or install ${many ? 'versions' : 'a version'} of ${packages.join(', ')} that ${many ? 'ship' : 'ships'} prebuilds.${entriesNote} ${rerunSpmUpdate()}`,
  });
}

/**
 * Fails the sync for debug-only pods, where React Native is built from source: only a prebuilt
 * pair keeps such a module out of Release builds, and its Debug flavor links React.framework.
 */
function assertNoDebugOnlyPods(identities) {
  const debugOnly = [...identities.values()].filter((identity) => identity.debugOnly);
  if (debugOnly.length === 0) return;
  const packages = [...new Set(debugOnly.map((identity) => identity.packageName))];
  throw pluginError({
    what: `React Native is built from source, and the debug-only Expo ${debugOnly.length > 1 ? 'modules' : 'module'} ${debugOnly
      .map(({ productName, packageName }) => `${productName} (${packageName})`)
      .join(', ')} cannot be linked then.`,
    why: 'Swift Package Manager links a package product in every build configuration, so a debug-only module is linked only as a prebuilt pair whose Release flavor is an empty stub. The Debug flavor of that pair links React.framework, which such an app does not have.',
    how: `Exclude ${packages.join(', ')} with \`"expo": { "autolinking": { "exclude": ${JSON.stringify(packages)} } }\` in your package.json, or use the prebuilt React Native with \`${spmUpdateCommand()} --core prebuilt\`. ${rerunSpmUpdate()}`,
  });
}

/** Fails the sync for the debug-only pods whose linked pair has a Release flavor that is not a stub. */
function assertDebugOnlyReleaseStubs(identities, records) {
  const unstubbed = [...identities.values()]
    .filter((identity) => identity.debugOnly)
    .map((identity) => ({
      identity,
      release: records.get(identity.podName).framework.flavors.release,
    }))
    .filter(({ release }) => !isReleaseStub(release));
  if (unstubbed.length === 0) return;
  const many = unstubbed.length > 1;
  const packages = [...new Set(unstubbed.map(({ identity }) => identity.packageName))];
  throw pluginError({
    what: `The Release ${many ? 'flavors' : 'flavor'} of the debug-only Expo ${many ? 'modules' : 'module'} ${unstubbed
      .map(({ identity }) => `${identity.productName} (${identity.packageName})`)
      .join(', ')} ${many ? 'are not empty stubs' : 'is not an empty stub'}. Checked: ${unstubbed
      .map(({ release }) => path.join(release, 'Info.plist'))
      .join(', ')}.`,
    why: 'Swift Package Manager links a package product in every build configuration, so a Release flavor that is not a stub puts development code in Release builds.',
    how: `Install ${many ? 'versions' : 'a version'} of ${packages.join(', ')} that ${many ? 'ship' : 'ships'} a Release stub. Otherwise, from the Expo repository root, rebuild the ${many ? 'pairs' : 'pair'} with the current Expo tools so that ${many ? 'their Release flavors are stubs' : 'its Release flavor is a stub'}: \`node tools/bin/expotools.js prebuild ${packages.join(' ')}\`. ${rerunSpmUpdate()}`,
  });
}

const SOURCE_LABELS = {
  env: 'EXPO_PRECOMPILED_MODULES_PATH',
  monorepo: 'the Expo monorepo prebuild output',
  bundled: 'its npm package',
};

const describeSource = (source) => `${SOURCE_LABELS[source.kind]} (${source.dir})`;

/**
 * Compares the kind of place, not the directory: every package has its own directory in
 * each of them. Returns the `pluginError` parts describing the mix, or null when there is
 * none.
 *
 * @param referenceSource where the `referenceName` binary the subjects must match comes from.
 * @param subjects `{ label, packageName, source }` for each precompiled artifact to check.
 */
function mixedSourcesReport(referenceSource, subjects, referenceName = 'ExpoModulesCore') {
  const mixed = subjects.filter((subject) => subject.source?.kind !== referenceSource?.kind);
  if (mixed.length === 0) return null;
  const packages = [...new Set(mixed.map((subject) => subject.packageName))].join(' ');
  return {
    what: `${mixed
      .map(
        (subject) =>
          `${subject.label} (${subject.packageName}) comes from ${describeSource(subject.source)}`
      )
      .join('; ')}, but ${referenceName} comes from ${describeSource(referenceSource)}.`,
    why: `Precompiled Expo modules, and the headers Expo modules compile against, are bound to the exact ${referenceName} build they were made with, so mixing builds from different places can crash the app at launch on a missing symbol.`,
    how: `Take every precompiled module from one place: unset EXPO_PRECOMPILED_MODULES_PATH if it is set; from the Expo repository root, build the packages into the same place as ${referenceName} with \`node tools/bin/expotools.js prebuild ${packages}\`; otherwise reinstall your JavaScript dependencies so every package uses the build it ships. ${rerunSpmUpdate()}`,
  };
}

/**
 * The headers xcframework of `productName`, for direct modules to compile against. It must
 * come from the same kind of place as the precompiled `productName` binary.
 *
 * @param precompiled the records of the pods linked precompiled.
 */
function resolveHeadersStandIn({ packageName, productName }, precompiled, cacheDir) {
  const binary = precompiled.find(
    ({ identity }) => identity.packageName === packageName && identity.productName === productName
  );
  if (binary == null) {
    throw pluginError({
      what: `Expo modules built from their own Package.swift compile against ${productName}Headers.xcframework, but no precompiled ${productName} (${packageName}) is linked to check those headers against.`,
      why: `The headers must come from the same build as the ${productName} binary. Either a buildFromSource entry names ${productName} or ${packageName} exactly, or ${packageName} has no precompiled ${productName}.`,
      how: `Remove the buildFromSource entry that names ${productName} or ${packageName}. Otherwise, from the Expo repository root, run \`node tools/bin/expotools.js prebuild ${packageName}\`. ${rerunSpmUpdate()}`,
    });
  }
  const lookup = { packageName, moduleRoot: binary.identity.moduleRoot, productName };
  const binarySource = frameworkSource(binary.framework);
  const lookupRank = (source) => PRECOMPILED_SOURCE_KINDS.indexOf(source.kind);
  const builtLocally = binarySource?.kind === 'env' || binarySource?.kind === 'monorepo';
  // Headers past the place a local build of the binary comes from cannot match it, so the
  // lookup ends there: a broken copy further on would fail first, with advice that cannot
  // fix the missing headers. No headers up to that place mean the build produced none.
  const headers = resolveHeadersXCFrameworkWithSource({
    ...lookup,
    cacheDir,
    lastKind: builtLocally ? binarySource.kind : undefined,
  });
  if (builtLocally && (headers == null || lookupRank(headers.source) > lookupRank(binarySource))) {
    const prebuildPackages =
      packageName === CORE_PACKAGE ? ['expo-modules-core', 'expo-modules-jsi'] : [packageName];
    const prebuild = `\`node tools/bin/expotools.js prebuild ${prebuildPackages.join(' ')}\``;
    throw pluginError({
      what: `${productName}Headers.xcframework is missing under ${binarySource.dir}, where ${productName} comes from (${SOURCE_LABELS[binarySource.kind]}).`,
      why: `Expo modules built from their own Package.swift compile against these headers, and the headers must come from the same build as ${productName}. That build did not produce them.`,
      how:
        binarySource.kind === 'env'
          ? `Unset EXPO_PRECOMPILED_MODULES_PATH, or point it at a directory that holds a complete prebuild of ${prebuildPackages.join(' and ')}, including their headers. ${rerunSpmUpdate()}`
          : `From the Expo repository root, run ${prebuild}. ${rerunSpmUpdate()}`,
    });
  }
  if (headers == null) {
    throw pluginError({
      what: `Expo modules built from their own Package.swift compile against ${productName}Headers.xcframework, which was not found (searched ${headersXCFrameworkSearchPaths(lookup).join(', ')}).`,
      why: `The installed ${packageName} was published without a headers xcframework, or the local prebuild has not produced it yet.`,
      how: `From the Expo repository root, run \`node tools/bin/expotools.js prebuild ${packageName}\`. Otherwise upgrade ${packageName} to a version that ships a headers xcframework. ${rerunSpmUpdate()}`,
    });
  }
  const mixed = mixedSourcesReport(
    binarySource,
    [{ label: `${productName}Headers.xcframework`, packageName, source: headers.source }],
    productName
  );
  if (mixed != null) throw pluginError(mixed);
  return headers.xcframework;
}

/**
 * Throws when a target of the checked-in `manifest` depends on a product of an `spmPackages` entry,
 * of any product in the module's spm.config.json, whose `autolinkWhen` is not met: the gate cannot
 * leave out a package that manifest names. A gate it cannot evaluate is `linkPatchedPackages`'s to
 * report.
 */
function assertNoGatedPackageDependencies(
  { packageName, moduleRoot },
  manifest,
  podfileProperties
) {
  const products = readSpmConfig(moduleRoot)?.products;
  const leftOut = (Array.isArray(products) ? products : [])
    .flatMap((product) => (Array.isArray(product?.spmPackages) ? product.spmPackages : []))
    .filter(
      (pkg) =>
        pkg?.autolinkWhen != null &&
        spmPackageConditionProblem(pkg) == null &&
        !autolinkConditionMet(pkg.autolinkWhen, { podfileProperties })
    );
  if (leftOut.length === 0) return;
  const declarations = (manifest.dependencies ?? []).flatMap(
    (dependency) => Object.values(dependency ?? {})[0] ?? []
  );
  // A `.product`'s `package:` names a declaration by its identity or by the `name:` of its
  // `.package`, without case, as `parsePackageDependencies` maps them; a name no declaration
  // answers to is taken as an identity. A `.byName` dependency names no package.
  const lower = (value) => (typeof value === 'string' ? value.toLowerCase() : null);
  const identitiesNamedBy = (packageArgument) => {
    const name = lower(packageArgument);
    const named = declarations.filter((declaration) =>
      [declaration?.identity, declaration?.nameForTargetDependencyResolutionOnly].some(
        (declaredName) => lower(declaredName) === name
      )
    );
    return named.length > 0 ? named.map((declaration) => lower(declaration.identity)) : [name];
  };
  const declares = (pkg, packageArgument) => {
    if (packageArgument == null) return true;
    if (typeof pkg.url !== 'string') return false;
    return identitiesNamedBy(packageArgument).includes(spmPackageIdentity(pkg).toLowerCase());
  };
  for (const { target, product, package: packageArgument } of productDependenciesOf(manifest)) {
    const pkg = leftOut.find(
      (candidate) => candidate.productName === product && declares(candidate, packageArgument)
    );
    if (pkg == null) continue;
    const { podfileProperty } = pkg.autolinkWhen;
    throw gatedPackageInManifestError({
      packageName,
      moduleRoot,
      target,
      productName: product,
      podfileProperty,
      value: podfileProperties?.[podfileProperty] ?? null,
    });
  }
}

/**
 * The neighbours `manifest` depends on. It is built as it stands when it has any (`direct`), and
 * mirrored otherwise.
 */
function manifestNeighbours(manifest) {
  const standIns = headersStandInsOf(manifest);
  const placeholders = rnLibraryPlaceholdersOf(manifest);
  const settingsPackages = settingsPackagesOf(manifest);
  const direct = standIns.length + placeholders.length + settingsPackages.length > 0;
  return { standIns, placeholders, settingsPackages, direct };
}

/**
 * The package that builds the product of the stand-in `standIn` from source, as
 * `emitDirectPackage` takes it in `standInSources`: `corePackage` for expo-modules-core, and for
 * any other module the package `emitSourceModule` emits for its checked-in manifest.
 */
function resolveStandInSource(standIn, { identities, corePackage, outDir, dumpManifest }) {
  const { packageName, productName } = HEADERS_STAND_INS[standIn];
  if (packageName === CORE_PACKAGE) return { ...corePackage, product: productName };
  const identity = [...identities.values()].find(
    (candidate) => candidate.packageName === packageName && candidate.productName === productName
  );
  if (identity == null || !fs.existsSync(path.join(identity.moduleRoot, 'Package.swift'))) {
    throw pluginError({
      what: `An Expo module's Package.swift depends on ${standIn}, but ${packageName} ${identity == null ? 'is not autolinked' : `at ${identity.moduleRoot} has no Package.swift`}.`,
      why: `React Native is built from source, so ${productName} must be built from the sources of ${packageName} too.`,
      how: `Install ${packageName} with \`npx expo install ${packageName}\`, and remove it from \`"expo": { "autolinking": { "exclude": [...] } }\` in your package.json if it is listed there. ${rerunSpmUpdate()}`,
    });
  }
  const { manifest } = dumpManifest(identity.moduleRoot, packageName);
  return {
    name: manifest.name,
    path: manifestNeighbours(manifest).direct
      ? path.join(outDir, 'direct', packageName)
      : path.join(outDir, 'expo-source', manifest.name),
    product: productName,
    iosDeploymentTarget: dumpedIosFloor(manifest),
    // The expo-modules-core package has this target itself, for the packages without a stand-in.
    swiftHeader: true,
  };
}

function holdsSwift(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .some((entry) =>
      entry.isDirectory()
        ? holdsSwift(path.join(dir, entry.name))
        : path.extname(entry.name) === '.swift'
    );
}

/** The Swift modules in the products of the packages in `emitted`, sorted. */
function swiftModulesOf(emitted, dumpManifest) {
  const modules = emitted.flatMap(({ identity, linkedAs, emission }) => {
    if (linkedAs === 'core-source') return emission.swiftModules;
    if (linkedAs === 'pure-swift') return emission.productDeps.map((dep) => dep.name);
    if (linkedAs !== 'manifest') return [];
    const { moduleRoot, packageName } = identity;
    const { products, targets } = dumpManifest(moduleRoot, packageName).manifest;
    const inProducts = new Set(products.flatMap((product) => product.targets));
    return resolveTargetPaths(targets, moduleRoot)
      .targets.filter(
        (target) => inProducts.has(target.name) && holdsSwift(path.join(moduleRoot, target.path))
      )
      .map((target) => target.name);
  });
  return [...new Set(modules)].sort(byteOrder);
}

/** Writes the package `appSwiftHeadersFiles` describes, and returns what React Native links. */
function emitAppSwiftHeaders(emitted, dumpManifest, outDir) {
  const pkgDir = path.join(outDir, 'expo-source', APP_HEADERS);
  const moduleNames = swiftModulesOf(emitted, dumpManifest);
  const include = path.join(pkgDir, APP_HEADERS, 'include');
  for (const entry of fs.existsSync(include)
    ? fs.readdirSync(include, { withFileTypes: true })
    : []) {
    if (entry.isDirectory() && !moduleNames.includes(entry.name)) {
      fs.rmSync(path.join(include, entry.name), { recursive: true });
    }
  }
  writeFiles(pkgDir, appSwiftHeadersFiles(moduleNames));
  return {
    packageDependencies: [{ name: APP_HEADERS, path: pkgDir }],
    productDependencies: [{ name: APP_HEADERS, package: APP_HEADERS }],
  };
}

/**
 * Emits the source package of the module whose first pod is `identity`: its checked-in
 * manifest as it stands when that depends on a headers stand-in or placeholder (`direct` is then
 * set), else that manifest mirrored, or else one Swift target over its sources. A
 * pure-Swift module is refused when its podspec declares linkage, because the
 * emitted package would link less than the podspec does. Returns `{ umbrella: true }` for a
 * module whose source directory holds only its podspec, such as expo-dev-client, whose
 * podspec only depends on modules autolinked on their own. Returns null for a module with no
 * source directory: the pod's own `no-apple-sources` report covers it. Returns null too
 * for a direct module whose headers a later round provides. A pure-Swift module that depends on
 * other Expo products returns `{ awaitsExpoProducts: true }` until `expoPackages` is given.
 *
 * @param dumpManifest `dumpModuleManifest`, run at most once per real module root.
 * @param expoPackages `{ name, path, productName, iosDeploymentTarget }` of each Expo package the
 *   module declares.
 */
function emitSourceModule(identity, hasManifest, emitContext, dumpManifest, expoPackages = null) {
  const {
    moduleRoot,
    packageName,
    productName,
    iosDeploymentTarget,
    spmPackages,
    sources,
    podspec,
  } = identity;
  if (hasManifest) {
    const { json, manifest } = dumpManifest(moduleRoot, packageName);
    assertNoGatedPackageDependencies(identity, manifest, emitContext.podfileProperties);
    const { standIns, placeholders, settingsPackages, direct } = manifestNeighbours(manifest);
    if (!direct) return emitSourceManifestPackage(moduleRoot, emitContext, json);
    const resolvedStandIns = emitContext.resolveStandIns(standIns);
    if (resolvedStandIns == null) return null;
    const emission = emitDirectPackage({
      moduleRoot,
      packageName,
      outDir: emitContext.outDir,
      ...resolvedStandIns,
      jsiHeadersPkgPath: emitContext.jsiHeadersPkgPath,
      macrosPackageRoot: emitContext.macrosPackageRoot,
      react: emitContext.react,
      codegenPkgPath: emitContext.codegenPkgPath,
      placeholders,
      reactNativeLibsDir: emitContext.reactNativeLibsDir,
      minimumIosDeploymentTarget: emitContext.minimumIosDeploymentTarget,
      settingsPackages,
      settingsInputs: emitContext.settingsInputs,
      manifest,
    });
    return { ...emission, direct: true, settingsPackages };
  }
  if (podspec.linkage != null) {
    return { refusal: { reason: 'needs-manifest-for-linkage', ...podspec.linkage } };
  }
  if (!sources.hasSources) return sources.hasSourceDir ? { umbrella: true } : null;
  if (expoPackages == null && identity.expoDependencies.length > 0) {
    return { awaitsExpoProducts: true };
  }
  const linkedSpmPackages = selectSpmPackages(spmPackages, emitContext.podfileProperties).map(
    ({ pkg }) => pkg
  );
  return emitPureSwiftSourcePackage(
    {
      moduleRoot,
      product: productName,
      iosDeploymentTarget,
      spmPackages: linkedSpmPackages,
      expoPackages: expoPackages ?? [],
      sources,
    },
    emitContext
  );
}

/**
 * Pass 2 — invariant source modules. They compile against the generated
 * headers/module-interface tree and leave runtime linking entirely to RN.
 *
 * @param emitContext what every emitted package is generated against.
 * @param dumpManifest `manifestDumper`'s result.
 * @returns `emitted`, one `{ identity, linkedAs, direct, emission, settingsPackages }` per
 *   package it emitted, in emission order, `identity` being the pod it was emitted for,
 *   `direct` whether a checked-in manifest is built as it stands and `settingsPackages` the
 *   settings packages that manifest depends on; `refusals`, by
 *   module root and then reason, each a function from an uncovered pod's identity to
 *   its refusal; and `dependents`, the identity of each pure-Swift module left awaiting the Expo
 *   products it depends on, for `linkExpoDependents`.
 */
function linkSourceModules(modules, identities, records, emitContext, dumpManifest) {
  const emitted = [];
  const refusals = new Map();
  // What the branches below read comes from the first pod's module root, so a
  // refusal they record applies to every uncovered pod at that root, whichever
  // package lists it.
  const refuse = (root, reason, refusalFor) => recordRefusal(refusals, root, reason, refusalFor);
  const dependents = [];
  const linkedAs = (identity) =>
    records.get(identity.podName).linkedAs ??
    (dependents.some((d) => d.podName === identity.podName) ? 'awaiting' : null);
  const manifestProductsByRoot = new Map();
  for (const mod of modules) {
    const pods = (mod.pods ?? []).map((pod) => identities.get(pod));
    if (!pods.length || pods.every(linkedAs)) continue;

    const [first] = pods;
    const { moduleRoot, sources } = first;
    // Its Package.swift is no route: `emitCoreSourcePackage` builds expo-modules-core.
    const hasManifest =
      mod.packageName !== CORE_PACKAGE && fs.existsSync(path.join(moduleRoot, 'Package.swift'));

    const precompiledSiblings = pods.filter((p) => linkedAs(p) === 'precompiled');
    if (precompiledSiblings.length > 0 && (hasManifest || sources.pureSwift)) {
      // Both source branches build the whole module, so emitting it would link
      // the precompiled pods a second time, from source.
      const siblings = {
        precompiledSiblings: precompiledSiblings.map((p) => p.podName),
        precompiledProducts: precompiledSiblings.map((p) => p.productName),
        artifactDirs: artifactBaseDirs(mod.packageName, moduleRoot),
      };
      refuse(moduleRoot, 'partially-precompiled', (p) => ({
        reason: 'partially-precompiled',
        ...siblings,
        prebuildProduct: p.prebuildProduct,
      }));
      continue;
    }
    // A manifest is emitted once, by whichever listing reaches it first; every listing
    // then links the pods whose product it exports, so the order they come in decides
    // nothing.
    const realRoot = hasManifest ? fs.realpathSync(moduleRoot) : null;
    let manifestProducts = manifestProductsByRoot.get(realRoot);
    if (manifestProducts == null) {
      // Only this pod is built; siblings must stay pending to be diagnosed.
      const covered = hasManifest ? pods : [first];
      if (covered.some(linkedAs)) continue;
      // A module with no sources at all scans as pure Swift too, so it reaches
      // emitSourceModule for the podspec linkage check that outranks it.
      if (!hasManifest && !sources.pureSwift) continue;

      const emission = emitSourceModule(first, hasManifest, emitContext, dumpManifest);
      if (emission == null) continue;
      if (emission.umbrella) {
        Object.assign(records.get(first.podName), { identity: first, linkedAs: 'umbrella' });
        continue;
      }
      if (emission.awaitsExpoProducts) {
        dependents.push(first);
        continue;
      }
      const { refusal, ok, direct = false, settingsPackages = [] } = emission;
      if (refusal != null) {
        refuse(moduleRoot, refusal.reason, () => refusal);
        continue;
      }
      const kind = hasManifest ? 'manifest' : 'pure-swift';
      emitted.push({ identity: first, linkedAs: kind, direct, settingsPackages, emission: ok });
      if (!hasManifest) {
        Object.assign(records.get(first.podName), { identity: first, linkedAs: kind });
        continue;
      }
      manifestProducts = new Set(ok.productDeps.map((dep) => dep.name));
      manifestProductsByRoot.set(realRoot, manifestProducts);
    }
    for (const p of pods) {
      if (linkedAs(p)) continue;
      if (manifestProducts.has(p.productName)) {
        Object.assign(records.get(p.podName), { identity: p, linkedAs: 'manifest' });
      } else {
        refuse(moduleRoot, 'not-exported-by-manifest', (u) => ({
          reason: 'not-exported-by-manifest',
          productName: u.productName,
          exportedProducts: [...manifestProducts],
        }));
      }
    }
  }
  return { emitted, refusals, dependents };
}

function recordRefusal(refusals, root, reason, refusalFor) {
  refusals.set(root, (refusals.get(root) ?? new Map()).set(reason, refusalFor));
}

/**
 * After pass 3: each pure-Swift module `linkSourceModules` left awaiting the Expo products it
 * depends on, emitted once all of them are linked, declaring the package of each one built from
 * source, a generated companion's included. A precompiled product needs no declaration: the
 * interface tree carries it, and only its iOS floor raises the module's. A module is refused
 * when a product it depends on is not linked, is not a product of the package named for it, or
 * has an unmet autolinkWhen condition, however it is linked; every module in a cycle of these
 * dependencies is refused too.
 *
 * @param dependents the identity of each module left awaiting.
 * @param emitted what passes 2 and 3 emitted, which each module emitted here joins.
 * @param refusals `linkSourceModules`'s refusals, which each module refused here joins.
 * @param gate `{ autolinkConditions, autolinkGate, gatedCompanions, precompiledCompanions }`,
 *   which decide the products gated off and the companions linked precompiled.
 */
function linkExpoDependents(
  dependents,
  { modules, identities, records, emitted, refusals, emitContext, dumpManifest, gate }
) {
  const linkedAs = (identity) => records.get(identity.podName).linkedAs;
  const rootOf = (identity) => realPathOrSelf(identity.moduleRoot);
  const listings = new Map(
    modules.map((mod) => [mod.packageName, (mod.pods ?? []).map((pod) => identities.get(pod))])
  );
  const awaiting = new Set(dependents);

  /**
   * `floor`, the iOS floor of a precompiled product, else `declared`, `awaits` (a module awaiting)
   * or `unavailable`.
   */
  const resolve = ({ npmPackage, productName }) => {
    const dependency = { npmPackage, productName };
    const unlessGatedOff = (condition, linked) =>
      condition != null && !autolinkConditionMet(condition, gate.autolinkGate)
        ? {
            unavailable: {
              ...dependency,
              inApp: true,
              gatedOffBy: autolinkConditionLabel(condition) ?? 'unrecognized condition',
            },
          }
        : linked;
    const pods = listings.get(npmPackage) ?? [];
    if (pods.length === 0) return { unavailable: { ...dependency, inApp: false } };
    const precompiled = pods.filter((pod) => linkedAs(pod) === 'precompiled');
    const binary = precompiled.find((pod) => pod.productName === productName);
    if (binary != null) {
      return unlessGatedOff(binary.autolinkWhen, { floor: binary.iosDeploymentTarget });
    }
    // Every listing of a module root links the packages emitted for it, whichever listing emitted
    // them: its own, or the companions generated beside its precompiled pods.
    const root = rootOf(pods[0]);
    const entries = emitted.filter(({ identity }) => rootOf(identity) === root);
    const entry = entries.find(({ emission }) =>
      emission.productDeps.some((dep) => dep.name === productName)
    );
    if (entry != null) {
      const { identity, emission } = entry;
      const condition =
        entry.linkedAs === 'manifest'
          ? productAutolinkCondition(gate.autolinkConditions, identity.moduleRoot, productName)
          : identity.autolinkWhen;
      const { name, path: packagePath } = emission.packageDep;
      const { iosDeploymentTarget } = emission;
      return unlessGatedOff(condition, {
        declared: { name, path: packagePath, productName, iosDeploymentTarget },
      });
    }
    const awaited = [...awaiting].find((identity) => rootOf(identity) === root);
    if (awaited != null) return { awaits: awaited };
    const companion = gate.gatedCompanions
      .get(root)
      ?.find((candidate) => candidate.productName === productName);
    if (companion != null) {
      const linkedPrecompiled = gate.precompiledCompanions.some(
        ({ identity }) => rootOf(identity) === root && identity.podName === companion.podName
      );
      return unlessGatedOff(
        companion.autolinkWhen,
        linkedPrecompiled
          ? { floor: companion.iosDeploymentTarget }
          : { unavailable: { ...dependency, inApp: true } }
      );
    }
    if (entries.length === 0 && precompiled.length < pods.length) {
      return { unavailable: { ...dependency, inApp: true } };
    }
    const exportedProducts = [
      ...precompiled.map((pod) => pod.productName),
      ...entries.flatMap(({ emission }) => emission.productDeps.map((dep) => dep.name)),
    ];
    return { unavailable: { ...dependency, inApp: true, exportedProducts } };
  };
  const refuseAwaiting = (identity, refusal) => {
    awaiting.delete(identity);
    recordRefusal(refusals, identity.moduleRoot, refusal.reason, () => refusal);
  };
  const awaitedBy = (identity) =>
    identity.expoDependencies.map(resolve).flatMap(({ awaits }) => awaits ?? []);
  const reaches = (from, target, seen = new Set()) =>
    awaitedBy(from).some((next) => {
      if (next === target) return true;
      if (seen.has(next)) return false;
      seen.add(next);
      return reaches(next, target, seen);
    });

  while (awaiting.size > 0) {
    let progressed = false;
    for (const identity of awaiting) {
      const resolved = identity.expoDependencies.map(resolve);
      const unavailable = resolved.flatMap((r) => r.unavailable ?? []);
      if (unavailable.length === 0 && resolved.some((r) => r.awaits != null)) continue;
      progressed = true;
      if (unavailable.length > 0) {
        refuseAwaiting(identity, {
          reason: 'unavailable-expo-dependency',
          dependencies: unavailable,
        });
        continue;
      }
      awaiting.delete(identity);
      const expoPackages = resolved.flatMap((r) => r.declared ?? []);
      const iosDeploymentTarget = resolved.reduce(
        (floor, r) => raiseFloor(floor, r.floor),
        identity.iosDeploymentTarget
      );
      const { refusal, ok } = emitSourceModule(
        { ...identity, iosDeploymentTarget },
        false,
        emitContext,
        dumpManifest,
        expoPackages
      );
      if (refusal != null) {
        refuseAwaiting(identity, refusal);
        continue;
      }
      emitted.push({ identity, linkedAs: 'pure-swift', direct: false, emission: ok });
      Object.assign(records.get(identity.podName), { identity, linkedAs: 'pure-swift' });
    }
    if (progressed) continue;
    // Every module still awaiting awaits another one, so some of them await each other.
    const cycle = [...awaiting]
      .filter((identity) => reaches(identity, identity))
      .map((identity) => ({
        identity,
        dependencies: identity.expoDependencies.filter((dependency) => {
          const { awaits } = resolve(dependency);
          return awaits != null && (awaits === identity || reaches(awaits, identity));
        }),
      }));
    for (const { identity, dependencies } of cycle) {
      refuseAwaiting(identity, { reason: 'expo-dependency-cycle', dependencies });
    }
  }
}

/**
 * Pass 3: the gated sourceOnly companions of precompiled modules, where CocoaPods would link
 * them and no Podfile property decides that. Each gets a package generated from its
 * spm.config.json entry, where `companionPackage` supports that entry; any other stays left
 * out. So does one of a debug-only module, one whose headers a later round provides, and one
 * the plugin cannot generate, which never fails the sync: CocoaPods would link it, but the app
 * builds without it.
 *
 * @param precompiled the records of the pods linked precompiled.
 * @param emitContext what `linkSourceModules` emits against.
 * @param withMacros whether a module pass 2 emitted uses the ExpoModulesCore headers package,
 *   so that package must keep the macro plugin.
 * @returns `emitted`, one `{ identity, linkedAs: 'companion', direct: true, emission }` per
 *   package, and `skipped`, why the plugin could not generate a package, by companion pod name.
 */
function linkGeneratedCompanions(
  precompiled,
  emitContext,
  { gatedCompanions, autolinkGate, withMacros }
) {
  const emitted = [];
  const skipped = new Map();
  const roots = new Set();
  for (const { identity } of precompiled) {
    const { packageName, moduleRoot } = identity;
    const root = realPathOrSelf(path.resolve(moduleRoot));
    if (roots.has(root)) continue;
    roots.add(root);
    const companions = gatedCompanions.get(root) ?? [];
    for (const { podName, productName, sourceOnly, autolinkWhen } of companions) {
      if (
        !sourceOnly ||
        !autolinkConditionMet(autolinkWhen, autolinkGate) ||
        autolinkConditionKey(autolinkWhen) === 'podfileProperty'
      ) {
        continue;
      }
      if (identity.debugOnly) {
        skipped.set(
          podName,
          `${productName} belongs to the debug-only module ${packageName}, which links only as a prebuilt pair. A package built from source would put it in Release builds too.`
        );
        continue;
      }
      let emission;
      try {
        const companion = companionPackage(spmConfigProduct(moduleRoot, productName));
        // Before the headers lookup, which can extract headers into the cache for a package
        // that is then never generated.
        rnLibraryLinks(companion.name, companion.placeholders, emitContext.reactNativeLibsDir);
        const resolvedStandIns = emitContext.resolveStandIns(companion.standIns);
        if (resolvedStandIns == null) continue;
        emission = emitCompanionPackage({
          moduleRoot,
          packageName,
          companion,
          outDir: emitContext.outDir,
          ...resolvedStandIns,
          jsiHeadersPkgPath: emitContext.jsiHeadersPkgPath,
          macrosPackageRoot: withMacros ? emitContext.macrosPackageRoot : null,
          react: emitContext.react,
          codegenPkgPath: emitContext.codegenPkgPath,
          reactNativeLibsDir: emitContext.reactNativeLibsDir,
          minimumIosDeploymentTarget: emitContext.minimumIosDeploymentTarget,
        });
      } catch (error) {
        if (!isPluginError(error)) throw error;
        skipped.set(podName, [error.what, error.why].filter(Boolean).join(' '));
        continue;
      }
      emitted.push({
        identity: { podName, packageName, moduleRoot, productName },
        linkedAs: 'companion',
        direct: true,
        emission: emission.ok,
      });
    }
  }
  return { emitted, skipped };
}

/**
 * The entry of `productName` in the spm.config.json at `moduleRoot`, or null when there is
 * none to read.
 */
function spmConfigProduct(moduleRoot, productName) {
  const products = readSpmConfig(moduleRoot)?.products;
  if (!Array.isArray(products)) return null;
  return products.find((product) => product?.name === productName) ?? null;
}

/** The spm.config.json at `moduleRoot`, or null when there is none to read. */
function readSpmConfig(moduleRoot) {
  try {
    return JSON.parse(fs.readFileSync(path.join(moduleRoot, 'spm.config.json'), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Emits the package that builds expo-modules-core from source and marks its pods linked. Returns
 * its record, in the shape `linkSourceModules` returns in `emitted`.
 */
function linkCoreSource(core, identities, records, emitContext, dumpManifest) {
  const { moduleRoot, packageName } = core;
  const emission = emitCoreSourcePackage({
    moduleRoot,
    manifest: dumpManifest(moduleRoot, packageName).manifest,
    spmConfig: readSpmConfig(moduleRoot),
    variables: emitContext.coreFlagVariables(),
    emitContext,
  });
  const products = new Set(emission.productDeps.map((dep) => dep.name));
  for (const identity of identities.values()) {
    if (identity.packageName === packageName && products.has(identity.productName)) {
      Object.assign(records.get(identity.podName), { identity, linkedAs: 'core-source' });
    }
  }
  return { identity: core, linkedAs: 'core-source', direct: false, emission };
}

/** `dumpModuleManifest`, run at most once per real module root. */
function manifestDumper() {
  // By real path: listings can reach one manifest through different symlinks.
  const dumpsByRealRoot = new Map();
  return (moduleRoot, packageName) => {
    const realRoot = fs.realpathSync(moduleRoot);
    if (!dumpsByRealRoot.has(realRoot)) {
      dumpsByRealRoot.set(realRoot, dumpModuleManifest(moduleRoot, packageName));
    }
    return dumpsByRealRoot.get(realRoot);
  };
}

/**
 * Every pass, over fresh pod records, with the pods in `fallbackPods` linked precompiled
 * though a buildFromSource pattern matches them.
 *
 * @param sourceContext `{ react, outDir, codegenPkgPath, jsiHeadersPkgPath, reactNativeLibsDir,
 *   settingsInputs, coreFlagVariables }`: what every emitted package is generated against, besides
 *   what pass 1 decides.
 * @param gatedCompanions `indexGatedCompanions`'s result, which pass 1 links companions from
 *   and pass 3 generates packages from.
 */
function linkPasses(
  fallbackPods,
  {
    modules,
    identities,
    cacheDir,
    matchBuildFromSource,
    dumpManifest,
    sourceContext,
    gatedCompanions,
    autolinkConditions,
    autolinkGate,
    reactFromSource,
  }
) {
  const records = podRecords(identities);
  const precompiled = linkPrecompiledPods(
    identities,
    records,
    cacheDir,
    matchBuildFromSource,
    fallbackPods
  );
  assertDebugOnlyPodsPaired(identities, records, matchBuildFromSource);
  assertDebugOnlyReleaseStubs(identities, records);
  const precompiledCompanions = linkPrecompiledCompanions(precompiled, cacheDir, {
    gatedCompanions,
    autolinkGate,
    matchBuildFromSource,
  });
  const linkedFrameworks = [...precompiled, ...precompiledCompanions];
  // The SwiftPM packages those modules link ship as their own XCFrameworks, and
  // RN takes them in the same flat array. They join before the interface tree is
  // built, so source modules compile against their headers too.
  const dependencyFrameworks = resolveSpmDependencyFrameworks(
    linkedFrameworks.map(({ identity: { podName, packageName, moduleRoot, spmPackages } }) => {
      const linked = selectSpmPackages(spmPackages, autolinkGate.podfileProperties);
      return {
        podName,
        packageName,
        moduleRoot,
        spmDependencies: linked.map(({ pkg }) => pkg.productName),
        spmDependenciesWithVariants: linked
          .filter(({ pkg }) => pkg.variants?.length > 0)
          .map(({ pkg }) => pkg.productName),
        spmDependencyVariants: Object.fromEntries(
          linked
            .filter(({ variant }) => variant != null)
            .map(({ pkg, variant }) => [
              pkg.productName,
              { name: variant.name, podfileProperty: variant.when.podfileProperty },
            ])
        ),
      };
    })
  );
  const flavoredFrameworks = [
    ...linkedFrameworks.map((r) => r.framework),
    ...dependencyFrameworks,
  ].sort((a, b) => byteOrder(a.id, b.id));
  assertDistinctFlavoredFrameworks(flavoredFrameworks);
  const coreRecord = precompiled.find((r) => r.identity.podName === CORE_POD) ?? null;
  const coreSource = coreRecord && frameworkSource(coreRecord.framework);
  const satisfiedDependencies = new Set(dependencyFrameworks.map((f) => f.frameworkName));
  const frameworkSearchPath =
    precompiled.length > 0
      ? prepareCompileInterfaces(
          flavoredFrameworks,
          path.join(sourceContext.outDir, 'compile-interfaces')
        )
      : null;

  const core = reactFromSource
    ? ([...identities.values()].find((identity) => identity.podName === CORE_POD) ?? null)
    : (coreRecord?.identity ?? null);
  const coreAvailable = core != null && (reactFromSource || frameworkSearchPath != null);
  const standInFallbacks = new Map();
  let sourceModules = { emitted: [], refusals: new Map(), skippedCompanions: new Map() };
  if (coreAvailable) {
    let resolvedMacroFlags = null;
    const resolvedHeadersXCFrameworks = new Map();
    const emitContext = {
      ...sourceContext,
      podfileProperties: autolinkGate.podfileProperties,
      frameworkSearchPath,
      minimumIosDeploymentTarget: core.iosDeploymentTarget,
      satisfiedDependencies,
      // Every emitted target may use the macros (CocoaPods' "is core or depends on core" gate).
      // Lazy: an install that emits no source package needs no macro plugin.
      get macroFlags() {
        // The package that builds ExpoModulesCore from source brings the plugin along.
        if (reactFromSource) return [];
        return (resolvedMacroFlags ??= macroPluginFlags(core.moduleRoot));
      },
      get macrosPackageRoot() {
        return macrosPackageRoot(core.moduleRoot);
      },
      // Lazy: only a direct module needs headers, and only then must they exist. Null for
      // headers whose product a pattern matches: the next round links it precompiled.
      headersXCFramework(standIn) {
        if (!resolvedHeadersXCFrameworks.has(standIn)) {
          const { packageName, productName } = HEADERS_STAND_INS[standIn];
          const match = matchBuildFromSource({ podName: productName, packageName });
          if (match?.exact === false && !fallbackPods.has(productName)) {
            standInFallbacks.set(productName, match);
            resolvedHeadersXCFrameworks.set(standIn, null);
          } else {
            resolvedHeadersXCFrameworks.set(
              standIn,
              resolveHeadersStandIn(HEADERS_STAND_INS[standIn], precompiled, cacheDir)
            );
          }
        }
        return resolvedHeadersXCFrameworks.get(standIn);
      },
      /** What `emitDirectPackage` needs for `standIns`, or null to await headers. */
      resolveStandIns(standIns) {
        const byStandIn = (resolve) =>
          Object.fromEntries(standIns.map((standIn) => [standIn, resolve(standIn)]));
        if (reactFromSource) {
          const { corePackage, outDir } = this;
          const context = { identities, corePackage, outDir, dumpManifest };
          return {
            headersXCFrameworks: {},
            standInSources: byStandIn((standIn) => resolveStandInSource(standIn, context)),
          };
        }
        const headersXCFrameworks = byStandIn((standIn) => this.headersXCFramework(standIn));
        return Object.values(headersXCFrameworks).includes(null) ? null : { headersXCFrameworks };
      },
    };
    const coreSourceRecords = reactFromSource
      ? [linkCoreSource(core, identities, records, emitContext, dumpManifest)]
      : [];
    if (reactFromSource) {
      emitContext.corePackage = {
        ...coreSourceRecords[0].emission.packageDep,
        product: core.productName,
        iosDeploymentTarget: coreSourceRecords[0].emission.iosDeploymentTarget,
      };
    }
    const { emitted, refusals, dependents } = linkSourceModules(
      modules,
      identities,
      records,
      emitContext,
      dumpManifest
    );
    // Pass 3 writes the ExpoModulesCoreHeaders package again after pass 2, so it must keep the
    // macros where pass 2 gave them. The last round writes the package that stays.
    const companions = linkGeneratedCompanions(
      [...precompiled, ...coreSourceRecords],
      emitContext,
      {
        gatedCompanions,
        autolinkGate,
        withMacros: emitted.some((r) => r.direct),
      }
    );
    emitted.unshift(...coreSourceRecords);
    emitted.push(...companions.emitted);
    linkExpoDependents(dependents, {
      modules,
      identities,
      records,
      emitted,
      refusals,
      emitContext,
      dumpManifest,
      gate: { autolinkConditions, autolinkGate, gatedCompanions, precompiledCompanions },
    });
    sourceModules = { emitted, refusals, skippedCompanions: companions.skipped };
  }
  return {
    records,
    precompiled,
    precompiledCompanions,
    flavoredFrameworks,
    coreRecord,
    coreSource,
    satisfiedDependencies,
    coreAvailable,
    sourceModules,
    standInFallbacks,
  };
}

/**
 * Removes the packages an earlier round of `linkPasses` emitted that the last round did not,
 * so no package the sync dropped is left beside the ones it links.
 *
 * @param emittedByRound `sourceModules.emitted` of each round, the last round last.
 */
function removeDiscardedEmissions(emittedByRound) {
  const packagePath = ({ emission }) => emission.packageDep.path;
  const kept = new Set(emittedByRound.at(-1).map(packagePath));
  for (const discarded of new Set(emittedByRound.slice(0, -1).flat().map(packagePath))) {
    if (!kept.has(discarded)) fs.rmSync(discarded, { recursive: true, force: true });
  }
}

/**
 * Removes the package an earlier sync generated for each pure-Swift module, where this sync
 * refused the module or linked it another way, and each package an earlier sync named after a
 * pod whose product is named otherwise.
 *
 * @param emitted `sourceModules.emitted` of the last round of `linkPasses`, whose packages stay.
 */
function removeStalePureSwiftPackages(records, emitted, outDir) {
  // Compared by the directory on disk, not by name: a case-insensitive file system folds `kit`
  // to `Kit`, and also `ſcripts` to `Scripts`, which no lowercasing matches.
  const kept = new Set(emitted.map(({ emission }) => diskIdentity(emission.packageDep.path)));
  for (const { identity, linkedAs } of records.values()) {
    const packageNames = new Set();
    // Earlier syncs named a pure-Swift package after the pod.
    if (identity.podName !== identity.productName) packageNames.add(identity.podName);
    if (identity.sources.pureSwift && linkedAs !== 'pure-swift') {
      packageNames.add(identity.productName);
    }
    for (const packageName of packageNames) {
      const packageDir = path.join(outDir, 'expo-source', packageName);
      const packageIdentity = diskIdentity(packageDir);
      if (packageIdentity && !kept.has(packageIdentity)) {
        fs.rmSync(packageDir, { recursive: true, force: true });
      }
    }
  }
}

/** The device and inode of `dir`, which every name that reaches it shares, or `null` if it is absent. */
function diskIdentity(dir) {
  const stat = fs.statSync(dir, { bigint: true, throwIfNoEntry: false });
  return stat ? `${stat.dev}:${stat.ino}` : null;
}

/**
 * The product name of each pod that SwiftPM builds under its product name, by pod name: a
 * precompiled framework or a pure-Swift package is named after the product, not the pod.
 * Autolinking turns each product name into the Swift module name SwiftPM gives it.
 */
function swiftModuleNamesByPod(records) {
  return new Map(
    [...records.values()]
      .filter(
        ({ identity, linkedAs }) =>
          (linkedAs === 'precompiled' || linkedAs === 'pure-swift') &&
          identity.podName !== identity.productName
      )
      .map(({ identity }) => [identity.podName, identity.productName])
  );
}

/**
 * The emitted products React Native links, and a label for each one an unmet
 * `autolinkWhen` condition withholds. Only a checked-in manifest's products are
 * checked: its emitted package keeps every target, and a withheld product is simply
 * never depended on, so SwiftPM never builds it.
 */
function gateProducts(emitted, autolinkConditions, autolinkGate) {
  const productDependencies = [];
  const gatedOffProducts = [];
  for (const { identity, linkedAs, emission } of emitted) {
    for (const dep of emission.productDeps) {
      const condition =
        linkedAs === 'manifest'
          ? productAutolinkCondition(autolinkConditions, identity.moduleRoot, dep.name)
          : null;
      if (condition != null && !autolinkConditionMet(condition, autolinkGate)) {
        gatedOffProducts.push(
          `${dep.name} (${autolinkConditionLabel(condition) ?? 'unrecognized condition'})`
        );
      } else {
        productDependencies.push(dep);
      }
    }
  }
  return { productDependencies, gatedOffProducts };
}

/**
 * Everything that follows from the pod records once the passes ran: the source
 * packages and products React Native links, the pods nothing covers, the
 * diagnostics, and what each pass linked. Each check runs once per pod, in pass
 * order: the precompiled pods, then the modules passes 2 and 3 emitted. `precompiled`
 * is what `linkPrecompiledPods` returned, and `precompiledCompanions` what
 * `linkPrecompiledCompanions` returned; `emitted` is what `linkSourceModules`, then
 * `linkGeneratedCompanions` and then `linkExpoDependents` emitted, `refusals` what
 * `linkSourceModules` and `linkExpoDependents` refused, and
 * `skippedCompanions` what `linkGeneratedCompanions` skipped; `gatedCompanions` is what
 * `indexGatedCompanions` returned.
 *
 * @param satisfiedDependencies the SwiftPM packages already declared as frameworks.
 */
function summarizeRecords(
  records,
  {
    precompiled,
    precompiledCompanions,
    emitted,
    refusals,
    skippedCompanions,
    react,
    satisfiedDependencies,
    autolinkConditions,
    gatedCompanions,
    autolinkGate,
  }
) {
  const pureSwift = emitted.filter((r) => r.linkedAs === 'pure-swift');
  const umbrellas = [...records.values()].filter((r) => r.linkedAs === 'umbrella');
  const refusalsFor = (identity) =>
    [...(refusals.get(identity.moduleRoot)?.values() ?? [])].map((refusalFor) =>
      refusalFor(identity)
    );
  const pending = [...records.values()]
    .filter((r) => r.linkedAs == null)
    .map(({ identity, buildFromSource }) => ({
      ...uncoveredPod(identity, ...refusalsFor(identity)),
      buildFromSourceEntry: buildFromSource?.entry,
      buildFromSourceSetting: buildFromSource?.fromSetting,
      buildFromSourceAddedBecause: buildFromSource?.addedBecause,
      precompiledIncomplete: buildFromSource?.precompiledIncomplete,
    }));

  // What the resolved dependencies already carry is not uncovered, their subspecs
  // included. A pure-Swift module is emitted only once every Expo product it depends on is linked.
  const providerPodNames = ({ npmPackage, productName }) =>
    [...records.values()]
      .map((r) => r.identity)
      .filter((p) => p.packageName === npmPackage && p.productName === productName)
      .map((p) => p.podName);
  const expoProductNames = ({ identity, linkedAs }) =>
    linkedAs === 'pure-swift'
      ? identity.expoDependencies.flatMap((dep) => [dep.productName, ...providerPodNames(dep)])
      : [];
  const unmappedDeps = [
    ...precompiled,
    ...emitted.filter((r) => r.linkedAs !== 'companion'),
    ...umbrellas,
  ]
    .map((record) => ({
      packageName: record.identity.packageName,
      podName: record.identity.podName,
      pods: unmappedPodDependencies(
        record.identity.podspec.dependencies,
        new Set([
          ...satisfiedDependencies,
          ...(record.emission?.spmProductNames ?? []),
          ...expoProductNames(record),
        ]),
        record.emission?.spmPackageNames
      ),
    }))
    .filter((entry) => entry.pods.length > 0);
  const generatedCompanions = emitted.filter((r) => r.linkedAs === 'companion');
  const coreSource = emitted.filter((r) => r.linkedAs === 'core-source');
  const unchecked = uncheckedAutolinkConditions([...precompiled, ...coreSource, ...pureSwift], {
    gatedCompanions,
    linkedCompanions: new Set(
      [...precompiledCompanions, ...generatedCompanions].map((r) => r.identity.podName)
    ),
    skippedCompanions,
    manifestRoots: new Set(
      emitted
        .filter((r) => r.linkedAs === 'manifest')
        .map((r) => path.resolve(r.identity.moduleRoot))
    ),
    autolinkGate,
  });
  const unexportedCompanions = companionsNotExportedByManifests(emitted, {
    gatedCompanions,
    autolinkGate,
  });
  const xcconfigLinkage = pureSwift
    .filter(({ identity }) => identity.podspec.linkerFlags != null)
    .map(({ identity }) => ({
      packageName: identity.packageName,
      podName: identity.podName,
      ...identity.podspec.linkerFlags,
    }));

  const reactWired = [
    ...precompiled.filter(({ identity }) => moduleNeedsReact(identity.podName, identity.sources)),
    ...(react != null ? emitted.filter((r) => r.linkedAs !== 'companion') : []),
  ];
  const podNames = (list) => list.map((r) => r.identity.podName);
  const packageNames = (list) => list.map((r) => r.identity.packageName);
  const fromManifests = emitted.filter((r) => r.linkedAs === 'manifest');

  return {
    packageDependencies: emitted.map((r) => r.emission.packageDep),
    localPackages: emitted.flatMap((r) => r.emission.localPackages),
    ...gateProducts(emitted, autolinkConditions, autolinkGate),
    pending,
    uncheckedConditions: unchecked.refusals,
    leftOutCompanions: unchecked.leftOutCompanions,
    unexportedCompanions,
    unmappedDeps,
    partlyProvidedPackages: emitted.flatMap(({ identity: { packageName, moduleRoot }, emission }) =>
      emission.partlyProvidedPackages.map((pkg) => ({ packageName, moduleRoot, ...pkg }))
    ),
    xcconfigLinkage,
    precompiledPods: podNames([...precompiled, ...precompiledCompanions]),
    coreSourcePackages: packageNames(coreSource),
    manifestPackages: packageNames(fromManifests),
    directPackages: packageNames(fromManifests.filter((r) => r.direct)),
    generatedCompanions: generatedCompanions.map((r) => r.identity.productName),
    pureSwiftPods: podNames(pureSwift),
    umbrellaPods: podNames(umbrellas),
    reactWiredPods: podNames(reactWired),
  };
}

const WIDGETS_PACKAGE = 'expo-widgets';
/** The local Swift package the expo-widgets config plugin links the widget extension against. */
const WIDGETS_PACKAGE_REFERENCE = 'build/generated/autolinking/expo/direct/expo-widgets';

/**
 * The `buildFromSource` entries the app needs but did not write, each with why it was added:
 * expo-widgets when an Xcode project under `xcodeRoot` references its source package. The
 * expo-widgets config plugin adds that reference before the route is known, and only the
 * source route generates that package.
 */
function addedBuildFromSource(buildFromSource, xcodeRoot) {
  if (buildFromSource.includes(WIDGETS_PACKAGE)) return new Map();
  const projects = xcodeProjectsContaining(xcodeRoot, WIDGETS_PACKAGE_REFERENCE);
  if (projects.length === 0) return new Map();
  return new Map([
    [
      WIDGETS_PACKAGE,
      `${projects.join(', ')} links its widget extension against the Swift package at ${WIDGETS_PACKAGE_REFERENCE}, which only a build from source generates`,
    ],
  ]);
}

/**
 * Fails the sync for an app whose widget extension links Expo packages, where React Native is
 * built from source: the packages need React Native's symbols, which then only the app target has.
 */
function assertNoWidgetExtension(xcodeRoot) {
  const projects = xcodeProjectsContaining(xcodeRoot, WIDGETS_PACKAGE_REFERENCE);
  if (projects.length === 0) return;
  throw pluginError({
    what: `${projects.join(', ')} links its widget extension against ${WIDGETS_PACKAGE}, which cannot be built while React Native is built from source.`,
    why: 'ExpoWidgets depends on ExpoModulesCore, which needs React Native. React Native links its source build into the app target only, so the extension would fail to link.',
    how: `Use the prebuilt React Native with \`${spmUpdateCommand()} --core prebuilt\`, or remove ${WIDGETS_PACKAGE} from the app.`,
  });
}

/**
 * The base configuration of the widget extension, relative to the Xcode project dir. The
 * expo-widgets config plugin references it. Not under `build/`: Xcode reads it before any build
 * phase can regenerate it, as it does React Native's own xcconfig.
 */
const WIDGETS_XCCONFIG = 'ExpoSPM/ExpoWidgetsExtension.xcconfig';
const REACT_NATIVE_XCCONFIG = 'ReactNativeSPM/ReactNativeSPM.xcconfig';
/** React Native's own flavored frameworks, which ExpoModulesCore links against. */
const REACT_NATIVE_FRAMEWORK_IDS = ['react', 'react-native-dependencies', 'hermes'];

/** React Native's name for the build settings of a flavored framework. */
const frameworkSettingPrefix = (id) => `RN_SPM_${id.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()}`;

/**
 * The flavored frameworks ExpoWidgets and the pods it depends on link, in `flavoredFrameworks`
 * order: their own precompiled frameworks and those of their Swift packages.
 */
function widgetFrameworks(widgetsPodName, records, flavoredFrameworks) {
  const closure = new Map();
  const visit = (podName) => {
    const record = records.get(podName);
    if (record == null || closure.has(podName)) return;
    closure.set(podName, record);
    for (const dependency of record.identity.podspec.dependencies) {
      visit(dependency.split('/')[0]);
    }
  };
  visit(widgetsPodName);
  const linked = [...closure.values()];
  const precompiled = new Set(linked.map((r) => r.framework).filter(Boolean));
  const swiftPackages = new Set(
    linked.flatMap((r) => r.identity.spmPackages.map((pkg) => pkg.productName))
  );
  return flavoredFrameworks.filter(
    (framework) => precompiled.has(framework) || swiftPackages.has(framework.frameworkName)
  );
}

/**
 * Writes the widget extension's xcconfig when expo-widgets is autolinked. React Native's
 * xcconfig links every flavored framework of the app, so the extension would load all of them.
 */
function writeWidgetsXcconfig(records, flavoredFrameworks, xcodeRoot) {
  const widgets = [...records.values()].find((r) => r.identity.packageName === WIDGETS_PACKAGE);
  if (widgets == null) return;
  const frameworkIds = [
    ...REACT_NATIVE_FRAMEWORK_IDS,
    ...widgetFrameworks(widgets.identity.podName, records, flavoredFrameworks).map((f) => f.id),
  ];
  const binaries = frameworkIds.map((id) => `"$(${frameworkSettingPrefix(id)}_BINARY)"`);
  const include = path.posix.relative(path.posix.dirname(WIDGETS_XCCONFIG), REACT_NATIVE_XCCONFIG);
  writeIfChanged(
    path.join(xcodeRoot, WIDGETS_XCCONFIG),
    [
      '// Generated by the Expo SwiftPM plugin on every sync. Do not edit: changes are overwritten.',
      `#include "${include}"`,
      '',
      "// No $(inherited): React Native's scripts/spm/generate-spm-xcodeproj.js",
      '// (frameworkListSettings) sets OTHER_LDFLAGS to $(inherited), -ObjC and the',
      '// binary of every flavored framework of the app, and nothing else. This keeps',
      "// -ObjC and only the widget's binaries. A project-level OTHER_LDFLAGS is lost",
      '// too; the Expo templates set none.',
      `OTHER_LDFLAGS = ${['-ObjC', ...binaries].join(' ')}`,
      '',
    ].join('\n')
  );
}

/**
 * The staleness inputs (`watchPaths` plugin contract) whose edits must trip RN's
 * in-build re-sync: each module's checked-in Package.swift and
 * expo-module.config.json, which drive the generated packages and module
 * resolution; the registry's app-target inputs — app groups come from the
 * entitlements file, inline-module registration from Podfile.properties.json;
 * and `extraPaths`, such as the package.json files settings packages read versions from.
 * Podfile.properties.json in `xcodeProjectDir` is watched even when absent, since RN
 * re-syncs when an absent watched path appears and the property gates must then run.
 * Known gap: repointing CODE_SIGN_ENTITLEMENTS at a different file is not noticed,
 * because that would mean watching project.pbxproj — which RN rewrites during the
 * sync itself.
 */
function watchPaths(
  identities,
  { entitlementPath, podfilePropertiesPath },
  { xcodeProjectDir, extraPaths = [] } = {}
) {
  const moduleRoots = new Set([...identities.values()].map((identity) => identity.moduleRoot));
  return [
    ...collectWatchPaths([...moduleRoots]),
    ...(entitlementPath != null ? [entitlementPath] : []),
    podfilePropertiesPath ?? path.join(xcodeProjectDir, 'Podfile.properties.json'),
    ...extraPaths,
  ];
}

const macroPluginFault = (
  what,
  missing,
  how = 'Reinstall your JavaScript dependencies and build again.'
) => ({
  what,
  why: `Expo modules are compiled from source here, and their Swift macros cannot expand without ${missing} — the build would fail with "external macro implementation could not be found".`,
  how,
});

// Mirrors project_integrator.rb#resolve_macros_plugin_dir.
function macrosPackageRoot(coreModuleRoot) {
  try {
    return path.dirname(
      require.resolve('expo-modules-macros/package.json', { paths: [coreModuleRoot] })
    );
  } catch (error) {
    throw pluginError(
      macroPluginFault(
        `Could not resolve "expo-modules-macros" from ${coreModuleRoot}.`,
        'this plugin',
        '"expo-modules-core" must be a version that depends on "expo-modules-macros", the new name of "@expo/expo-modules-macros-plugin". Run `npx expo install --fix` to align the Expo package versions, then build again.'
      ),
      { cause: error }
    );
  }
}

// Generated manifests load the prebuilt plugin executable with a compiler flag.
function macroPluginTool(coreModuleRoot) {
  const tool = path.join(macrosPackageRoot(coreModuleRoot), 'apple', 'ExpoModulesMacros');
  if (!fs.existsSync(tool)) {
    throw pluginError(
      macroPluginFault(`The Expo Swift macro plugin is missing its executable at ${tool}.`, 'it')
    );
  }
  return tool;
}

function macroPluginFlags(coreModuleRoot) {
  const tool = macroPluginTool(coreModuleRoot);
  return ['-Xfrontend', '-load-plugin-executable', '-Xfrontend', `${tool}#ExpoModulesMacros`];
}

/** The app's react-native: the root React Native passes, or else the one the app resolves. */
function appReactNativeRoot(context, appRoot) {
  if (typeof context.reactNativeRoot === 'string') return context.reactNativeRoot;
  try {
    return path.dirname(require.resolve('react-native/package.json', { paths: [appRoot] }));
  } catch {
    return null;
  }
}

/** The app's Podfile text, or null when it is missing or unreadable: only a warning reads it. */
function readAppPodfile(iosDir) {
  try {
    return fs.readFileSync(path.join(iosDir, 'Podfile'), 'utf8');
  } catch {
    return null;
  }
}

/**
 * The Swift packages the app declares in Podfile.properties.json, each with the identity Swift
 * Package Manager resolves its URL to. They are checked as strictly as expo-build-properties checks
 * `ios.swiftPackages`, because the file can also be edited by hand.
 */
function readAppSwiftPackages(podfileProperties, propertiesPath) {
  const value = podfileProperties[APP_SWIFT_PACKAGES_PROPERTY];
  if (value === undefined) return [];
  let entries;
  try {
    entries = autolinking.readJsonArrayProperty(podfileProperties, APP_SWIFT_PACKAGES_PROPERTY, {
      strict: true,
      propertiesPath,
      configKey: 'ios.swiftPackages',
    });
  } catch (error) {
    if (!(error instanceof autolinking.PodfilePropertiesError)) throw error;
    throw invalidAppSwiftPackagesError(propertiesPath, error.reason, { cause: error });
  }
  // The shared reader reads a falsy value as unset; a set key must still hold a list.
  if (entries == null) {
    throw invalidAppSwiftPackagesError(
      propertiesPath,
      `it holds ${JSON.stringify(value)}, not a JSON list`
    );
  }
  entries.forEach((entry, index) => {
    const problem = swiftPackageProblem(entry);
    if (problem != null) {
      throw invalidAppSwiftPackagesError(propertiesPath, `entry ${index + 1} ${problem}`);
    }
  });
  return entries.map(({ url, version, products }) => ({
    url,
    version,
    products,
    identity: swiftPMIdentity(url),
  }));
}

/**
 * The packages React Native declares from folders in `outputDir`, by the name of each folder or
 * symbolic link: under `packages`, the package it generated for each of the app's own modules and
 * for npm libraries without a Package.swift, and under `libs`, a symbolic link to the package of
 * each library that ships one. React Native's `main` in scripts/spm/generate-spm-autolinking.js
 * writes and prunes both folders before it calls `invokePlugins`.
 */
function reactNativeOutputPackages(outputDir) {
  return ['packages', 'libs'].flatMap((folder) => {
    const dir = path.join(outputDir, folder);
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .map((name) => ({ name, path: path.join(dir, name) }))
      .filter((entry) => {
        const stats = fs.lstatSync(entry.path);
        return stats.isDirectory() || stats.isSymbolicLink();
      });
  });
}

/**
 * The package and product dependencies that link the app's Swift packages. React Native keeps the
 * first package of each name and drops the rest without a word, and Swift Package Manager resolves
 * one identity to one package, so a package whose identity is already taken fails the sync here.
 * Each package in the graph takes its name and the SwiftPM identity of its URL or path.
 *
 * @param reactNativePackages `{ name, path }` for each package React Native's sync declares
 *   besides those `react` describes, with `xcframeworks` set on its xcframework package.
 * @param expoPackages `{ name, path }` for each package this sync emits or reaches by path, `name`
 *   null when the package is declared without one.
 * @param patchedPackages the `copies` of `linkPatchedPackages`, which must not take an identity
 *   React Native or Expo already has.
 */
function appSwiftPackageDependencies(
  appPackages,
  { react, reactNativePackages, expoPackages, patchedPackages }
) {
  const owners = new Map();
  const key = (name) => name.toLowerCase().normalize('NFC');
  const claim = (name, owner) => {
    if (!owners.has(key(name))) owners.set(key(name), owner);
  };
  const claimPackage = ({ name, url, path: location, xcframeworks }, kind) => {
    const owner = { kind, name, location: url ?? location, xcframeworks };
    if (owner.location != null) {
      claim(swiftPMIdentity(owner.location), { ...owner, by: 'identity' });
    }
    if (name != null) claim(name, { ...owner, by: 'name' });
  };
  if (react != null) {
    const { name, url, path: location } = react.packageRef;
    const xcframeworks = location != null;
    claimPackage({ name, url, xcframeworks }, 'react-native-package');
    if (xcframeworks) claimPackage({ name, path: location, xcframeworks }, 'react-native-declared');
    for (const product of react.products) {
      claimPackage({ name: product.package }, 'react-native-declared');
    }
  }
  for (const pkg of reactNativePackages) claimPackage(pkg, 'react-native-declared');
  for (const pkg of expoPackages) claimPackage(pkg, 'expo');
  for (const { name, url, packageName } of patchedPackages) {
    const owner = owners.get(key(name));
    if (owner != null) {
      throw patchedSwiftPackageCollisionError({ identity: key(name), url, packageName }, owner);
    }
    owners.set(key(name), { kind: 'patched', by: 'identity', name, location: url, packageName });
  }
  for (const pkg of appPackages) {
    const owner = owners.get(key(pkg.identity));
    if (owner != null) throw appSwiftPackageCollisionError(pkg, owner);
    owners.set(key(pkg.identity), { kind: 'app', by: 'identity', location: pkg.url });
  }
  return {
    packageDependencies: appPackages.map(({ identity, url, version }) => ({
      name: identity,
      url,
      version,
    })),
    productDependencies: appPackages.flatMap(({ identity, products }) =>
      products.map((product) => ({ name: product, package: identity }))
    ),
  };
}

/**
 * The error a sync fails with when it cannot read the version of npm package `packageName`,
 * because of `problem`. Installing the package again can leave a `corrupt` package.json in place.
 */
function versionFault(packageName, problem, { corrupt = false, ...options } = {}) {
  const install = `\`npx expo install ${packageName}\``;
  const fix = corrupt
    ? `Reinstall ${packageName} with ${install}. If the file is still not valid JSON, delete node_modules and install your dependencies again.`
    : `Install ${packageName} with ${install}.`;
  return pluginError(
    {
      what: `Could not read the version of ${packageName}: ${problem}.`,
      why: 'The plugin writes that version into a settings package that a checked-in Package.swift depends on.',
      how: `${fix} ${rerunSpmUpdate()}`,
    },
    options
  );
}

/**
 * The version of npm package `packageName` in the package.json at `manifestPath`, as
 * `{ version, manifestPath }`.
 */
function readPackageVersion(packageName, manifestPath) {
  let manifest;
  try {
    // Node and npm accept a leading byte order mark; JSON.parse does not.
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    const corrupt = error instanceof SyntaxError;
    throw versionFault(
      packageName,
      `${manifestPath} ${corrupt ? 'is not valid JSON' : 'could not be read'}`,
      { corrupt, cause: error }
    );
  }
  const version = manifest?.version;
  if (typeof version !== 'string' || version === '') {
    throw versionFault(packageName, `${manifestPath} has no "version"`);
  }
  return { version, manifestPath };
}

/**
 * The version of npm package `packageName`, from the package.json the app resolves, as
 * `{ version, manifestPath }`.
 */
function readAppPackageVersion(appRoot, packageName) {
  // Looked up, not resolved: Node's resolver parses each package.json on its way, and fails on a
  // corrupt one with an error of its own.
  const manifestPath = createRequire(path.join(appRoot, 'package.json'))
    .resolve.paths(packageName)
    ?.map((dir) => path.join(dir, packageName, 'package.json'))
    .find((candidate) => fs.existsSync(candidate));
  if (manifestPath == null) {
    throw versionFault(
      packageName,
      `the app at ${appRoot} resolves no ${packageName}/package.json`
    );
  }
  // Not the real path: after a package upgrade the link points to a new copy, and only the link
  // path follows it.
  return readPackageVersion(packageName, manifestPath);
}

module.exports = function expoSpmPlugin(context) {
  const diagnostics = createDiagnostics();
  try {
    return syncExpoModules(context, diagnostics);
  } finally {
    diagnostics.flush();
  }
};

function syncExpoModules(context, diagnostics) {
  const { autolinking, react, outputDir } = context;
  // `context.appRoot` is the Xcode project dir (`<app>/ios`); the autolinking
  // CLI's --app-root must be the app PACKAGE root, because
  // `generate-modules-provider` filters modules against that dir's package.json
  // dependencies and a dir without one matches nothing — a silently EMPTY
  // provider, with no Expo modules registering at runtime. RN's contract hands
  // us that root directly.
  const appRoot = context.projectRoot;
  const reactFromSource = context.core === 'source';
  configureSpmUpdateCommand({ appRoot, reactNativeRoot: appReactNativeRoot(context, appRoot) });
  // Read once so gating and registry agree. Read before `resolve`, which also reads the file
  // strictly, so a broken file reports this plugin's error rather than the autolinking one.
  const appTarget = resolveAppTarget(context.appRoot, diagnostics);
  const podfileProperties = readPodfileProperties(appTarget.podfilePropertiesPath);
  const {
    modules,
    extraDependencies,
    buildFromSource = [],
  } = resolveExpoModules(appRoot, context.appRoot);
  const appSwiftPackages = readAppSwiftPackages(podfileProperties, appTarget.podfilePropertiesPath);
  const matchBuildFromSource = reactFromSource
    ? () => ({ exact: true, fromSetting: REACT_NATIVE_FROM_SOURCE })
    : prebuiltReactMatcher(buildFromSource, context.appRoot, podfileProperties);
  const metadata = readPrebuiltMetadata(appRoot);
  const autolinkedRoots = collectAutolinkedRoots(autolinking);
  const identities = resolvePodIdentities(modules, metadata, autolinkedRoots);
  // Before either pass: which copy of a pod the passes reached first depends on the
  // order the packages were autolinked in, so linking any of them would too.
  const duplicatePods = reportUnsupported(collectDuplicatePods(identities));
  if (duplicatePods != null) {
    throw duplicatePods;
  }
  if (reactFromSource) {
    assertNoDebugOnlyPods(identities);
    assertNoWidgetExtension(context.appRoot);
  }
  const autolinkConditions = indexAutolinkConditions(metadata);
  const autolinkGate = {
    // Every pod the install DECLARES, not the ones linked: a declared pod
    // CocoaPods links is a satisfied condition here too.
    declaredPodNames: new Set(
      [...metadata.values()].filter((r) => !r.manifestOnly).map((r) => r.podName)
    ),
    // CocoaPods counts React Native's autolinked packages by key, root on disk or not.
    autolinkedPackages: new Set([
      ...modules.map((m) => m.packageName),
      ...Object.keys(autolinking?.dependencies ?? {}),
    ]),
    podfileProperties,
  };
  const moduleRoots = new Map(
    [...identities.values()].map(({ packageName, moduleRoot }) => [packageName, moduleRoot])
  );
  const versionSources = new Set();
  const recordVersion = ({ version, manifestPath }) => {
    versionSources.add(manifestPath);
    return version;
  };
  const packageVersion = (packageName) =>
    recordVersion(readAppPackageVersion(appRoot, packageName));
  const settingsInputs = {
    env: process.env,
    podfileProperties: autolinkGate.podfileProperties,
    autolinkedPackages: autolinkGate.autolinkedPackages,
    packageVersion,
    moduleVersion: (packageName) => {
      const moduleRoot = moduleRoots.get(packageName);
      return moduleRoot == null
        ? packageVersion(packageName)
        : recordVersion(readPackageVersion(packageName, path.join(moduleRoot, 'package.json')));
    },
  };
  const outDir = path.join(outputDir, 'expo');
  warnSQLiteProperties(settingsInputs, diagnostics);
  // The old contract generated mutable binaryTarget packages here. They are
  // invalid under automatic configuration selection and must never survive a
  // regeneration as apparent SwiftPM runtime products.
  fs.rmSync(path.join(outDir, 'expo-precompiled'), { recursive: true, force: true });
  const artifactCacheDir = path.join(context.appRoot, 'build', 'expo-xcframeworks');
  // The per-app React-GeneratedCode (codegen) package — RN's convention: <outputDir>/../ios.
  // Products like ReactAppHeaders live there, so any manifest wiring them must declare it.
  const codegenCandidate = path.resolve(outputDir, '..', 'ios');
  const codegenPkgPath = fs.existsSync(path.join(codegenCandidate, 'Package.swift'))
    ? codegenCandidate
    : null;

  const jsiHeadersPkgPath = linkExpoModulesJSI(identities, outDir, artifactCacheDir, appRoot, {
    reactFromSource,
  });
  const gatedCompanions = indexGatedCompanions(
    metadata,
    new Set([...identities.values()].map((identity) => identity.podName))
  );
  const dumpManifest = manifestDumper();
  const passOptions = {
    modules,
    identities,
    cacheDir: artifactCacheDir,
    matchBuildFromSource,
    dumpManifest,
    sourceContext: {
      react,
      outDir,
      codegenPkgPath,
      jsiHeadersPkgPath,
      reactNativeLibsDir: path.join(outputDir, 'libs'),
      settingsInputs,
      coreFlagVariables: () => {
        const reactNativeRoot = appReactNativeRoot(context, appRoot);
        const reactNativeVersion =
          reactNativeRoot == null
            ? packageVersion('react-native')
            : recordVersion(
                readPackageVersion('react-native', path.join(reactNativeRoot, 'package.json'))
              );
        return {
          PACKAGE_VERSION: settingsInputs.moduleVersion(CORE_PACKAGE),
          REACT_NATIVE_MINOR_VERSION: reactNativeVersion.split('.')[1],
        };
      },
    },
    gatedCompanions,
    autolinkConditions,
    autolinkGate,
    reactFromSource,
  };
  // A pod a buildFromSource pattern matches is linked precompiled when no source route takes
  // it, as ExpoModulesCore never is there. Linking one changes what pass 2 decides (a sibling pod's
  // route, the products already satisfied, the interface tree), so the passes run again until
  // no other pod falls back. Transitional: needed until every Expo module, ExpoModulesCore
  // included, has a checked-in Package.swift that SwiftPM can build from source.
  const fallbackMatches = new Map();
  const coreMatch = matchBuildFromSource({ podName: CORE_POD, packageName: CORE_PACKAGE });
  if (coreMatch?.exact === false) fallbackMatches.set(CORE_POD, coreMatch);
  const podNamesByPackage = new Map(
    modules.map((mod) => [mod.packageName, (mod.pods ?? []).map((pod) => pod.podName)])
  );
  const emittedByRound = [];
  let passes;
  let fallingBack;
  do {
    passes = linkPasses(fallbackMatches, passOptions);
    emittedByRound.push(passes.sourceModules.emitted);
    // A round that left out a direct module waiting for headers decided the other routes
    // without it, so only the products of those headers fall back before the next. A module
    // refused for an Expo product that falls back too, directly or through products refused
    // the same way, may build from source against that product's binary, so it waits for the
    // next round, unless every module would wait.
    const unlinked = [...passes.records.values()].filter(
      (r) =>
        r.linkedAs == null &&
        r.buildFromSource?.exact === false &&
        !fallbackMatches.has(r.identity.podName)
    );
    const unlinkedPods = new Set(unlinked.map((r) => r.identity.podName));
    const unavailableExpoDependencies = (identity) => {
      const refusals = passes.sourceModules.refusals.get(identity.moduleRoot);
      return refusals?.get('unavailable-expo-dependency')?.(identity).dependencies ?? [];
    };
    const awaitsFallback = (identity, seen = new Set()) =>
      unavailableExpoDependencies(identity).some(({ npmPackage }) =>
        (podNamesByPackage.get(npmPackage) ?? []).some((podName) => {
          if (unlinkedPods.has(podName)) return true;
          if (seen.has(podName)) return false;
          seen.add(podName);
          return awaitsFallback(passes.records.get(podName).identity, seen);
        })
      );
    const ready = unlinked.filter(({ identity }) => !awaitsFallback(identity));
    fallingBack =
      passes.standInFallbacks.size > 0
        ? [...passes.standInFallbacks]
        : (ready.length > 0 ? ready : unlinked).map(({ identity, buildFromSource }) => [
            identity.podName,
            buildFromSource,
          ]);
    for (const [podName, match] of fallingBack) fallbackMatches.set(podName, match);
  } while (fallingBack.length > 0);
  removeDiscardedEmissions(emittedByRound);
  removeStalePureSwiftPackages(passes.records, emittedByRound.at(-1), outDir);
  const {
    records,
    precompiled,
    precompiledCompanions,
    flavoredFrameworks,
    coreRecord,
    coreSource,
    satisfiedDependencies,
    coreAvailable,
    sourceModules,
  } = passes;
  writeWidgetsXcconfig(records, flavoredFrameworks, context.appRoot);
  const mixedModules =
    coreRecord &&
    mixedSourcesReport(
      coreSource,
      [...precompiled, ...precompiledCompanions]
        .filter((r) => r !== coreRecord)
        .map(({ identity, framework }) => ({
          label: identity.productName,
          packageName: identity.packageName,
          source: frameworkSource(framework),
        }))
    );
  if (mixedModules != null) {
    const { what, why, how } = mixedModules;
    diagnostics.warning({ what, why, next: how });
  }

  // Anything still uncovered has no xcframework and no way to be built from
  // source. Report it and fail — dropping a module here would surface as a
  // runtime "Cannot find native module" instead of a build error.
  const summary = summarizeRecords(records, {
    precompiled,
    precompiledCompanions,
    ...sourceModules,
    react,
    satisfiedDependencies,
    autolinkConditions,
    gatedCompanions,
    autolinkGate,
  });
  const logListed = (label, names) =>
    console.log(`[expo-spm-plugin] ${label} (${names.length}): ${names.join(', ') || '—'}`);
  logListed('built by an app build phase', jsiHeadersPkgPath != null ? [JSI_POD] : []);
  logListed('paired runtime frameworks', summary.precompiledPods);
  if (reactFromSource) {
    logListed('source because React Native is', summary.coreSourcePackages);
  }
  logListed('source via checked-in manifest', summary.manifestPackages);
  logListed('source via direct checked-in manifest', summary.directPackages);
  logListed('source via generated companion package', summary.generatedCompanions);
  logListed('source pure-Swift', summary.pureSwiftPods);
  logListed('nothing to compile', summary.umbrellaPods);
  logListed('React wired into', summary.reactWiredPods);
  logListed('gated off', summary.gatedOffProducts);
  logListed(
    'not supported',
    summary.pending.map((p) => p.podName)
  );
  // The setting asks for every module that can be built from source. No pod of expo-modules-core
  // can, so a warning that one stays precompiled would tell the user nothing.
  const fellBack = precompiled
    .filter((r) => fallbackMatches.has(r.identity.podName))
    .map(({ identity: { podName, packageName } }) => ({
      podName,
      packageName,
      ...fallbackMatches.get(podName),
    }))
    .filter(({ packageName, fromSetting }) => packageName !== CORE_PACKAGE || fromSetting == null);
  if (fellBack.length > 0) {
    diagnostics.add(renderBuildFromSourceFallbackWarning(fellBack));
  }
  if (summary.unmappedDeps.length > 0) {
    diagnostics.add(renderUnmappedDependencyWarning(summary.unmappedDeps));
  }
  if (summary.partlyProvidedPackages.length > 0) {
    diagnostics.add(renderPartlyProvidedPackageWarning(summary.partlyProvidedPackages));
  }
  if (summary.xcconfigLinkage.length > 0) {
    diagnostics.add(renderXcconfigLinkerWarning(summary.xcconfigLinkage));
  }
  if (summary.leftOutCompanions.length > 0) {
    diagnostics.add(renderLeftOutCompanionWarning(summary.leftOutCompanions));
  }
  const rootConflicts = collectRootConflicts(identities);
  if (rootConflicts.length > 0) {
    diagnostics.add(renderRootConflictWarning(rootConflicts));
  }
  if (extraDependencies.length > 0) {
    diagnostics.add(renderExtraPodsWarning(extraDependencies));
  }
  const podfileOnlySettings = collectPodfileOnlySettings({
    podfileProperties,
    env: process.env,
    podfileContents: readAppPodfile(context.appRoot),
    autolinkingFlags: modules.find((m) => m.flags && Object.keys(m.flags).length > 0)?.flags,
  });
  if (podfileOnlySettings.length > 0) {
    diagnostics.add(renderPodfileOnlySettingsWarning(podfileOnlySettings));
  }
  if (react == null) {
    diagnostics.warning({
      what: 'The generated Expo packages do not link React.',
      why: 'React Native passed the plugin no context.react, so no React dependency is available.',
      next: 'Update React Native to a version whose SwiftPM setup passes context.react to plugins, such as 0.89, then run the sync again.',
    });
  }

  const unsupported = reportUnsupported([
    ...classifyUnsupported({ pending: summary.pending, coreAvailable }),
    ...summary.uncheckedConditions,
    ...summary.unexportedCompanions,
  ]);
  const linked = [...precompiled, ...sourceModules.emitted];
  warnUnlinkedSQLiteVec(settingsInputs, linked, summary.productDependencies, diagnostics);
  try {
    guardSQLCipherBuild(settingsInputs, linked);
  } catch (error) {
    // The packages already generated could build plain SQLite again. A precompiled artifact is
    // not removed: the pipeline builds none for expo-sqlite.
    stopBuild({ moduleName: 'expo-sqlite', outDir, error });
  }
  if (unsupported != null) {
    throw unsupported;
  }
  const swiftHeaders = reactFromSource
    ? emitAppSwiftHeaders(sourceModules.emitted, dumpManifest, outDir)
    : { packageDependencies: [], productDependencies: [] };
  const patched = linkPatchedPackages(
    sourceModules.emitted.map(({ identity }) => ({
      packageName: identity.packageName,
      spmPackages: spmConfigProduct(identity.moduleRoot, identity.productName)?.spmPackages ?? [],
    })),
    outDir,
    { podfileProperties: autolinkGate.podfileProperties, warn: diagnostics.add }
  );
  const appDependencies =
    appSwiftPackages.length === 0 && patched.copies.length === 0
      ? { packageDependencies: [], productDependencies: [] }
      : appSwiftPackageDependencies(appSwiftPackages, {
          react,
          reactNativePackages: [
            ...reactNativeSyncPackages({ outputDir, appRoot: context.appRoot, react }),
            ...reactNativeOutputPackages(outputDir),
          ],
          expoPackages: [
            ...summary.packageDependencies,
            ...summary.localPackages,
            ...(jsiHeadersPkgPath != null ? [{ name: JSI_HEADERS, path: jsiHeadersPkgPath }] : []),
          ],
          patchedPackages: patched.copies,
        });

  // ExpoModulesProvider.swift — the module registry. Written to a stable path and
  // returned in `generatedSources`; the APP target must compile it (add it to the app's
  // Compile Sources — an `expo prebuild` template does this). It can't live in RN's static
  // AutolinkedAggregate target: an @objc class there isn't registered in the ObjC runtime's
  // classlist (static lib, name-only lookup via NSClassFromString), so the registry would be
  // empty. In the app's main module the class always registers, matching CocoaPods
  // `use_expo_modules!` (which adds ExpoModulesProvider.swift to the app target).
  const generatedSources = [];
  let providerPath;
  try {
    providerPath = generateModulesProvider({
      appRoot,
      outDir,
      moduleNames: modules.map((m) => m.packageName),
      targetName: appTarget.targetName,
      entitlementPath: appTarget.entitlementPath,
      podfilePropertiesPath: appTarget.podfilePropertiesPath,
      swiftModuleNamesByPod: swiftModuleNamesByPod(records),
    });
  } catch (error) {
    throw pluginError(
      {
        what: `Generating ExpoModulesProvider.swift for ${appRoot} failed: ${error.message}`,
        why: 'That file is the registry every Expo native module is looked up through, so without it the app builds and then fails at launch with "Cannot find native module".',
        how: `The failure message comes from \`expo-modules-autolinking generate-modules-provider\`. Fix what it names — a module with an unreadable expo-module.config.json is the common cause — then re-run \`${spmUpdateCommand()}\`.`,
      },
      { cause: error }
    );
  }
  if (providerPath == null && modules.length > 0) {
    throw pluginError({
      what: `The Expo module registry generator wrote no ExpoModulesProvider.swift to ${outDir}, although ${modules.length} Expo ${modules.length === 1 ? 'module' : 'modules'} resolved.`,
      why: 'Without that file no Expo native module is registered, and the app fails at launch with "Cannot find native module".',
      how: `Re-run \`${spmUpdateCommand()}\`. If the file is still missing, report it at https://github.com/expo/expo/issues with the output of \`npx expo-modules-autolinking resolve --platform apple --json\` run in your app.`,
    });
  }
  if (providerPath != null) {
    // An empty registry while modules resolved means the allowlist/app-root
    // filtering broke — the app would launch with NO Expo modules. Loud, not silent.
    const registered = (fs.readFileSync(providerPath, 'utf8').match(/\.self/g) ?? []).length;
    if (registered === 0 && modules.length > 0) {
      diagnostics.warning({
        what: `ExpoModulesProvider.swift is EMPTY although ${modules.length} modules resolved (appRoot: ${appRoot}), so no Expo modules will register at runtime.`,
        why: `The registry generator keeps only the modules that the package.json in ${appRoot} depends on, so that file most likely lists none of them.`,
        next: `Check that ${path.join(appRoot, 'package.json')} lists the Expo modules as dependencies. ${rerunSpmUpdate()}`,
      });
    }
    generatedSources.push({ path: providerPath });
    console.log(`[expo-spm-plugin] generated ExpoModulesProvider.swift → ${providerPath}`);
  }

  const logBoxRoot = [...identities.values()].find(
    (identity) => identity.packageName === LOG_BOX_PACKAGE
  )?.moduleRoot;
  const scriptPhases = scriptPhasesForModules(
    modules.map((m) => m.packageName),
    {
      updatesNativeDebug: updatesNativeDebug(settingsInputs),
      podfileProperties: settingsInputs.podfileProperties,
      logBoxEnabled: logBoxEnabled(settingsInputs),
      logBoxBundleOnDemand:
        logBoxRoot != null && fs.existsSync(path.join(logBoxRoot, '.bundle-on-demand')),
    }
  );
  if (scriptPhases.length > 0) {
    console.log(
      `[expo-spm-plugin] script phases (${scriptPhases.length}): ${scriptPhases.map((p) => p.id).join(', ')}`
    );
  }

  return {
    packageDependencies: [
      ...summary.packageDependencies,
      ...patched.packageDependencies,
      ...appDependencies.packageDependencies,
      ...swiftHeaders.packageDependencies,
    ],
    productDependencies: [
      ...summary.productDependencies,
      ...patched.productDependencies,
      ...appDependencies.productDependencies,
      ...swiftHeaders.productDependencies,
    ],
    generatedSources,
    flavoredFrameworks,
    watchPaths: watchPaths(identities, appTarget, {
      xcodeProjectDir: context.appRoot,
      extraPaths: versionSources,
    }),
    scriptPhases,
  };
}

module.exports.macroPluginFlags = macroPluginFlags;
module.exports.readAppPackageVersion = readAppPackageVersion;
module.exports.resolvePodIdentities = resolvePodIdentities;
module.exports.gateProducts = gateProducts;
module.exports.indexAutolinkConditions = indexAutolinkConditions;
module.exports.uncoveredPod = uncoveredPod;
