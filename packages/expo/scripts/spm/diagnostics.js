/**
 * Actionable diagnostics for modules the plugin cannot contribute to the SwiftPM
 * graph. A module that is dropped silently does not fail the build — it fails at
 * runtime with `Cannot find native module '<Name>'`, far from the cause. So every
 * uncovered module is reported as an `error:` line (Xcode parses that prefix into
 * a build error) and the sync fails.
 *
 * The remedy for a mixed Swift/ObjC module is the same one React Native's
 * autolinker prescribes for community libraries: the module ships a Package.swift
 * declaring its own target split. Locally that means patch-package; permanently it
 * means a PR to the module.
 *
 * Rendering is PURE (entries → string) so the exact wording is unit-testable.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const { spmUpdateCommand } = require('./commands');

/**
 * Pod-name families already covered by the SwiftPM graph: Expo's own modules
 * (contributed by this plugin) and React Native's products (contributed by RN).
 * A dependency outside these is a CocoaPods-only dependency with no SwiftPM
 * counterpart.
 */
const COVERED_POD_PREFIXES = [
  'Expo',
  'EX',
  'UM',
  'EASClient',
  'expo-',
  'React',
  'RCT',
  'ReactCommon',
  'Yoga',
  'hermes',
  'glog',
  'boost',
  'DoubleConversion',
  'fmt',
  'folly',
  'RNReanimated',
  'RNWorklets',
];

/**
 * Pods that need no SwiftPM package because they resolve another way — a system
 * library reachable via `linkedLibrary`, for instance.
 */
const UNMAPPED_POD_ALLOWLIST = new Set(['sqlite3']);

// Expo apps do not depend on @react-native-community/cli, which provides the
// `react-native spm` command; React Native's own script is always installed.
function rerunSpmUpdate() {
  return `Then run \`${spmUpdateCommand()}\` from your app directory again.`;
}

/** Where an app sets its `buildFromSource` autolinking option. */
const BUILD_FROM_SOURCE_OPTION =
  '`"expo": { "autolinking": { "buildFromSource": [...] } }` (or its `"ios"` section) in your package.json';

/** The Podfile property that, set to "false", builds every Expo module from source. */
const USE_PRECOMPILED_MODULES_PROPERTY = 'EXPO_USE_PRECOMPILED_MODULES';

/** What turned precompiled modules off, by the `fromSetting` of a match. */
const PRECOMPILED_MODULES_OFF = {
  'podfile-property': `${USE_PRECOMPILED_MODULES_PROPERTY} is "false" in ios/Podfile.properties.json`,
  environment: `the ${USE_PRECOMPILED_MODULES_PROPERTY} environment variable is not "1"`,
  'react-native-source': 'React Native is built from source',
};

/** The Podfile property that expo-build-properties writes `ios.swiftPackages` to, as a JSON string. */
const APP_SWIFT_PACKAGES_PROPERTY = 'apple.swiftPackages';

class PluginError extends Error {
  constructor({ what, why, how }, options) {
    super(`[expo-spm-plugin] ${[what, why, how].filter(Boolean).join(' ')}`, options);
    this.what = what;
    this.why = why;
  }
}

/**
 * An error the plugin fails the sync with, namespaced so the failure is
 * attributable to it: what failed, then why and what to do next when known.
 * `options` goes to the Error, so a `cause` passed there is kept. It keeps `what` and `why`, so
 * a caller that recovers can report them without the `how` advice.
 */
function pluginError({ what, why, how }, options) {
  return new PluginError({ what, why, how }, options);
}

function isPluginError(error) {
  return error instanceof PluginError;
}

function renderWarning({ what, why, next }) {
  return `warning: ${[what, why, next].filter(Boolean).join(' ')}`;
}

/** Collects the warnings of one sync, so Xcode shows them as one block. */
function createDiagnostics() {
  const queued = [];
  return {
    warning: (parts) => {
      queued.push(renderWarning(parts));
    },
    add: (text) => {
      if (text) queued.push(text);
    },
    flush: () => {
      if (queued.length === 0) return;
      console.warn([...new Set(queued.splice(0))].join('\n'));
    },
  };
}

/** Prints each warning as it is reported, for a caller that has no sync to collect them in. */
const immediateDiagnostics = {
  warning: (parts) => console.warn(renderWarning(parts)),
  add: (text) => {
    if (text) console.warn(text);
  },
  flush: () => {},
};

/**
 * Fails the build, not only the sync, with `error`. React Native's Xcode sync phase only warns
 * about a failed sync and builds with the packages already generated. Deleting the source
 * packages of `moduleName` makes that build fail at package resolution instead.
 */
function stopBuild({ moduleName, outDir, error }) {
  for (const route of ['direct', 'expo-source']) {
    fs.rmSync(path.join(outDir, route, moduleName), { recursive: true, force: true });
  }
  throw error;
}

/** The SwiftPM package `productName` declares variants, and every module in `moduleNames` links it. */
function sharedVariantPackageError(productName, moduleNames) {
  return pluginError({
    what: `Could not link ${productName}: more than one module declares it (${moduleNames.join(', ')}), and it declares variants.`,
    why: `Sharing a package with variants between modules is not supported yet. The app links one build of ${productName}, so the variant one module selects would replace the build another module declares.`,
    how: `Declare ${productName} and its variants in one module only.`,
  });
}

/**
 * `target` in the checked-in Package.swift at `moduleRoot` depends on `productName`, whose package
 * the `autolinkWhen` gate on `podfileProperty` leaves out while the property has `value`.
 */
function gatedPackageInManifestError({
  packageName,
  moduleRoot,
  target,
  productName,
  podfileProperty,
  value,
}) {
  const manifestPath = path.join(moduleRoot, 'Package.swift');
  return pluginError({
    what: `Could not link ${packageName}: target "${target}" in ${manifestPath} depends on ${productName}, which the spm.config.json of ${packageName} leaves out while the Podfile property "${podfileProperty}" is ${value == null ? 'unset' : JSON.stringify(value)}.`,
    why: `An autolinkWhen gate leaves a package out only of a manifest the plugin generates. The plugin keeps every dependency a checked-in Package.swift declares, so the app would still link ${productName}.`,
    how: `Remove ${productName} from the dependencies of target "${target}" in ${manifestPath}. If you do not maintain ${packageName}, report it to its maintainers, with the version of ${packageName} your app uses.`,
  });
}

/** The gates and variants on one Podfile property in the spm.config.json of `owner` disagree. */
function spmPackageSwitchError(owner, problem) {
  return pluginError({
    what: `Could not link the SwiftPM packages of ${owner}: the package gates and variants in its spm.config.json disagree.`,
    why: problem,
    how: `Report it to the maintainers of ${owner}, with the version of ${owner} your app uses.`,
  });
}

/** A product in the spm.config.json of `owner` declares one SwiftPM package in two entries. */
function duplicateSpmPackageError(owner, problem) {
  return pluginError({
    what: `Could not link the SwiftPM packages of ${owner}: a product in its spm.config.json declares one package twice.`,
    why: problem,
    how: `Report it to the maintainers of ${owner}, with the version of ${owner} your app uses.`,
  });
}

class UnsupportedModulesError extends Error {
  constructor(entries) {
    const count = entries.reduce((n, e) => n + REFUSALS.get(e.reason).count(e), 0);
    super(
      `${count} Expo native ${count === 1 ? 'module' : 'modules'} cannot be built with ` +
        'Swift Package Manager. See the errors above for the fix for each one.'
    );
    this.name = 'UnsupportedModulesError';
    this.unsupported = entries;
  }
}

/**
 * Why each uncovered pod is uncovered: the most specific of the refusals it
 * collected. A missing interface tree is a single project-level fault that would
 * otherwise be reported once per module, so it collapses into one entry naming
 * the modules it took down.
 *
 * @param pending `{ podName, packageName, moduleRoot, refusals }` per uncovered pod,
 *   each refusal a `{ reason, ...facts }` whose reason `REFUSALS` registers.
 */
function classifyUnsupported({ pending, coreAvailable }) {
  if (!pending.length) return [];
  if (!coreAvailable) {
    return [{ reason: 'core-unavailable', pods: pending.map((p) => p.podName) }];
  }
  return pending.map(
    ({
      refusals,
      buildFromSourceEntry,
      buildFromSourceSetting,
      buildFromSourceAddedBecause,
      precompiledIncomplete,
      ...subject
    }) => {
      if (buildFromSourceEntry == null && buildFromSourceSetting == null) {
        return { ...subject, ...mostSpecific(refusals) };
      }
      // The artifact exists; buildFromSource is why it was not linked.
      const cause = mostSpecific(refusals.filter((r) => r.reason !== 'prebuild-available'));
      const reason = precompiledIncomplete
        ? 'build-from-source-fallback-incomplete'
        : 'build-from-source-unsupported';
      return {
        ...subject,
        reason,
        buildFromSourceEntry,
        buildFromSourceSetting,
        buildFromSourceAddedBecause,
        cause,
      };
    }
  );
}

function mostSpecific(refusals) {
  const priority = (refusal) => REFUSALS.get(refusal.reason).priority;
  return refusals.reduce((best, refusal) => (priority(refusal) < priority(best) ? refusal : best));
}

/**
 * The subset of pod dependencies with no SwiftPM counterpart. `satisfied` holds
 * the SwiftPM packages already declared as frameworks, matched on the root of the
 * pod name so that a subspec (`libavif/libdav1d`) is covered by its package —
 * the match CocoaPods makes in `precompiled_modules.rb#strip_matching_dependencies`.
 * `packageNames` holds the identities of the remote packages the module's manifest
 * declares. A pod and its package are often named alike but spelled apart
 * (`ReachabilitySwift`, `reachability.swift`), so those match ignoring case and
 * punctuation.
 */
function unmappedPodDependencies(deps, satisfied = new Set(), packageNames = []) {
  const looseName = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const declaredPackages = new Set(packageNames.map(looseName));
  return deps.filter(
    (dep) =>
      !UNMAPPED_POD_ALLOWLIST.has(dep) &&
      !satisfied.has(dep.split('/')[0]) &&
      !declaredPackages.has(looseName(dep.split('/')[0])) &&
      !COVERED_POD_PREFIXES.some((prefix) => dep.startsWith(prefix))
  );
}

/**
 * Two paths that name different real directories. A path that cannot be resolved
 * — a broken symlink, an unreadable parent — counts as no difference: a symlinked
 * layout is the normal case here, and a diagnostic is never worth failing on.
 */
function resolveToDifferentDirectories(left, right) {
  try {
    return fs.realpathSync(left) !== fs.realpathSync(right);
  } catch {
    return false;
  }
}

/**
 * Packages whose documented and autolinked roots are different REAL directories (a
 * symlinked path is not a conflict); any pod may document the second copy.
 * The plugin builds the copy the app's JavaScript does not import.
 */
function collectRootConflicts(identities) {
  const conflicts = new Map();
  for (const { packageName, documentedRoot, autolinkedRoot } of identities.values()) {
    if (conflicts.has(packageName) || documentedRoot == null || autolinkedRoot == null) continue;
    if (resolveToDifferentDirectories(documentedRoot, autolinkedRoot)) {
      conflicts.set(packageName, { packageName, moduleRoot: documentedRoot, autolinkedRoot });
    }
  }
  return [...conflicts.values()];
}

/**
 * A `duplicate-pod-name` entry for every pod name that separate copies declare:
 * different packages in different directories. SwiftPM, like CocoaPods, links a
 * pod name once, so which copy the app got would depend on the order the plugin
 * reached them in. Listings that share a package or a real directory are one copy,
 * and so is everything joined to them that way, whatever order they come in; each
 * copy is shown by its lowest root, and the copies are listed in that order. A root
 * that cannot be resolved is its own directory: two missing roots are not shown to be
 * one.
 *
 * @param identities every pod's identity, from `plugin.js#resolvePodIdentities`.
 */
function collectDuplicatePods(identities) {
  const copiesByPod = new Map();
  for (const { podName, packageName, declaringRoot } of identities.values()) {
    const listing = { packageName, moduleRoot: declaringRoot };
    const keys = [`package:${packageName}`, `directory:${realPathOrSelf(declaringRoot)}`];
    const copies = copiesByPod.get(podName) ?? [];
    const joined = copies.filter((copy) => keys.some((key) => copy.keys.has(key)));
    if (!joined.length) {
      copiesByPod.set(podName, [...copies, { listings: [listing], keys: new Set(keys) }]);
      continue;
    }
    // This listing can bridge copies that looked separate until now; they merge
    // into the earliest one.
    const [copy, ...merged] = joined;
    for (const key of keys) copy.keys.add(key);
    copy.listings.push(listing);
    for (const other of merged) {
      for (const key of other.keys) copy.keys.add(key);
      copy.listings.push(...other.listings);
    }
    copiesByPod.set(
      podName,
      copies.filter((other) => !merged.includes(other))
    );
  }
  return [...copiesByPod]
    .filter(([, copies]) => copies.length > 1)
    .map(([podName, copies]) => ({
      reason: 'duplicate-pod-name',
      podName,
      copies: copies.map(({ listings }) => lowestListing(listings)).sort(byListingOrder),
    }));
}

const listingOrder = ({ moduleRoot, packageName }) => `${moduleRoot}\0${packageName}`;
const byListingOrder = (a, b) =>
  listingOrder(a) < listingOrder(b) ? -1 : listingOrder(a) > listingOrder(b) ? 1 : 0;
const lowestListing = (listings) =>
  listings.reduce((lowest, listing) => (byListingOrder(listing, lowest) < 0 ? listing : lowest));

function realPathOrSelf(dir) {
  try {
    return fs.realpathSync(dir);
  } catch {
    return dir;
  }
}

const excludeSnippet = (...packageNames) =>
  `"expo": { "autolinking": { "exclude": ["${packageNames.join('", "')}"] } }`;

/** Next steps that several diagnostics end on, worded once. */
const remedy = {
  patchPackage: (packageName, file = 'that file') =>
    `If you do not own ${packageName}, persist ${file} with \`npx patch-package ${packageName}\` and commit the patch — node_modules is not committed, so without it this error returns on every fresh install and in CI.`,
  exclude: (packageName) =>
    `To build without this module for now, exclude it in your app's package.json: ${excludeSnippet(packageName)} — its native module will then be unavailable at runtime.`,
};

/** One diagnostic: its header line, the lines indented under it, and the module it is about. */
function renderBlock(header, lines, moduleRoot) {
  return [header, ...lines.map((line) => `  ${line}`), `  Module path: ${moduleRoot}`].join('\n');
}

function renderMixedNoManifest({ podName, packageName, moduleRoot }) {
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) mixes Swift and Objective-C/C++ sources but ships neither a Package.swift nor an spm.config.json, so it cannot be built with Swift Package Manager.`,
    [
      `Swift Package Manager compiles Swift and Objective-C in separate targets, and only the module can declare where its split goes. Either route makes it consumable:`,
      `1. Add an spm.config.json to ${packageName} so the Expo prebuild pipeline can build it into an XCFramework — it compiles mixed-language targets, so no source split is needed. packages/expo-sensors is a worked example.`,
      `2. Or add a Package.swift to ${packageName} that splits its sources into a Swift target and an Objective-C target. packages/expo-constants is a worked example, splitting into EXConstants and EXConstantsObjC.`,
      `3. ${remedy.patchPackage(packageName, 'either manifest')}`,
      `4. Ask ${packageName}'s maintainer to ship it upstream, or open a PR adding it, so every consumer gets Swift Package Manager support.`,
      `5. ${remedy.exclude(packageName)}`,
    ],
    moduleRoot
  );
}

/**
 * The module declares a prebuildable product, so the artifact is simply not built
 * yet. Nothing about the module needs to change — this is a one-command fix, and
 * both flavors are mandatory because the plugin declares immutable pairs.
 */
function renderPrebuildAvailable({ podName, packageName, moduleRoot, productName }) {
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) has no prebuilt XCFramework, so it is not in the Swift Package Manager graph.`,
    [
      `It declares "${productName}" in its spm.config.json, so it does not need a Package.swift — the Expo prebuild pipeline builds it. The artifact is just missing.`,
      `In the Expo repository, from its root, build it — omit --flavor so both Debug and Release are built, since the plugin declares an immutable pair and rejects a half-built one:`,
      `    node tools/bin/expotools.js prebuild ${packageName}`,
      `Then re-run \`${spmUpdateCommand()}\`. A published ${packageName} that ships prebuilds/output/<flavor>/xcframeworks is picked up with no local build.`,
    ],
    moduleRoot
  );
}

const quotedList = (names) => names.map((name) => `"${name}"`).join(', ');

/** Why a pod cannot be built from source, by the reason it was refused. */
const SOURCE_BUILD_BLOCKERS = {
  'mixed-no-manifest': () =>
    'It mixes Swift and Objective-C/C++ sources and ships no Package.swift, and Swift Package Manager can build such a module only from a manifest that splits the two languages into separate targets.',
  'no-apple-sources': () =>
    'It has no `ios` or `apple` source directory for Swift Package Manager to compile.',
  'needs-manifest-for-linkage': ({ file, line }) =>
    `Its podspec declares native linkage at ${file}:${line}, and it ships no Package.swift stating that linkage, so a package built from its sources would link less than CocoaPods does.`,
  'unsupported-target-dependency': ({ dependencies }) =>
    `Its Package.swift has targets depending on ${quotedList(dependencies.map((d) => d.dependsOn))}, which the package generated from it cannot declare.`,
  'unsupported-package-dependency': () =>
    'Its Package.swift declares Swift packages the package generated from it cannot declare.',
  'unresolvable-target-path': ({ targetNames }) =>
    `Its Package.swift names targets with no sources on disk: ${quotedList(targetNames)}.`,
  'not-exported-by-manifest': ({ productName }) =>
    `Its Package.swift exports no "${productName}" library product.`,
  'partially-precompiled': ({ precompiledSiblings }) =>
    `Other pods of the module are linked precompiled (${precompiledSiblings.join(', ')}), and building the module from source would link them a second time.`,
  'unavailable-expo-dependency': ({ dependencies }) =>
    `It depends on Expo products it cannot link: ${dependencies.map(expoProductLabel).join(', ')}.`,
  'expo-dependency-cycle': ({ dependencies }) =>
    `It depends on Expo products that depend on it in turn: ${dependencies.map(expoProductLabel).join(', ')}.`,
};

function renderBuildFromSourceUnsupported({
  podName,
  packageName,
  moduleRoot,
  buildFromSourceEntry,
  buildFromSourceSetting,
  buildFromSourceAddedBecause,
  cause,
}) {
  const blocker =
    SOURCE_BUILD_BLOCKERS[cause.reason]?.(cause) ??
    `The plugin found no way to build it from source with Swift Package Manager (reason: ${cause.reason}).`;
  if (buildFromSourceSetting != null) {
    return renderBlock(
      `error: Because ${PRECOMPILED_MODULES_OFF[buildFromSourceSetting]}, Expo module "${packageName}" (pod ${podName}) must be too, but Swift Package Manager cannot build it from source.`,
      [
        blocker,
        `Its precompiled XCFramework is no alternative: it links React.framework, which an app that builds React Native from source does not have.`,
        `Use the prebuilt React Native with \`${spmUpdateCommand()} --core prebuilt\`, or upgrade ${packageName} to a version that ships a Package.swift.`,
        remedy.exclude(packageName),
      ],
      moduleRoot
    );
  }
  if (buildFromSourceAddedBecause != null) {
    return renderBlock(
      `error: Expo module "${packageName}" (pod ${podName}) must be built from source because ${buildFromSourceAddedBecause}, but Swift Package Manager cannot build it from source.`,
      [
        blocker,
        `Expo adds this entry itself, so the app cannot change it. Report it at https://github.com/expo/expo/issues and include this error.`,
      ],
      moduleRoot
    );
  }
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) is listed in buildFromSource, but Swift Package Manager cannot build it from source.`,
    [
      blocker,
      `Remove "${buildFromSourceEntry}" from ${BUILD_FROM_SOURCE_OPTION}, or narrow it so it no longer matches ${podName} or ${packageName}. The module's precompiled XCFramework is then used. ${rerunSpmUpdate()}`,
    ],
    moduleRoot
  );
}

function renderBuildFromSourceFallbackIncomplete({
  podName,
  packageName,
  moduleRoot,
  buildFromSourceEntry,
  buildFromSourceSetting,
  cause,
}) {
  const [what, rule] =
    buildFromSourceSetting != null
      ? [
          `error: Because ${PRECOMPILED_MODULES_OFF[buildFromSourceSetting]}, Expo module "${packageName}" (pod ${podName}) is to be built from source, which Swift Package Manager cannot do, and its precompiled XCFramework is incomplete, so it cannot be linked precompiled either.`,
          `While ${PRECOMPILED_MODULES_OFF[buildFromSourceSetting]}, the plugin links a module precompiled when Swift Package Manager cannot build it from source, and it links a precompiled XCFramework only when both its Debug and Release flavors are present.`,
        ]
      : [
          `error: The buildFromSource entry "${buildFromSourceEntry}" matches Expo module "${packageName}" (pod ${podName}), which Swift Package Manager cannot build from source, and its precompiled XCFramework is incomplete, so it cannot be linked precompiled either.`,
          'A buildFromSource pattern links a module precompiled when Swift Package Manager cannot build it from source, and the plugin links a precompiled XCFramework only when both its Debug and Release flavors are present.',
        ];
  return renderBlock(
    what,
    [
      SOURCE_BUILD_BLOCKERS[cause.reason]?.(cause) ??
        `The plugin found no way to build it from source with Swift Package Manager (reason: ${cause.reason}).`,
      rule,
      `Reinstall ${packageName} so it ships both flavors, or, in the Expo repository, from its root, build both with \`node tools/bin/expotools.js prebuild ${packageName}\`. ${rerunSpmUpdate()}`,
    ],
    moduleRoot
  );
}

function renderNoAppleSources({ podName, packageName, moduleRoot }) {
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) has no \`ios\` or \`apple\` source directory, so Swift Package Manager has nothing to compile.`,
    [
      `Its podspec points at sources the plugin cannot locate — either the package is incomplete (a partial install) or it keeps its Apple sources somewhere non-standard and needs a checked-in Package.swift naming their real path.`,
      `Reinstall the package first. If the layout is intentional, add a Package.swift to ${packageName} and persist it with \`npx patch-package ${packageName}\`, then upstream it.`,
    ],
    moduleRoot
  );
}

function renderUnresolvableTargetPath({ podName, packageName, moduleRoot, targetNames }) {
  const quoted = targetNames.map((n) => `"${n}"`).join(', ');
  const plural = targetNames.length === 1 ? 'target' : 'targets';
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) ships a Package.swift whose ${plural} ${quoted} declare no \`path:\` and have no sources on disk, so it was skipped.`,
    [
      `A target without \`path:\` takes its sources from Sources/<target name> (or Source/, src/, srcs/). None of those directories exist in the module, so the generated package would point at nothing — usually a partial install, or a manifest naming targets whose sources live elsewhere.`,
      `Reinstall ${packageName} first. If its layout is intentional, add an explicit \`path:\` to each target in its Package.swift, persist it with \`npx patch-package ${packageName}\`, and upstream it.`,
    ],
    moduleRoot
  );
}

function renderNotExportedByManifest({
  podName,
  packageName,
  moduleRoot,
  productName,
  exportedProducts,
}) {
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) is built from the Package.swift at its module root, but that manifest does not export "${productName}", so the pod cannot be linked.`,
    [
      `The manifest exports ${exportedProducts.map((name) => `"${name}"`).join(', ') || 'no library products'}. A pod is linked through the library product of the same name.`,
      `Add a \`.library(name: "${productName}", …)\` product to that Package.swift, or remove the pod from ${packageName}. ${remedy.patchPackage(packageName)}`,
      remedy.exclude(packageName),
    ],
    moduleRoot
  );
}

/**
 * The module is linked through its checked-in manifest, which leaves out a companion
 * CocoaPods links for this app. Linking the rest would build an app without it.
 */
function renderCompanionNotExportedByManifest({
  packageName,
  moduleRoot,
  productName,
  autolinkWhen,
}) {
  const { because, turnOff } = companionCondition(autolinkWhen);
  return renderBlock(
    `error: Expo module "${packageName}" does not export its companion product "${productName}" in its Package.swift, although the product's autolinkWhen condition is met: ${because}.`,
    [
      `CocoaPods links "${productName}" for this app. Swift Package Manager would leave it out, and its feature would be missing at runtime, so the sync stops instead.`,
      `Add a \`.library(name: "${productName}", …)\` product to ${moduleRoot}/Package.swift, or ask the maintainer of ${packageName} to add it. ${remedy.patchPackage(packageName)}`,
      ...(turnOff != null
        ? [
            `If the app does not need "${productName}", ${turnOff}. If ios/ is generated by npx expo prebuild, set the matching option in the module's config plugin instead.`,
          ]
        : []),
    ],
    moduleRoot
  );
}

// Map, not an object: the kind comes from a dumped manifest, and an inherited key like
// "constructor" would otherwise resolve to a function.
const TARGET_KIND_PHRASES = new Map([
  ['binary', 'a binary target'],
  ['macro', 'a macro target'],
  ['plugin', 'a plugin target'],
  ['system', 'a system library target'],
  ['systemLibrary', 'a system library target'],
  ['test', 'a test target'],
  ['executable', 'an executable target'],
]);

const targetKindPhrase = (kind) => TARGET_KIND_PHRASES.get(kind) ?? 'not a source target';

/**
 * The module's manifest wires a source target to a target the generated package
 * cannot re-declare. Emitting the target without that dependency would compile and
 * fail at link time instead, with nothing naming the manifest that caused it.
 */
function renderUnsupportedTargetDependency({ podName, packageName, moduleRoot, dependencies }) {
  const wiring =
    dependencies.length === 1
      ? 'whose source target depends on a target'
      : 'whose source targets depend on targets';
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) ships a Package.swift ${wiring} the generated package cannot declare, so it was skipped.`,
    [
      ...dependencies.map(
        ({ target, dependsOn, kind }) =>
          `    target "${target}" depends on "${dependsOn}", ${targetKindPhrase(kind)}`
      ),
      `The generated package mirrors only the module's regular source targets. A target of any other kind is built by Swift Package Manager from the module's own manifest, so the generated package has nothing to depend on. Emitting the target without that dependency would compile and then fail at link time with undefined symbols, far from the manifest that declared it.`,
      `Add an spm.config.json to ${packageName} so the Expo prebuild pipeline builds the whole module into an XCFramework instead — it compiles the package as checked in, these targets included. packages/expo-sensors is a worked example.`,
      remedy.patchPackage(packageName),
    ],
    moduleRoot
  );
}

/** What a fault is about, when it is a package the manifest declares. */
function packageSubject(identity, target) {
  const named = identity != null ? `package "${identity}"` : 'an unnamed package';
  return target != null ? `${named}, used by target "${target}",` : named;
}

/** What a fault is about, when it is one target's dependency rather than a package. */
const dependencySubject = (identity, target) =>
  `the dependency on "${identity}" in target "${target}"`;

const conditionStep = (packageName) =>
  `Condition it on platforms alone in ${packageName}'s Package.swift. Rendering it without the rest would apply the dependency more widely than the module declared.`;

const byUrlStep = (packageName) =>
  `Declare it by remote URL in ${packageName}'s Package.swift instead.`;

// One fault, one cause and one next step: the causes have nothing in common but the
// module they skip.
const PACKAGE_DEPENDENCY_FAULTS = {
  'local-path': {
    fault: 'is declared at a local path, which this plugin does not resolve',
    step: (packageName) =>
      `Declare it by remote URL in ${packageName}'s Package.swift — the generated package is written into the app's build directory, and a path declared relative to the module does not reach from there.`,
  },
  registry: {
    fault: 'is declared through a package registry, which this plugin does not declare',
    step: byUrlStep,
  },
  'unsupported-location': {
    fault: 'is declared from a source-control location that is not a remote URL',
    step: byUrlStep,
  },
  'unsupported-requirement': {
    fault: 'names a version requirement this plugin cannot render',
    step: () =>
      'Pin it to an exact version, a branch, a revision or a version range, which are the requirements the generated package can declare.',
  },
  'unknown-form': {
    fault: 'is declared in a form this plugin does not recognize',
    step: (packageName) =>
      `Declare it by remote URL in ${packageName}'s Package.swift. A newer Swift Package Manager form needs support added in expo/scripts/spm/manifests.js.`,
  },
  'undeclared-package': {
    fault: 'is not declared by the manifest, so the product that names it resolves to nothing',
    step: (packageName) =>
      `Declare that package in ${packageName}'s Package.swift, or correct the package name on the dependency — Swift Package Manager matches it against the package's identity, which is the repository name.`,
  },
  'collides-with-injected': {
    fault:
      'has the same identity as a package React Native already contributes, and Swift Package Manager resolves one identity to one package',
    step: () =>
      "Depend on the product React Native's package already provides and remove the declaration, or declare a package whose repository name differs from React Native's.",
  },
  'module-aliases': {
    fault: 'is renamed with moduleAliases, which this plugin does not render',
    step: (packageName) =>
      `Drop the alias in ${packageName}'s Package.swift and import the module under its own name. An alias that resolves a duplicate module name has no equivalent here.`,
  },
  'unsupported-condition': {
    fault: 'is conditioned on more than platforms, and this plugin renders only platforms',
    step: conditionStep,
  },
  'unsupported-target-condition': {
    subject: dependencySubject,
    fault: 'is conditioned on more than platforms, and this plugin renders only platforms',
    step: conditionStep,
  },
  'ambiguous-package-name': {
    subject: (identity) => `"${identity}"`,
    fault:
      'is claimed by two of the packages the manifest declares, so a dependency naming it has no single answer',
    step: (packageName) =>
      `Give them distinct names in ${packageName}'s Package.swift. A package answers to its identity — the repository name — and to the name a deprecated \`.package(name:url:)\` gives it.`,
  },
  'unsupported-traits': {
    fault: 'is declared with a trait set other than the default, which this plugin does not render',
    step: (packageName) =>
      `Declare it with its default traits in ${packageName}'s Package.swift. Traits select which of a package's code builds, so the generated package would build something else.`,
  },
};

const UNKNOWN_PACKAGE_FAULT = {
  fault: 'cannot be declared by the generated package',
  step: (packageName) => `Declare it as a remote package in ${packageName}'s Package.swift.`,
};

function renderPackageDependencyLines({ form, identity, target }, packageName) {
  const {
    subject = packageSubject,
    fault,
    step,
  } = Object.hasOwn(PACKAGE_DEPENDENCY_FAULTS, form)
    ? PACKAGE_DEPENDENCY_FAULTS[form]
    : UNKNOWN_PACKAGE_FAULT;
  return [`    ${subject(identity, target)} ${fault}.`, `      ${step(packageName)}`];
}

/**
 * The module's manifest declares a Swift package the generated package cannot mirror.
 * Emitting the module without it would compile until its first import of that package,
 * with nothing naming the manifest that declared it.
 */
function renderUnsupportedPackageDependency({ podName, packageName, moduleRoot, dependencies }) {
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) ships a Package.swift the generated package cannot mirror, so it was skipped.`,
    [
      ...dependencies.flatMap((dependency) =>
        renderPackageDependencyLines(dependency, packageName)
      ),
      `The generated package re-declares what the module's own manifest declares, so its sources compile against the same packages under Swift Package Manager as under CocoaPods.`,
      `Adding an spm.config.json to ${packageName} is the other route: the Expo prebuild pipeline then builds the whole module into an XCFramework, resolving the module's packages as they are checked in. packages/expo-sensors is a worked example.`,
      remedy.patchPackage(packageName),
    ],
    moduleRoot
  );
}

const expoProductLabel = ({ npmPackage, productName }) => `"${productName}" (${npmPackage})`;

/**
 * A pure-Swift module imports Expo products that its generated package would have to declare,
 * and at least one of them is not in the graph: building the module would fail at its import.
 */
function renderUnavailableExpoDependency({ podName, packageName, moduleRoot, dependencies }) {
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) depends on Expo products it cannot link, so it was skipped.`,
    [
      ...dependencies.map(unavailableExpoProductLine),
      `The externalDependencies of ${packageName}'s spm.config.json list these products. The package generated for ${packageName} must declare each one that is built from source, and it can only declare a package that is generated too.`,
      `Fix those products first. ${rerunSpmUpdate()}`,
      remedy.exclude(packageName),
    ],
    moduleRoot
  );
}

function unavailableExpoProductLine({ inApp, exportedProducts, gatedOffBy, ...product }) {
  const label = expoProductLabel(product);
  if (!inApp) {
    return `${label} is not in the app. Install it with \`npx expo install ${product.npmPackage}\`, or remove it from the app's autolinking exclusions.`;
  }
  if (exportedProducts != null) {
    return `${label} is not a product of that package, which exports ${quotedList(exportedProducts)}. Correct the product name in that externalDependencies entry.`;
  }
  if (gatedOffBy != null) {
    return `${label} is in the app, but its autolinkWhen condition (${gatedOffBy}) is not met, so it is not linked. Meet that condition to link it.`;
  }
  return `${label} is in the app, but its own error in this report says why it is not linked.`;
}

/**
 * Pure-Swift modules whose Expo dependencies lead back to themselves: each generated package
 * would declare the next, and Swift Package Manager rejects packages that depend on each other.
 */
function renderExpoDependencyCycle({ podName, packageName, moduleRoot, dependencies }) {
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) depends on Expo products that depend on it in turn, so it was skipped.`,
    [
      `The externalDependencies of ${packageName}'s spm.config.json list ${dependencies.map(expoProductLabel).join(', ')}, and through their own externalDependencies those depend on ${packageName} again. Swift Package Manager cannot build packages that depend on each other.`,
      `Remove the entry that closes the cycle from one of those spm.config.json files. ${rerunSpmUpdate()}`,
      remedy.exclude(packageName),
    ],
    moduleRoot
  );
}

function renderNeedsManifestForLinkage({ podName, packageName, moduleRoot, file, line, snippet }) {
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) declares native linkage in its podspec, which the Swift Package Manager plugin does not read, so it was skipped.`,
    [
      `${file}:${line} declares it:`,
      `    ${snippet}`,
      `A podspec is Ruby: reading it without running it means guessing, and a guessed link line does not fail here — it fails in a shipped app with a missing symbol. Swift Package Manager needs the linkage stated exactly.`,
      `Add a Package.swift to ${packageName} declaring the module's target with \`linkerSettings: [.linkedFramework("Photos"), .linkedLibrary("sqlite3")]\` — the plugin mirrors those verbatim. Or add an spm.config.json, so the Expo prebuild pipeline builds the module into an XCFramework instead. packages/expo-constants shows the shape of a checked-in Package.swift, though it declares no linkage of its own; packages/expo-sensors is a worked spm.config.json.`,
      remedy.patchPackage(packageName),
    ],
    moduleRoot
  );
}

/**
 * Some of the module's pods resolved to prebuilt frameworks and the rest did not.
 * Both source routes build the module whole, so emitting it would link the
 * prebuilt pods twice — once as frameworks, once from source.
 */
function renderPartiallyPrecompiled({
  podName,
  packageName,
  moduleRoot,
  precompiledSiblings,
  precompiledProducts,
  artifactDirs,
  prebuildProduct,
}) {
  const siblings = precompiledSiblings.join(', ');
  const one = precompiledSiblings.length === 1;
  const artifacts = precompiledProducts
    .map((product) => `${product}.xcframework or ${product}.tar.gz`)
    .join(', ');
  const sourceOnly = prebuildProduct?.sourceOnly === true;
  const productStep =
    prebuildProduct == null
      ? `add a product for ${podName} to ${packageName}'s spm.config.json, then build it`
      : `build ${podName} too — ${packageName}'s spm.config.json already declares "${prebuildProduct.name}"`;
  const precompile = [
    `To precompile all of them, ${productStep}. In the Expo repository, from its root, run this — omit --flavor so both Debug and Release are built, since the plugin declares an immutable pair and rejects a half-built one:`,
    `    node tools/bin/expotools.js prebuild ${packageName}`,
    `   Then re-run \`${spmUpdateCommand()}\`.`,
  ];
  const remedies = [
    ...(sourceOnly ? [] : [precompile]),
    [
      `To build it from source instead, delete the prebuilt ${siblings} artifacts — ${artifacts}, under debug/xcframeworks and release/xcframeworks — from each directory below, then re-run \`${spmUpdateCommand()}\`. The plugin searches them in this order and uses the first one that has an artifact, so one left behind anywhere is picked up again:`,
      ...artifactDirs.map((dir) => `    ${dir}`),
    ],
    [remedy.exclude(packageName)],
  ];
  return renderBlock(
    `error: Expo module "${packageName}" (pod ${podName}) has no prebuilt XCFramework, but its sibling ${one ? 'pod' : 'pods'} ${siblings} ${one ? 'does' : 'do'}, so the module cannot be built with Swift Package Manager.`,
    [
      `The plugin links ${siblings} as ${one ? 'a precompiled framework' : 'precompiled frameworks'}. It can build ${packageName} from source only as a whole module, every pod at once, so building ${podName} from source would link ${siblings} twice: once as ${one ? 'a framework' : 'frameworks'} and once from source.`,
      sourceOnly
        ? `${packageName}'s spm.config.json marks ${podName} as sourceOnly, so it never gets an XCFramework and the module cannot be precompiled as a whole:`
        : `A module must be precompiled for all of its pods or for none of them:`,
      ...remedies.flatMap(([first, ...rest], i) => [`${i + 1}. ${first}`, ...rest]),
    ],
    moduleRoot
  );
}

/**
 * Why CocoaPods links a companion for this app, and the app-side switch that stops it,
 * where one exists. The keys are read in `autolinkConditionMet`'s order.
 */
function companionCondition({ podName, npmPackage, podfileProperty, disabledValue, equals } = {}) {
  if (podName != null) return { because: `the app has the ${podName} pod` };
  if (npmPackage != null) return { because: `the app depends on ${npmPackage}` };
  if (podfileProperty != null) {
    if (equals != null) {
      return {
        because: `the Podfile property "${podfileProperty}" is "${equals}"`,
        turnOff: `remove "${podfileProperty}" from ios/Podfile.properties.json, or set it to a value other than "${equals}"`,
      };
    }
    return disabledValue != null
      ? {
          because: `the Podfile property "${podfileProperty}" is not "${disabledValue}"`,
          turnOff: `set "${podfileProperty}" to "${disabledValue}" in ios/Podfile.properties.json`,
        }
      : {
          because: `the Podfile property "${podfileProperty}" is set`,
          turnOff: `remove "${podfileProperty}" from ios/Podfile.properties.json`,
        };
  }
  return { because: 'its autolinkWhen condition is met' };
}

const linkedAsPhrase = (precompiled) =>
  precompiled ? 'as a precompiled XCFramework' : 'from source without a checked-in Package.swift';

/**
 * A gated pod is refused whether or not the condition is met: a link that never
 * consults the condition is only right by coincidence, and the coincidence changes
 * with the app's configuration. A companion (`linkedThrough`) is refused only where
 * its module leaves it out while a Podfile property the app can switch off links it.
 */
function renderUncheckedAutolinkCondition({
  podName,
  packageName,
  moduleRoot,
  productName,
  precompiled,
  linkedThrough,
  autolinkWhen,
}) {
  const linkedAs = linkedAsPhrase(precompiled);
  if (linkedThrough != null) {
    const { because, turnOff } = companionCondition(autolinkWhen);
    return renderBlock(
      `error: Expo module "${packageName}" links its pod ${linkedThrough} ${linkedAs}, so its product "${productName}" would be left out of the app.`,
      [
        `CocoaPods links "${productName}" because ${because}. Swift Package Manager cannot link "${productName}" yet, so the sync stops instead of building the app without it.`,
        `If the app does not need "${productName}", ${turnOff}. If ios/ is generated by npx expo prebuild, set the matching option in the module's config plugin instead.`,
        `If the app needs "${productName}", report it at https://github.com/expo/expo/issues and include this error.`,
      ],
      moduleRoot
    );
  }
  return renderBlock(
    `error: Expo module "${packageName}" declares an autolinkWhen condition for its product "${productName}" (pod ${podName}), but the product would be linked ${linkedAs}.`,
    [
      `The Swift Package Manager plugin checks autolinkWhen only for packages that ship a checked-in Package.swift. Linking "${productName}" any other way would ignore its condition, so the sync stops instead.`,
      `Ship a checked-in Package.swift for ${packageName}, so the condition decides whether "${productName}" is linked. Or remove the ${podName} podspec from \`apple.podspecPath\` in ${packageName}'s expo-module.config.json, so the product is never linked this way. If "${productName}" should always be linked, drop its autolinkWhen from spm.config.json instead.`,
    ],
    moduleRoot
  );
}

function renderCoreUnavailable({ pods }) {
  return [
    `error: ExpoModulesCore has no prebuilt Debug and Release xcframework, so all ${pods.length} source-built Expo ${pods.length === 1 ? 'module' : 'modules'} were skipped.`,
    `  Every Expo source module compiles against the ExpoModulesCore framework interface tree; without both flavors the plugin cannot emit any of them.`,
    `  In the Expo repository, from its root, build the precompiled core once per flavor (the flavor name is case-sensitive):`,
    `      node tools/bin/expotools.js prebuild -f Debug expo-modules-core expo-modules-jsi`,
    `      node tools/bin/expotools.js prebuild -f Release expo-modules-core expo-modules-jsi`,
    `  Skipped: ${pods.join(', ')}`,
  ].join('\n');
}

function renderDuplicatePodName({ podName, copies }) {
  const others = copies.slice(1).map((copy) => copy.packageName);
  return [
    `error: The pod ${podName} is declared by ${copies.length} different packages, so none of them was linked:`,
    ...copies.map(({ packageName, moduleRoot }) => `      "${packageName}" at ${moduleRoot}`),
    `  Swift Package Manager, like CocoaPods, links a pod name only once, and these are separate copies of it — different packages in different directories — so which one the app got would depend on the order they were found in.`,
    `  Keep one of them: remove the others from your app, or exclude them in your app's package.json: ${excludeSnippet(...others)} — their native modules will then be unavailable at runtime.`,
  ].join('\n');
}

/**
 * Every reason the plugin refuses a pod, most specific first: a pod refused for
 * several is reported for the first of them. `count` is how many modules one
 * refusal stands for.
 */
const REFUSALS = new Map(
  [
    ['duplicate-pod-name', { render: renderDuplicatePodName }],
    ['build-from-source-unsupported', { render: renderBuildFromSourceUnsupported }],
    ['build-from-source-fallback-incomplete', { render: renderBuildFromSourceFallbackIncomplete }],
    ['partially-precompiled', { render: renderPartiallyPrecompiled }],
    ['unavailable-expo-dependency', { render: renderUnavailableExpoDependency }],
    ['expo-dependency-cycle', { render: renderExpoDependencyCycle }],
    ['prebuild-available', { render: renderPrebuildAvailable }],
    ['needs-manifest-for-linkage', { render: renderNeedsManifestForLinkage }],
    ['unsupported-target-dependency', { render: renderUnsupportedTargetDependency }],
    ['unsupported-package-dependency', { render: renderUnsupportedPackageDependency }],
    ['unresolvable-target-path', { render: renderUnresolvableTargetPath }],
    ['not-exported-by-manifest', { render: renderNotExportedByManifest }],
    ['companion-not-exported-by-manifest', { render: renderCompanionNotExportedByManifest }],
    ['no-apple-sources', { render: renderNoAppleSources }],
    ['mixed-no-manifest', { render: renderMixedNoManifest }],
    ['unchecked-autolink-condition', { render: renderUncheckedAutolinkCondition }],
    ['core-unavailable', { render: renderCoreUnavailable, count: ({ pods }) => pods.length }],
  ].map(([reason, refusal], priority) => [reason, { priority, count: () => 1, ...refusal }])
);

/** The full report: one `error:`-prefixed block per entry. Pure. */
function renderUnsupportedReport(entries) {
  return entries.map((entry) => REFUSALS.get(entry.reason).render(entry)).join('\n\n');
}

/**
 * Non-fatal counterpart: modules that DO get emitted but depend on pods with no
 * SwiftPM counterpart. They compile until they reach the missing dependency, so
 * this is a warning that explains the compile error before it happens.
 */
function renderUnmappedDependencyWarning(entries) {
  if (!entries.length) return '';
  return entries
    .map(({ packageName, podName, pods }) =>
      [
        `warning: Expo module "${packageName}" (pod ${podName}) depends on ${pods.length} CocoaPods ${pods.length === 1 ? 'dependency' : 'dependencies'} with no Swift Package Manager counterpart: ${pods.join(', ')}.`,
        `  The module is in the build graph, but any source that uses one of those will fail to compile.`,
        `  Each dependency needs a SwiftPM package (or an xcframework) the module can declare. Until then, exclude "${packageName}" in your app's package.json: ${excludeSnippet(packageName)}.`,
      ].join('\n')
    )
    .join('\n\n');
}

/**
 * Gated companions left out where CocoaPods would link them. Their condition names a
 * pod or an npm package the app installs for its own reasons, so failing the sync
 * would block the app over a feature it may not use. An entry's `skipReason`, when set, says
 * why the plugin could not generate the companion's package.
 */
function renderLeftOutCompanionWarning(entries) {
  return entries
    .map(
      ({
        packageName,
        moduleRoot,
        productName,
        precompiled,
        linkedThrough,
        autolinkWhen,
        skipReason,
      }) =>
        renderBlock(
          `warning: Expo module "${packageName}" links its pod ${linkedThrough} ${linkedAsPhrase(precompiled)}, so its product "${productName}" is left out of the app.`,
          [
            `CocoaPods links "${productName}" because ${companionCondition(autolinkWhen).because}. The sync continues without it, so the feature "${productName}" provides is unavailable at runtime.`,
            ...(skipReason != null
              ? [
                  `The plugin could not generate a package for "${productName}": ${skipReason}`,
                  `If the app needs "${productName}", build the app with CocoaPods.`,
                ]
              : [
                  `Swift Package Manager links "${productName}" only when ${packageName} is built from a checked-in Package.swift that exports it as a \`.library(name: "${productName}", …)\` product. Otherwise, if the app needs "${productName}", build the app with CocoaPods.`,
                ]),
          ],
          moduleRoot
        )
    )
    .join('\n\n');
}

/**
 * Modules that ARE emitted but set linker flags in their podspec xcconfig. Swift
 * autolinks what its sources import, so these are usually redundant; when one is not,
 * the link error is what points here.
 */
function renderXcconfigLinkerWarning(entries) {
  if (!entries.length) return '';
  return entries
    .map(({ packageName, podName, file, line, snippet }) =>
      [
        `warning: Expo module "${packageName}" (pod ${podName}) sets linker flags in its podspec xcconfig, which the Swift Package Manager plugin does not read:`,
        `      ${file}:${line}: ${snippet}`,
        `  The module is built anyway — Swift links the system frameworks and the C++ runtime its sources import, so these flags are usually redundant outside CocoaPods.`,
        `  If it fails to link, declare what is missing in a Package.swift for the module — \`linkerSettings: [.linkedLibrary("c++"), .linkedFramework("Photos")]\` — which the plugin mirrors verbatim.`,
      ].join('\n')
    )
    .join('\n\n');
}

/** The sync does not fail, so this warning is the only place the mismatch shows. */
function renderRootConflictWarning(entries) {
  if (!entries.length) return '';
  return entries
    .map(({ packageName, moduleRoot, autolinkedRoot }) =>
      [
        `warning: Expo module "${packageName}" is installed twice, so its native code and your JavaScript can come from different copies of the package:`,
        `      built by this plugin: ${moduleRoot}`,
        `      imported by your app: ${autolinkedRoot}`,
        `  Both are real directories, not one directory reached through a symlink, so the copies can be different versions. The plugin builds the first one; your app's JavaScript imports the second. When the two disagree it usually surfaces at runtime, as a missing method or "Cannot find native module" — and two copies of different versions can fail the build instead.`,
        `  Run \`npm ls ${packageName}\` (or \`yarn why\` / \`pnpm why\`) to find what pulls in the second copy, deduplicate it with \`npm dedupe\` (or \`yarn dedupe\` / \`pnpm dedupe\`), then re-run \`${spmUpdateCommand()}\`.`,
      ].join('\n')
    )
    .join('\n\n');
}

/**
 * Packages a source module still declares after the products a precompiled framework
 * provides were left out. Whether a kept product depends on a provided one inside the
 * package is invisible to the plugin, so this warns rather than fails.
 */
function renderPartlyProvidedPackageWarning(entries) {
  if (!entries.length) return '';
  const quoted = (names, separator = ', ') => names.map((name) => `"${name}"`).join(separator);
  return entries
    .map((entry) => {
      const { packageName, moduleRoot, url, providedProducts, keptProducts, keptPackages } = entry;
      const provided = quoted(providedProducts);
      const one = providedProducts.length === 1;
      const fix = (used) =>
        `If it does, stop using ${used} in "${packageName}", or build the Expo module that links the precompiled ${provided} from source too, so both use one copy of the package.`;
      if (url == null) {
        const packages = keptPackages.join(', ');
        const source = keptPackages.length === 1 ? packages : `one of ${packages}`;
        return renderBlock(
          `warning: Expo module "${packageName}" names ${provided} without a package, and ${one ? 'it comes' : 'they come'} from a precompiled framework.`,
          [
            `Swift Package Manager may still build ${one ? 'it' : 'them'} from ${source}, which the module still declares, and the app would then link a second copy.`,
            fix(packages),
          ],
          moduleRoot
        );
      }
      const unattributedNames = entry.unattributedNames ?? [];
      const users = [...new Set([...keptProducts, ...unattributedNames])];
      const kept = keptProducts.length ? ` for ${quoted(keptProducts)}` : '';
      return renderBlock(
        `warning: Expo module "${packageName}" still declares ${url}${kept}, while ${provided} ${one ? 'comes' : 'come'} from a precompiled framework.`,
        [
          ...(unattributedNames.length
            ? [
                `The module ${kept ? 'also ' : ''}names ${quoted(unattributedNames)} without a package, which may come from it.`,
              ]
            : []),
          `If ${quoted(users, ' or ')} depends on ${provided} inside that package, Swift Package Manager builds a second copy of ${one ? 'it' : 'them'} from source, and the app links both.`,
          fix(quoted(users, ' or ')),
        ],
        moduleRoot
      );
    })
    .join('\n\n');
}

// CocoaPods accepts only one ref; a pod carrying two is named by the most specific.
const GIT_REFS = ['commit', 'tag', 'branch'];

// A git pod is named by its ref, not a version; a local path pod by neither.
function extraPodOrigin(pod) {
  const versioned = (origin) =>
    pod.version != null ? `${origin}, version ${pod.version}` : origin;
  if (pod.path != null) return `local path: ${pod.path}`;
  if (pod.git != null) {
    const ref = GIT_REFS.find((key) => pod[key] != null);
    return ref != null ? `git: ${pod.git}, ${ref} ${pod[ref]}` : versioned(`git: ${pod.git}`);
  }
  if (pod.podspec != null) return versioned(`podspec: ${pod.podspec}`);
  if (pod.source != null) return versioned(`spec repo: ${pod.source}`);
  return versioned('published pod');
}

function renderExtraPodsWarning(pods) {
  if (!pods.length) return '';
  const one = pods.length === 1;
  return [
    `warning: This app declares ${pods.length} extra CocoaPods ${one ? 'dependency' : 'dependencies'}, and the Swift Package Manager plugin does not install ${one ? 'it' : 'them'}:`,
    ...pods.map((pod) => `      ${pod.name} (${extraPodOrigin(pod)})`),
    `  ${one ? 'It comes' : 'They come'} from \`extraPods\` in your app config, which expo-build-properties writes into ios/Podfile.properties.json. The plugin reads that file — that is how ${one ? 'the pod is' : 'these pods are'} named here — but it contributes no CocoaPods dependency to the Swift Package Manager graph, whatever ${one ? 'it is' : 'they are'} installed from.`,
    `  Native code that imports ${one ? 'it' : 'one of them'} fails to compile or link. Code that reaches a pod at runtime instead — a class looked up by name, an Objective-C category, a bundled resource — builds and then fails on device, so a pod nothing imports is not necessarily unused.`,
    `  To link the same code with Swift Package Manager, add the Swift package that provides it to \`ios.swiftPackages\` in the expo-build-properties config plugin and drop the \`extraPods\` entry. Or keep this app on CocoaPods.`,
  ].join('\n');
}

/** expo-build-properties always writes this key, as `"[]"` when nothing is listed. */
function isForceStaticLinkingSet(value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  try {
    const parsed = JSON.parse(value);
    return !Array.isArray(parsed) || parsed.length > 0;
  } catch {
    return true;
  }
}

// The exact block expo-brownfield writes (getTargetNameLines in its podfile.ts). The React Native
// template's test target also uses `inherit! :complete`, but with a comment line before `end`.
const BROWNFIELD_TARGET_BLOCK =
  /^[ \t]*target[ \t]+['"][^'"\n]+['"][ \t]+do[ \t]*\r?\n[ \t]*inherit! :complete[ \t]*\r?\n[ \t]*end\b/m;

/**
 * Settings the app has set that only the CocoaPods install reads, one display line each.
 *
 * @param podfileContents the app's Podfile text, or null when there is none.
 * @param autolinkingFlags the `expo.autolinking` flags from package.json, if any.
 */
function collectPodfileOnlySettings({ podfileProperties, env, podfileContents, autolinkingFlags }) {
  const settings = [];
  const fromProperties = '(ios/Podfile.properties.json)';
  const useFrameworks = podfileProperties['ios.useFrameworks'];
  if (typeof useFrameworks === 'string' && useFrameworks.length > 0) {
    settings.push(`ios.useFrameworks = ${JSON.stringify(useFrameworks)} ${fromProperties}`);
  }
  const forceStaticLinking = podfileProperties['ios.forceStaticLinking'];
  if (isForceStaticLinkingSet(forceStaticLinking)) {
    settings.push(`ios.forceStaticLinking = ${forceStaticLinking} ${fromProperties}`);
  }
  if (podfileProperties['ios.buildReactNativeFromSource'] === 'true') {
    settings.push(`ios.buildReactNativeFromSource = "true" ${fromProperties}`);
  }
  if (env.USE_FRAMEWORKS) {
    settings.push(`USE_FRAMEWORKS = ${JSON.stringify(env.USE_FRAMEWORKS)} (environment variable)`);
  }
  if (podfileContents != null) {
    if (
      BROWNFIELD_TARGET_BLOCK.test(podfileContents) ||
      podfileContents.includes('ExpoBrownfield::Mangle.run!')
    ) {
      settings.push('brownfield framework target (ios/Podfile, added by expo-brownfield)');
    }
    if (podfileContents.includes('# @generated begin react-native-maps')) {
      settings.push('react-native-google-maps pod (ios/Podfile, added for react-native-maps)');
    }
  }
  const jsEngine = podfileProperties['expo.jsEngine'];
  if (typeof jsEngine === 'string' && jsEngine.length > 0 && jsEngine !== 'hermes') {
    settings.push(`expo.jsEngine = ${JSON.stringify(jsEngine)} ${fromProperties}`);
  }
  // The Podfile lets USE_CCACHE override apple.ccacheEnabled whenever the variable is set.
  if (env.USE_CCACHE !== undefined) {
    if (env.USE_CCACHE === '1') {
      settings.push('USE_CCACHE = "1" (environment variable)');
    }
  } else if (podfileProperties['apple.ccacheEnabled'] === 'true') {
    settings.push(`apple.ccacheEnabled = "true" ${fromProperties}`);
  }
  if (env.EXPO_USE_COMMUNITY_AUTOLINKING === '1') {
    settings.push('EXPO_USE_COMMUNITY_AUTOLINKING = "1" (environment variable)');
  }
  if (isRubyTruthyInteger(env.EXPO_USE_SOURCE)) {
    settings.push(
      `EXPO_USE_SOURCE = ${JSON.stringify(env.EXPO_USE_SOURCE)} (environment variable)`
    );
  }
  if (podfileProperties['expo.updates.useThirdPartySQLitePod'] === 'true') {
    settings.push(`expo.updates.useThirdPartySQLitePod = "true" ${fromProperties}`);
  }
  if (autolinkingFlags != null && Object.keys(autolinkingFlags).length > 0) {
    settings.push(`expo.autolinking flags = ${JSON.stringify(autolinkingFlags)} (package.json)`);
  }
  // ExpoImage.podspec lets expo-image.enable-libdav1d override the variable.
  const enableLibdav1dProperty = podfileProperties['expo-image.enable-libdav1d'];
  const enableLibdav1dVariable = env.EXPO_IMAGE_ENABLE_LIBDAV1D;
  if (enableLibdav1dProperty === 'true') {
    settings.push(`expo-image.enable-libdav1d = "true" ${fromProperties}`);
  } else if (
    enableLibdav1dProperty == null &&
    (enableLibdav1dVariable === '1' || enableLibdav1dVariable === 'true')
  ) {
    settings.push(
      `EXPO_IMAGE_ENABLE_LIBDAV1D = ${JSON.stringify(enableLibdav1dVariable)} (environment variable)`
    );
  }
  return settings;
}

/** Mirrors Ruby's `value.to_i != 0`, which reads only a leading integer. */
function isRubyTruthyInteger(value) {
  const leadingInteger = typeof value === 'string' ? value.match(/^\s*[+-]?\d+/) : null;
  return leadingInteger != null && parseInt(leadingInteger[0], 10) !== 0;
}

function renderPodfileOnlySettingsWarning(settings) {
  if (!settings.length) return '';
  const one = settings.length === 1;
  const pronoun = one ? 'it' : 'them';
  return [
    `warning: This app sets ${settings.length} CocoaPods-only ${one ? 'setting' : 'settings'}. ${one ? 'It has' : 'They have'} no effect when the app builds with Swift Package Manager:`,
    ...settings.map((setting) => `      ${setting}`),
    `  Only the CocoaPods install reads ${pronoun}. Remove ${pronoun}, or keep this app on CocoaPods if you need ${pronoun}.`,
  ].join('\n');
}

const FIX_APP_SWIFT_PACKAGES = `Fix the entry in \`ios.swiftPackages\` of the expo-build-properties config plugin and run \`npx expo prebuild\`, or fix the \`${APP_SWIFT_PACKAGES_PROPERTY}\` value in ios/Podfile.properties.json directly.`;

/** @param reason why the value is unusable, such as "entry 2 lists no `products`". */
function invalidAppSwiftPackagesError(propertiesPath, reason, options) {
  return pluginError(
    {
      what: `The \`${APP_SWIFT_PACKAGES_PROPERTY}\` value in ${propertiesPath} could not be read as a list of Swift packages: ${reason}.`,
      why: 'The plugin links these packages into the app, so it stops rather than build the app without them.',
      how: `Each entry needs a \`url\`, an exact \`version\` such as "1.2.3", and a non-empty \`products\` list, and nothing else. ${FIX_APP_SWIFT_PACKAGES} ${rerunSpmUpdate()}`,
    },
    options
  );
}

/**
 * @param pkg the app's package, with the `identity` Swift Package Manager resolves its URL to.
 * @param owner the package that already has that identity as its identity or, when `by` is
 *   `'name'`, as its declared name, with that `name` and its `location`, a URL or path, when known.
 *   Its `kind` is `'react-native-package'` for React Native's own package by name or URL,
 *   `'react-native-declared'` for another package or package folder React Native declares,
 *   `'expo'` for one the Expo modules use, `'patched'` for the patched copy of a package that the
 *   Expo module `packageName` uses, or `'app'` for an earlier entry of the same property.
 *   `xcframeworks` marks the package of React Native's xcframeworks.
 */
function appSwiftPackageCollisionError({ url, identity }, owner) {
  const useFork =
    'Use a fork or mirror of the package whose repository name differs, or remove the entry.';
  const step = {
    'react-native-package':
      "Remove the entry and use the products React Native's package already provides, or use a fork or mirror whose repository name differs.",
    'react-native-declared': useFork,
    expo: useFork,
    patched: useFork,
    app: 'If both entries name one repository, merge them into one entry that lists every product. Otherwise the two packages need distinct identities: use a fork or mirror of one of them whose repository name differs.',
  }[owner.kind];
  return pluginError({
    what: `The Swift package ${url} in \`${APP_SWIFT_PACKAGES_PROPERTY}\` cannot be linked because it has the identity "${identity}", the same as ${identityOwner(owner)}.`,
    why: identityCollisionReason(owner),
    how: `${step} ${FIX_APP_SWIFT_PACKAGES} ${rerunSpmUpdate()}`,
  });
}

/**
 * @param copy the patched copy, with its `identity`, the `url` it was cloned from, and the
 *   `packageName` of the Expo module whose spm.config.json patches it.
 * @param owner the package that already has that identity, as for `appSwiftPackageCollisionError`;
 *   never an app or patched package.
 */
function patchedSwiftPackageCollisionError({ identity, url, packageName }, owner) {
  return pluginError({
    what: `The patched copy of ${url} that the Expo module "${packageName}" uses cannot be linked because it has the identity "${identity}", the same as ${identityOwner(owner)}.`,
    why: identityCollisionReason(owner),
    how: `Remove ${packageName} or the package that has the same identity from your app, or report it to the maintainers of ${packageName}: their spm.config.json patches the package, so they can make it use a fork or mirror whose repository name differs. ${rerunSpmUpdate()}`,
  });
}

/** The phrase that names the package `owner` describes and what of it the identity matches. */
function identityOwner({ kind, by, name, location, xcframeworks, packageName }) {
  const named = name != null ? ` "${name}"` : '';
  const at = location != null ? ` at ${location}` : '';
  const holder = xcframeworks
    ? `React Native's xcframework package${named}${at}`
    : {
        'react-native-package': `React Native's own package${named}${at}`,
        'react-native-declared': `the package${named} that React Native declares${at}`,
        expo: `the package${named} that the Expo modules use${at}`,
        patched: `the patched copy${named} of ${location} that the Expo module "${packageName}" uses`,
        app: `${location}, another entry in \`${APP_SWIFT_PACKAGES_PROPERTY}\``,
      }[kind];
  return `the ${by === 'name' ? 'declared name' : 'identity'} of ${holder}`;
}

function identityCollisionReason({ by }) {
  return by === 'name'
    ? 'Swift Package Manager looks up the package of each linked product by the declared name of the package, or by its identity when it has no declared name, and ignores case. It could look for the products of one package in the other.'
    : 'Swift Package Manager names a package by its identity: the last component of its URL, or the folder name of a local package, without ".git" and in lowercase. It resolves one identity to one package, so the app would link only one of the two.';
}

/**
 * Modules a buildFromSource pattern matched that are linked precompiled, because Swift
 * Package Manager cannot build them from source.
 *
 * @param fallbacks the match per module, with its `podName` and `packageName`: `entry` the
 *   pattern, or `fromSetting` when only the precompiled-modules setting matched the module.
 */
function renderBuildFromSourceFallbackWarning(fallbacks) {
  const isFromSetting = (f) => f.fromSetting != null;
  return [
    renderPatternFallbacks(fallbacks.filter((f) => !isFromSetting(f))),
    renderSettingFallbacks(fallbacks.filter(isFromSetting)),
  ]
    .filter(Boolean)
    .join('\n');
}

const SEE_SOURCE_BUILD_BLOCKER = `To see what blocks a module's source build, list it by its exact pod or npm package name in ${BUILD_FROM_SOURCE_OPTION}: the sync then fails and names the cause.`;

function renderSettingFallbacks(fallbacks) {
  if (!fallbacks.length) return '';
  const one = fallbacks.length === 1;
  const modules = fallbacks
    .map(({ podName, packageName }) => `${podName} (${packageName})`)
    .join(', ');
  return [
    `warning: Swift Package Manager cannot build ${fallbacks.length} Expo ${one ? 'module' : 'modules'} from source, so ${one ? 'it is' : 'they are'} linked precompiled though ${PRECOMPILED_MODULES_OFF[fallbacks[0].fromSetting]}: ${modules}.`,
    SEE_SOURCE_BUILD_BLOCKER,
  ].join(' ');
}

function renderPatternFallbacks(fallbacks) {
  if (!fallbacks.length) return '';
  const one = fallbacks.length === 1;
  const them = one ? 'it' : 'them';
  const entries = [...new Set(fallbacks.map((f) => f.entry))];
  const modules = fallbacks
    .map(({ podName, packageName, entry }) => `${podName} (${packageName}, matched by "${entry}")`)
    .join(', ');
  return [
    `warning: buildFromSource matches ${fallbacks.length} Expo ${one ? 'module' : 'modules'} that Swift Package Manager cannot build from source, so ${one ? 'it is' : 'they are'} linked precompiled instead: ${modules}.`,
    'A buildFromSource pattern links a module precompiled when Swift Package Manager cannot build that module from source; an entry that names a module exactly fails the sync instead.',
    SEE_SOURCE_BUILD_BLOCKER,
    `To keep ${them} precompiled without this warning, narrow ${entries.map((e) => `"${e}"`).join(', ')} so that no entry matches ${one ? 'this module' : 'these modules'}. ${rerunSpmUpdate()}`,
  ].join(' ');
}

/** Print the report and return the error to throw, or null when nothing is uncovered. */
function reportUnsupported(entries) {
  if (!entries.length) return null;
  console.error(renderUnsupportedReport(entries));
  return new UnsupportedModulesError(entries);
}

module.exports = {
  createDiagnostics,
  duplicateSpmPackageError,
  gatedPackageInManifestError,
  immediateDiagnostics,
  isPluginError,
  pluginError,
  stopBuild,
  sharedVariantPackageError,
  spmPackageSwitchError,
  BUILD_FROM_SOURCE_OPTION,
  rerunSpmUpdate,
  UnsupportedModulesError,
  COVERED_POD_PREFIXES,
  UNMAPPED_POD_ALLOWLIST,
  classifyUnsupported,
  unmappedPodDependencies,
  collectDuplicatePods,
  collectRootConflicts,
  realPathOrSelf,
  renderUnsupportedReport,
  renderUnmappedDependencyWarning,
  renderLeftOutCompanionWarning,
  renderXcconfigLinkerWarning,
  renderRootConflictWarning,
  renderPartlyProvidedPackageWarning,
  renderExtraPodsWarning,
  collectPodfileOnlySettings,
  renderPodfileOnlySettingsWarning,
  renderBuildFromSourceFallbackWarning,
  reportUnsupported,
  invalidAppSwiftPackagesError,
  appSwiftPackageCollisionError,
  patchedSwiftPackageCollisionError,
  USE_PRECOMPILED_MODULES_PROPERTY,
  APP_SWIFT_PACKAGES_PROPERTY,
};
