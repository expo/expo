import spawnAsync from '@expo/spawn-async';
import fs from 'fs-extra';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { getPackagesDir } from '../Directories';
import logger from '../Logger';
import { isExternalPackage, type SPMPackageSource } from './ExternalPackage';
import type {
  SPMPackageDependencyConfig,
  SPMProduct,
  ObjcTarget,
  SwiftTarget,
  CppTarget,
} from './SPMConfig.types';
import { derivePackageNameFromUrl, normalizeGitUrl } from './SPMGitUrl';
import { parseLinkedFrameworks, swiftPMPackageName } from './SPMIdentifier';
import type { ResolvedTarget } from './SPMPackage.types';

export interface CheckedInResolvedTarget extends ResolvedTarget {
  sourceRoot: string;
  sources: string[];
  exclude: string[];
  productMember: boolean;
}

export function isCheckedInResolvedTarget(
  target: ResolvedTarget
): target is CheckedInResolvedTarget {
  return 'sourceRoot' in target && Array.isArray((target as CheckedInResolvedTarget).sources);
}

type DumpedDependency = {
  byName?: [string, unknown?];
  target?: [string, unknown?];
  product?: [name: string, packageName: string, moduleAliases: unknown, condition: unknown];
};

type DumpedResource = { path: string; rule: Record<string, unknown> };
type DumpedTarget = {
  name: string;
  type: string;
  path?: string;
  exclude?: string[];
  sources?: string[];
  resources?: DumpedResource[];
  publicHeadersPath?: string;
  dependencies?: DumpedDependency[];
};
type DumpedManifest = {
  name: string;
  dependencies?: unknown[];
  products?: { name: string; type: Record<string, unknown>; targets?: string[] }[];
  targets?: DumpedTarget[];
};

const SOURCE_EXTENSIONS = /\.(swift|m|mm|c|cc|cpp|cxx|s)$/i;
const CPP_EXTENSIONS = /\.(mm|cc|cpp|cxx)$/i;
const PREDEFINED_SOURCE_DIRS = ['Sources', 'Source', 'src', 'srcs'];
const DEFAULT_PUBLIC_HEADERS_PATH = 'src/include';

/**
 * Whether `packagePath` is a first-party package directory: one level under the repository
 * `packages/` directory, or two when the first level is an `@scope` directory. Both paths must
 * already be canonical, because the comparison is case-sensitive.
 */
export function isFirstPartyPackagePath(packagesRoot: string, packagePath: string): boolean {
  const relative = path.relative(packagesRoot, packagePath);
  if (relative === '' || path.isAbsolute(relative)) return false;
  const parts = relative.split(path.sep);
  if (parts.some((part) => part === '..' || part === 'node_modules')) return false;
  return parts.length === 1 || (parts.length === 2 && parts[0].startsWith('@'));
}

/** `fs.realpathSync` keeps the casing it is given, so it cannot tell `packages` apart from
 * `PACKAGES`. Its `native` form calls the OS `realpath`, which returns the real on-disk spelling
 * of every component, and containment can then compare case-sensitively on any volume. A path
 * that does not resolve is not a first-party package, so it canonicalizes to null. */
function canonicalize(directory: string, role: string): string | null {
  try {
    return fs.realpathSync.native(directory);
  } catch (error: unknown) {
    const reason =
      (error instanceof Error ? (error as NodeJS.ErrnoException).code : null) ?? String(error);
    logger.debug(
      `Not using a checked-in Package.swift: ${role} ${directory} did not resolve (${reason}). Check that the path exists and is readable.`
    );
    return null;
  }
}

const warnedContainmentFallbacks = new Set<string>();

/**
 * The canonical directory of `pkg` when it is a first-party package carrying a checked-in
 * `Package.swift`, and null when it is not. Callers must read the manifest from the returned path:
 * a package path can name one directory lexically and another once its symlinks are resolved, so
 * only reusing this one result keeps the directory that was validated and the directory that is
 * consumed the same directory.
 *
 * The guarantee is scoped to a filesystem that stays unchanged for the duration of the call, which
 * is what a build tool reading a repository checkout can assume.
 */
export function resolveCheckedInManifestRoot(pkg: SPMPackageSource): string | null {
  if (isExternalPackage(pkg)) return null;
  const packagePath = canonicalize(pkg.path, 'the package directory');
  if (packagePath == null) return null;
  if (!fs.existsSync(path.join(packagePath, 'Package.swift'))) return null;
  // Defends the packages root against dependency trees nested inside it, such as
  // packages/expo-camera/node_modules/evil: such a directory really is under the root, and npm
  // always spells it `node_modules`, so an exact comparison on a canonical path answers it. A
  // packages root redirected elsewhere moves the anchor instead, and no spelling comparison here
  // can re-establish an anchor that has been redefined.
  if (packagePath.split(path.sep).includes('node_modules')) return null;
  const packagesRoot = canonicalize(getPackagesDir(), 'the repository packages directory');
  if (packagesRoot == null) return null;
  if (!isFirstPartyPackagePath(packagesRoot, packagePath)) {
    // Every stage of a build resolves the root again, and one warning per package is enough.
    if (!warnedContainmentFallbacks.has(packagePath)) {
      warnedContainmentFallbacks.add(packagePath);
      logger.warn(
        `Not using the checked-in Package.swift in ${packagePath}: it is not a package directory under ${packagesRoot}, so the package is built from a manifest generated from spm.config.json instead. Check that EXPO_ROOT_DIR names this checkout, and that the package is one directory under ${packagesRoot}, or two under an @scope directory.`
      );
    }
    return null;
  }
  return packagePath;
}

const dumpedManifests = new Map<string, { stamp: string; result: Promise<DumpedManifest> }>();

async function dumpManifest(root: string): Promise<DumpedManifest> {
  root = path.resolve(root);
  const stat = await fs.stat(path.join(root, 'Package.swift'));
  const stamp = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  const cached = dumpedManifests.get(root);
  if (cached?.stamp === stamp) return cached.result;
  const result = (async () => {
    const moduleCache = path.join(os.tmpdir(), 'expo-swiftpm-module-cache');
    await fs.ensureDir(moduleCache);
    const { stdout } = await spawnAsync(
      'swift',
      ['package', '--disable-sandbox', 'dump-package', '--package-path', root],
      {
        cwd: root,
        env: {
          ...process.env,
          CLANG_MODULE_CACHE_PATH: moduleCache,
          SWIFTPM_MODULECACHE_OVERRIDE: moduleCache,
        },
      }
    );
    return JSON.parse(stdout) as DumpedManifest;
  })();
  dumpedManifests.set(root, { stamp, result });
  try {
    return await result;
  } catch (error) {
    if (dumpedManifests.get(root)?.result === result) dumpedManifests.delete(root);
    throw error;
  }
}

function manifestError(product: string, target: string, what: string, how: string): Error {
  return new Error(
    `Cannot use the checked-in Package.swift for product "${product}", target "${target}": ${what} ${how}`
  );
}

/**
 * A manifest built directly in an app reaches Expo and React Native headers through local
 * packages that autolinking writes next to its `direct/` symlink, so their `.package(path:)`
 * locations do not resolve from the package directory. et prebuild already provides the same
 * modules as spm.config.json dependencies, so each stand-in product becomes a by-name dependency
 * on that config name, which the reachability check then requires the config to declare.
 * Keyed by package identity, then product name.
 */
export const DIRECT_BUILD_STAND_INS: Record<string, Record<string, string>> = {
  easclientheaders: { EASClientHeaders: 'expo-eas-client/EASClient' },
  exmanifestsheaders: { EXManifestsHeaders: 'expo-manifests/EXManifests' },
  expomediasessionheaders: { ExpoMediaSessionHeaders: 'expo-media-session/ExpoMediaSession' },
  expomodulescoreheaders: { ExpoModulesCoreHeaders: 'expo-modules-core/ExpoModulesCore' },
  expomodulesworkletsheaders: {
    ExpoModulesWorkletsHeaders: 'expo-modules-core/ExpoModulesWorklets',
  },
  expoobserveinterfaceheaders: {
    ExpoObserveInterfaceHeaders: 'expo-observe-interface/ExpoObserveInterface',
  },
  expouiheaders: { ExpoUIHeaders: '@expo/ui/ExpoUI' },
  expostructuredheadersheaders: {
    ExpoStructuredHeadersHeaders: 'expo-structured-headers/ExpoStructuredHeaders',
  },
  exupdatesinterfaceheaders: {
    EXUpdatesInterfaceHeaders: 'expo-updates-interface/EXUpdatesInterface',
  },
  rnscreensheaders: { RNScreensHeaders: 'RNScreens' },
  rnworkletsheaders: { RNWorkletsHeaders: 'RNWorklets' },
  xcframeworks: { ReactHeaders: 'React' },
};

function directBuildStandIns(
  packageName: string,
  localStandInPackages: ReadonlySet<string>
): Record<string, string> | undefined {
  const identity = packageName.toLowerCase();
  return localStandInPackages.has(identity) ? DIRECT_BUILD_STAND_INS[identity] : undefined;
}

function substituteDirectBuildStandIns(dumped: DumpedManifest): {
  manifest: DumpedManifest;
  localStandInPackages: ReadonlySet<string>;
} {
  const standInIdentity = (dependency: unknown) => {
    const entry = isRecord(dependency) ? sole(dependency.fileSystem) : undefined;
    const identity = isRecord(entry) ? entry.identity : undefined;
    return typeof identity === 'string' && Object.hasOwn(DIRECT_BUILD_STAND_INS, identity)
      ? identity
      : null;
  };
  const localStandInPackages = new Set(
    records(dumped.dependencies).flatMap((dependency) => standInIdentity(dependency) ?? [])
  );
  // A by-name dependency cannot carry moduleAliases, so such a product stays as it is for the
  // moduleAliases check to reject, as does a product with no stand-in.
  const substitute = (dependency: DumpedDependency): DumpedDependency => {
    if (!dependency.product) return dependency;
    const [productName, packageName, moduleAliases, condition] = dependency.product;
    const standIns = directBuildStandIns(packageName, localStandInPackages);
    return standIns && Object.hasOwn(standIns, productName) && moduleAliases == null
      ? { byName: [standIns[productName], condition] }
      : dependency;
  };
  // Shapes other than lists pass through untouched, so the later checks still report them.
  const manifest = {
    ...dumped,
    dependencies: Array.isArray(dumped.dependencies)
      ? dumped.dependencies.filter((dependency) => !standInIdentity(dependency))
      : dumped.dependencies,
    targets: Array.isArray(dumped.targets)
      ? dumped.targets.map((target) =>
          Array.isArray(target.dependencies)
            ? { ...target, dependencies: target.dependencies.map(substitute) }
            : target
        )
      : dumped.targets,
  };
  return { manifest, localStandInPackages };
}

function dependencyName(dependency: DumpedDependency): string | null {
  return dependency.byName?.[0] ?? dependency.target?.[0] ?? dependency.product?.[0] ?? null;
}

function reachableRegularTargets(
  entryNames: string[],
  regularByName: ReadonlyMap<string, DumpedTarget>
): DumpedTarget[] {
  const reached = new Map<string, DumpedTarget>();
  const queue = [...entryNames];
  while (queue.length > 0) {
    const target = regularByName.get(queue.shift()!);
    if (!target || reached.has(target.name)) continue;
    reached.set(target.name, target);
    for (const dependency of target.dependencies ?? []) {
      const name = dependencyName(dependency);
      if (name && !dependency.product) queue.push(name);
    }
  }
  return [...reached.values()];
}

type ManifestError = (what: string, how: string) => Error;

const PINNED_KINDS = ['exact', 'branch', 'revision'] as const;
type PinnedRequirement = { kind: (typeof PINNED_KINDS)[number]; value: string };
type DeclaredPackage = { url: string; requirement: PinnedRequirement };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function soleKey(record: Record<string, unknown>): string | null {
  const keys = Object.keys(record);
  return keys.length === 1 ? keys[0] : null;
}

function isPinnedKind(kind: string | null): kind is PinnedRequirement['kind'] {
  return PINNED_KINDS.some((pinned) => pinned === kind);
}

function describeRequirement({ kind, value }: PinnedRequirement): string {
  return `${kind}: ${JSON.stringify(value)}`;
}

/** The element of a dumped `[value]` payload, the form SwiftPM gives every enum case. */
function sole(payload: unknown): unknown {
  return Array.isArray(payload) && payload.length === 1 ? payload[0] : undefined;
}

/** The trait names a dumped dependency enables, or null when the list has another shape, such as
 * a trait with a condition. */
function traitNames(traits: unknown): string[] | null {
  if (!Array.isArray(traits)) return null;
  const names = traits.flatMap((trait) =>
    isRecord(trait) && soleKey(trait) === 'name' && isNonEmptyString(trait.name) ? [trait.name] : []
  );
  return names.length === traits.length ? names : null;
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function remoteUrl(entry: Record<string, unknown>): unknown {
  const remote = isRecord(entry.location) ? sole(entry.location.remote) : undefined;
  return isRecord(remote) ? remote.urlString : undefined;
}

type DumpedOwner = { kind: string; name: string };

type DumpedKeyRule =
  | 'supported'
  | {
      /** What SwiftPM dumps when the manifest leaves the key out. A rule without a default
       * rejects the key whenever it is present. */
      default?: unknown;
      /** Other values that build the same as et prebuild does. */
      accepts?: unknown[];
      what: (value: unknown, owner: DumpedOwner, key: string) => string;
      how: string;
    };
type DumpedKeyRules = Record<string, DumpedKeyRule>;

const declares =
  (consequence: string) =>
  (value: unknown, { kind, name }: DumpedOwner, key: string) =>
    `${kind} "${name}" declares ${key} ${JSON.stringify(value)}, ${consequence}`;

const UNSUPPORTED = 'but et prebuild does not support it and would build as if it were not set.';

const PACKAGE_KEYS: DumpedKeyRules = {
  name: 'supported',
  toolsVersion: 'supported',
  packageKind: 'supported',
  platforms: 'supported',
  dependencies: 'supported',
  products: 'supported',
  targets: 'supported',
  defaultLocalization: {
    default: null,
    what: (value) =>
      `the manifest declares default localization ${JSON.stringify(value)}, which the generated target cannot represent.`,
    how: 'Remove the localization, or remove Package.swift to build this product from spm.config.json instead.',
  },
  swiftLanguageVersions: 'supported',
  cLanguageStandard: {
    default: null,
    what: declares(
      "but et prebuild does not apply it, so the prebuilt framework would compile C with the compiler's default standard."
    ),
    how: 'Remove cLanguageStandard from the Package(...) call in Package.swift.',
  },
  cxxLanguageStandard: {
    default: null,
    accepts: ['c++20'],
    what: declares(
      'but et prebuild always compiles C++ as C++20 without GNU extensions (.cxx20) and would ignore it.'
    ),
    how: 'Set cxxLanguageStandard to .cxx20 in the Package(...) call in Package.swift, or remove it.',
  },
  pkgConfig: {
    default: null,
    what: declares(UNSUPPORTED),
    how: 'Remove pkgConfig from the Package(...) call in Package.swift.',
  },
  providers: {
    default: null,
    what: declares(UNSUPPORTED),
    how: 'Remove providers from the Package(...) call in Package.swift.',
  },
  traits: {
    default: [],
    what: declares(
      'but et prebuild does not support package traits and would build as if none were declared.'
    ),
    how: 'Remove traits from the Package(...) call in Package.swift.',
  },
};

const PRODUCT_KEYS: DumpedKeyRules = {
  name: 'supported',
  targets: 'supported',
  type: 'supported',
  settings: {
    default: [],
    what: declares(
      'but et prebuild does not read product settings from Package.swift, so they would be missing from the prebuilt framework.'
    ),
    how: 'Remove the settings from the product in Package.swift.',
  },
};

const TARGET_KEYS: DumpedKeyRules = {
  name: 'supported',
  type: 'supported',
  path: 'supported',
  exclude: 'supported',
  sources: 'supported',
  resources: 'supported',
  publicHeadersPath: 'supported',
  dependencies: 'supported',
  pluginUsages: {
    default: [],
    what: (value, owner, key) => {
      const usage = Array.isArray(value) && isRecord(value[0]) ? value[0].plugin : undefined;
      const plugin = Array.isArray(usage) ? usage[0] : undefined;
      return isNonEmptyString(plugin)
        ? `it depends on non-regular target "${plugin}" (plugin), which the generated package does not mirror.`
        : declares('which the generated package does not mirror.')(value, owner, key);
    },
    how: 'Remove the plugin application or move its implementation into a regular target.',
  },
  settings: {
    default: [],
    what: declares(
      'but et prebuild does not read build settings from Package.swift, so they would be missing from the prebuilt framework.'
    ),
    how: 'Remove cSettings, cxxSettings, swiftSettings, and linkerSettings from the target in Package.swift. Swift compiler settings have no spm.config.json equivalent. Set the other flags on the target in spm.config.json instead: includeDirectories for header search paths, compilerFlags for C, C++, and Objective-C, linkerFlags, and linkedFrameworks.',
  },
  packageAccess: {
    default: true,
    what: declares(
      'but et prebuild does not support it and would build the target with package access.'
    ),
    how: 'Remove packageAccess from the target in Package.swift.',
  },
};

const DEPENDENCY_CASES: DumpedKeyRules = {
  sourceControl: 'supported',
  fileSystem: {
    what: (value) => {
      const entry = sole(value);
      return `the manifest declares local package dependency ${JSON.stringify(isRecord(entry) ? entry.path : value)}, which spmPackages in spm.config.json cannot mirror.`;
    },
    how: 'Remove the .package(path:) declaration, or depend on the package through a remote URL listed in spmPackages.',
  },
  registry: {
    what: (_value, { name }) =>
      `the manifest declares registry package dependency ${JSON.stringify(name)}, which spmPackages in spm.config.json cannot mirror.`,
    how: "Use .package(url:exact:) with the package's Git URL instead, and list it in spmPackages.",
  },
};

const SOURCE_CONTROL_KEYS: DumpedKeyRules = {
  identity: 'supported',
  location: 'supported',
  requirement: 'supported',
  traits: 'supported',
  productFilter: {
    default: null,
    what: declares(UNSUPPORTED),
    how: 'Remove the product filter from the .package declaration in Package.swift.',
  },
};

const REQUIREMENT_CASES: DumpedKeyRules = {
  exact: 'supported',
  branch: 'supported',
  revision: 'supported',
  range: {
    what: (_value, { name }) =>
      `the manifest declares ${name} with a version range, which spm.config.json cannot mirror exactly, because SwiftPM reports from: and upToNextMinor: only as the range they expand to.`,
    how: 'Use exact: in Package.swift and the same exact version in spmPackages in spm.config.json.',
  },
};

function checkDumpedKeys(
  object: Record<string, unknown>,
  rules: DumpedKeyRules,
  owner: DumpedOwner,
  fail: ManifestError
): void {
  for (const [key, value] of Object.entries(object)) {
    if (!Object.hasOwn(rules, key)) {
      throw fail(
        `${owner.kind} "${owner.name}" declares key "${key}", which this version of et prebuild does not know, so it cannot tell whether the prebuilt framework would honor it.`,
        `Add "${key}" to the ${owner.kind} keys in the allow-list in tools/src/prebuilds/CheckedInManifest.ts after deciding how the build handles it.`
      );
    }
    const rule = rules[key];
    if (
      rule === 'supported' ||
      ('default' in rule && isDeepStrictEqual(value, rule.default)) ||
      rule.accepts?.some((accepted) => isDeepStrictEqual(value, accepted))
    ) {
      continue;
    }
    throw fail(rule.what(value, owner, key), rule.how);
  }
}

/** A dumped enum is an object whose single key names its case. readDeclaredPackages reports a
 * missing or unknown case as unreadable, so only the listed cases are checked here. */
function checkDumpedCase(
  object: Record<string, unknown>,
  cases: DumpedKeyRules,
  owner: DumpedOwner,
  fail: ManifestError
): void {
  const kind = soleKey(object);
  if (kind != null && Object.hasOwn(cases, kind)) checkDumpedKeys(object, cases, owner, fail);
}

/**
 * A directly built manifest written before expo-modules-macros 0.29.0 loads the ExpoModules
 * macro plugin itself, through
 * `.unsafeFlags(["-Xfrontend", "-load-plugin-executable", "-Xfrontend", "<dir>/ExpoModulesMacros#ExpoModulesMacros"])`.
 * The generated manifest already adds that flag to every Swift target that depends on
 * ExpoModulesCore, and a target that does not cannot use the macros, so the setting is dropped
 * rather than rejected.
 */
function withoutMacroPluginLoad(target: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(target.settings)) return target;
  const isMacroPluginLoad = (setting: unknown) => {
    if (!isRecord(setting) || setting.tool !== 'swift' || setting.condition != null) return false;
    const unsafeFlags = isRecord(setting.kind) ? setting.kind.unsafeFlags : undefined;
    const flags = isRecord(unsafeFlags) ? unsafeFlags._0 : undefined;
    return (
      Array.isArray(flags) &&
      flags.length === 4 &&
      flags[0] === '-Xfrontend' &&
      flags[1] === '-load-plugin-executable' &&
      flags[2] === '-Xfrontend' &&
      typeof flags[3] === 'string' &&
      flags[3].endsWith('/ExpoModulesMacros#ExpoModulesMacros')
    );
  };
  return { ...target, settings: target.settings.filter((setting) => !isMacroPluginLoad(setting)) };
}

/** SwiftPM dumps `.v5` as "5" and `.version("6.0")` as "6.0", so trailing zero components are
 * dropped before comparing. */
function normalizeLanguageModes(modes: readonly string[]): string[] {
  return modes.map((mode) => mode.replace(/(\.0)+$/, '')).sort();
}

/**
 * et prebuild compiles with the product's swiftLanguageVersions from spm.config.json, so the
 * manifest must declare the same language modes, or neither may declare any, which keeps a direct
 * build of Package.swift and the prebuilt framework in the same language mode.
 */
function assertSwiftLanguageModes(
  declared: unknown,
  configured: readonly string[] | undefined,
  packageName: string,
  productName: string,
  fail: ManifestError
): void {
  if (declared == null) {
    if (!configured?.length) return;
    throw fail(
      `package "${packageName}" declares no swiftLanguageModes, but product "${productName}" in spm.config.json sets swiftLanguageVersions ${JSON.stringify(configured)}, so a direct build of Package.swift would compile in the default language mode of its tools version while the prebuilt framework compiles in the configured one.`,
      'Add swiftLanguageModes with the same versions to the Package(...) call in Package.swift.'
    );
  }
  const subject = `package "${packageName}" declares swiftLanguageModes ${JSON.stringify(declared)}, `;
  if (!configured?.length) {
    throw fail(
      `${subject}but product "${productName}" in spm.config.json sets no swiftLanguageVersions, so the prebuilt framework would compile in the default language mode of the tools version instead.`,
      `Set swiftLanguageVersions on product "${productName}" in spm.config.json to the same versions, or remove swiftLanguageModes from the Package(...) call in Package.swift.`
    );
  }
  const readable =
    Array.isArray(declared) && declared.length > 0 && declared.every(isNonEmptyString);
  if (
    !readable ||
    !isDeepStrictEqual(normalizeLanguageModes(declared), normalizeLanguageModes(configured))
  ) {
    throw fail(
      `${subject}but product "${productName}" in spm.config.json sets swiftLanguageVersions ${JSON.stringify(configured)}, and et prebuild builds with the spm.config.json value, so the prebuilt framework would compile in a different language mode than a direct build of Package.swift.`,
      `Set swiftLanguageModes in Package.swift and swiftLanguageVersions on product "${productName}" in spm.config.json to the same versions; "5" and "5.0" count as equal.`
    );
  }
}

/**
 * Rejects each dumped key that et prebuild would otherwise ignore: a key it does not know, and a
 * known key whose value differs from what SwiftPM dumps when the manifest leaves it out. Checks
 * the package, its library product `productName`, the targets in `reachedTargets`, and the
 * package dependencies. The values of supported keys are checked where they are read, except the
 * language modes, which must equal `configuredSwiftLanguageVersions`.
 */
export function assertCheckedInManifestKeys(
  manifest: Record<string, unknown>,
  productName: string,
  reachedTargets: ReadonlySet<string>,
  configuredSwiftLanguageVersions?: readonly string[]
): void {
  const libraryProduct = records(manifest.products).find(
    (candidate) =>
      candidate.name === productName && isRecord(candidate.type) && 'library' in candidate.type
  );
  const [firstTarget] = Array.isArray(libraryProduct?.targets) ? libraryProduct.targets : [];
  const packageTarget = isNonEmptyString(firstTarget) ? firstTarget : productName;
  const packageError: ManifestError = (what, how) =>
    manifestError(productName, packageTarget, what, how);

  checkDumpedKeys(
    manifest,
    PACKAGE_KEYS,
    { kind: 'package', name: String(manifest.name) },
    packageError
  );
  assertSwiftLanguageModes(
    manifest.swiftLanguageVersions,
    configuredSwiftLanguageVersions,
    String(manifest.name),
    productName,
    packageError
  );
  if (libraryProduct) {
    checkDumpedKeys(
      libraryProduct,
      PRODUCT_KEYS,
      { kind: 'product', name: productName },
      packageError
    );
  }
  const targetsByName = new Map(records(manifest.targets).map((target) => [target.name, target]));
  for (const name of reachedTargets) {
    const target = targetsByName.get(name);
    if (!target) continue;
    checkDumpedKeys(
      withoutMacroPluginLoad(target),
      TARGET_KEYS,
      { kind: 'target', name },
      (what, how) => manifestError(productName, name, what, how)
    );
  }
  for (const dependency of records(manifest.dependencies)) {
    const kind = soleKey(dependency);
    const entry = kind == null ? undefined : sole(dependency[kind]);
    const url = isRecord(entry) ? remoteUrl(entry) : undefined;
    const owner = {
      kind: 'package dependency',
      name: isNonEmptyString(url) ? url : String(isRecord(entry) ? entry.identity : kind),
    };
    checkDumpedCase(dependency, DEPENDENCY_CASES, owner, packageError);
    if (kind !== 'sourceControl' || !isRecord(entry)) continue;
    checkDumpedKeys(entry, SOURCE_CONTROL_KEYS, owner, packageError);
    if (isRecord(entry.requirement)) {
      checkDumpedCase(entry.requirement, REQUIREMENT_CASES, owner, packageError);
    }
  }
}

/** The remote packages a dumped manifest declares, keyed by normalized URL. Every other
 * dependency form, and any shape this does not recognize, is rejected rather than skipped;
 * assertCheckedInManifestKeys has already given local, registry, and range dependencies their
 * own diagnostics. */
function readDeclaredPackages(
  dependencies: unknown,
  fail: ManifestError
): Map<string, DeclaredPackage> {
  const unreadable = (dependency: unknown) =>
    fail(
      `the dumped manifest declares a package dependency that et prebuild cannot read: ${JSON.stringify(dependency)}.`,
      'Declare each package as .package(url:exact:), .package(url:branch:), or .package(url:revision:) with a remote URL and a non-empty value.'
    );
  const packages = new Map<string, DeclaredPackage>();
  if (dependencies === undefined) return packages;
  if (!Array.isArray(dependencies)) throw unreadable(dependencies);
  for (const dependency of dependencies) {
    const kind = isRecord(dependency) ? soleKey(dependency) : null;
    const entry = isRecord(dependency) && kind != null ? sole(dependency[kind]) : undefined;
    if (!isRecord(entry)) throw unreadable(dependency);
    const url = remoteUrl(entry);
    if (kind !== 'sourceControl' || !isNonEmptyString(url) || !isRecord(entry.requirement)) {
      throw unreadable(dependency);
    }
    if (!isNonEmptyString(entry.identity)) {
      throw fail(
        `the dumped manifest declares a package dependency that et prebuild cannot read: the source-control dependency on ${url} has no identity, which et prebuild needs to tell which library products use the package. Swift Package Manager writes an identity for every source-control dependency it dumps, so the \`swift\` on PATH likely comes from a toolchain whose dump format this version of et prebuild does not read.`,
        'Check that `swift --version` and `xcrun swift --version` print the same version, and remove the other Swift toolchain from PATH if they differ; if they match, update readDeclaredPackages in tools/src/prebuilds/CheckedInManifest.ts to read that dump format.'
      );
    }
    const requirementKind = soleKey(entry.requirement);
    if (!isPinnedKind(requirementKind)) throw unreadable(dependency);
    const value = sole(entry.requirement[requirementKind]);
    if (!isNonEmptyString(value)) throw unreadable(dependency);
    // SwiftPM releases that predate traits omit the list. An empty list disables the default
    // traits, which the generated manifest would silently re-enable.
    const traits = entry.traits === undefined ? ['default'] : traitNames(entry.traits);
    if (traits == null) throw unreadable(dependency);
    if (traits.length === 0) {
      throw fail(
        `the manifest disables the default traits of ${url}, which the generated build manifest would silently re-enable.`,
        'Remove the traits argument, or remove Package.swift to build this product from spm.config.json instead.'
      );
    }
    if (traits.length !== 1 || traits[0] !== 'default') {
      throw fail(
        `the manifest enables traits ${JSON.stringify(traits)} on ${url} instead of the default traits, which the generated build manifest cannot carry.`,
        'Remove the traits argument, or remove Package.swift to build this product from spm.config.json instead.'
      );
    }
    const key = normalizeGitUrl(url);
    const existing = packages.get(key);
    if (existing) {
      throw fail(
        `the manifest declares ${existing.url} and ${url}, which name the same package once a trailing .git and letter case are ignored.`,
        'Keep a single .package declaration for it.'
      );
    }
    packages.set(key, { url, requirement: { kind: requirementKind, value } });
  }
  return packages;
}

function configuredPackageName(entry: SPMPackageDependencyConfig): string {
  return entry.packageName || derivePackageNameFromUrl(entry.url);
}

function readConfiguredRequirement(
  entry: SPMPackageDependencyConfig,
  fail: ManifestError
): PinnedRequirement {
  const version: unknown = entry.version;
  const kind = isRecord(version) ? soleKey(version) : null;
  const value = isRecord(version) && kind != null ? version[kind] : undefined;
  if (kind === 'from' && isNonEmptyString(entry.url) && isNonEmptyString(value)) {
    throw fail(
      `spm.config.json declares ${entry.url} (product "${entry.productName}") with from: ${JSON.stringify(value)}, which a checked-in Package.swift can never match: et prebuild accepts only exact:, branch:, and revision: requirements in Package.swift.`,
      'Use exact: in spm.config.json and in Package.swift, so both pin the same version.'
    );
  }
  if (!isNonEmptyString(entry.url) || !isPinnedKind(kind) || !isNonEmptyString(value)) {
    throw fail(
      `spm.config.json declares an spmPackages entry that et prebuild cannot read: ${JSON.stringify(entry)}.`,
      "Set url to the package's Git URL, and version to exactly one of exact, branch, or revision with a non-empty value."
    );
  }
  return { kind, value };
}

/** The checked-in manifest is the authority for third-party packages, but pod install and other
 * tools still read spmPackages from spm.config.json, so the two must declare the same set. */
function reconcilePackages(
  declared: Map<string, DeclaredPackage>,
  configured: SPMPackageDependencyConfig[],
  fail: ManifestError
): void {
  const differences: string[] = [];
  const configuredKeys = new Set<string>();
  for (const entry of configured) {
    const requirement = readConfiguredRequirement(entry, fail);
    const key = normalizeGitUrl(entry.url);
    configuredKeys.add(key);
    const match = declared.get(key);
    if (!match) {
      differences.push(
        `${entry.url} (${describeRequirement(requirement)}, product "${entry.productName}") is in spmPackages but not declared in Package.swift`
      );
    } else if (
      match.requirement.kind !== requirement.kind ||
      match.requirement.value !== requirement.value
    ) {
      differences.push(
        `${match.url} requires ${describeRequirement(match.requirement)} in Package.swift but ${describeRequirement(requirement)} in spmPackages (product "${entry.productName}")`
      );
    }
  }
  for (const [key, { url, requirement }] of declared) {
    if (!configuredKeys.has(key)) {
      differences.push(
        `${url} (${describeRequirement(requirement)}) is declared in Package.swift but missing from spmPackages`
      );
    }
  }
  if (differences.length > 0) {
    throw fail(
      `its package dependencies do not match spmPackages in spm.config.json: ${differences.join('; ')}. Package.swift is the authority for third-party packages, and spm.config.json keeps a copy because pod install and other tools read spmPackages directly.`,
      'Update spmPackages in spm.config.json to match Package.swift.'
    );
  }
}

function containsSources(directory: string): boolean {
  if (!fs.pathExistsSync(directory)) return false;
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .some((entry) =>
      entry.isDirectory()
        ? containsSources(path.join(directory, entry.name))
        : SOURCE_EXTENSIONS.test(entry.name)
    );
}

function resolveTargetPath(
  root: string,
  target: Pick<DumpedTarget, 'name' | 'path'>,
  regularCount: number
): string | null {
  if (target.path != null) return target.path;
  for (const directory of PREDEFINED_SOURCE_DIRS) {
    const candidate = path.join(directory, target.name);
    if (fs.pathExistsSync(path.join(root, candidate))) return candidate;
  }
  if (regularCount === 1) {
    for (const directory of PREDEFINED_SOURCE_DIRS) {
      if (containsSources(path.join(root, directory))) return directory;
    }
  }
  return null;
}

/**
 * The canonical source directory of a regular target in a dumped manifest, inferred the way
 * SwiftPM infers it when the target omits `path`. `regularCount` is the number of regular
 * targets the manifest declares. Throws when the directory does not exist or leaves `root`.
 */
export function resolveCheckedInTargetSourceRoot(
  root: string,
  productName: string,
  target: Pick<DumpedTarget, 'name' | 'path'>,
  regularCount: number
): string {
  const targetPath = resolveTargetPath(root, target, regularCount);
  if (targetPath != null) prefixSourcePath(targetPath, productName, target.name, 'package root');
  const lexicalSourceRoot = targetPath == null ? null : path.resolve(root, targetPath);
  if (
    lexicalSourceRoot == null ||
    !fs.pathExistsSync(lexicalSourceRoot) ||
    !fs.statSync(lexicalSourceRoot).isDirectory()
  ) {
    throw manifestError(
      productName,
      target.name,
      `its source path ${JSON.stringify(targetPath)} does not resolve to a real directory.`,
      "Set path in Package.swift to the directory containing this target's sources."
    );
  }
  // The lexical check above cannot see a symbolic link inside the target path.
  const sourceRoot = fs.realpathSync.native(lexicalSourceRoot);
  const canonicalRoot = fs.realpathSync.native(root);
  const fromRoot = path.relative(canonicalRoot, sourceRoot);
  if (fromRoot === '..' || fromRoot.startsWith(`..${path.sep}`) || path.isAbsolute(fromRoot)) {
    throw manifestError(
      productName,
      target.name,
      `its source path ${JSON.stringify(targetPath)} resolves to ${sourceRoot}, which escapes the package root ${canonicalRoot} through a symbolic link.`,
      'Keep the target path inside the package root, and replace the symbolic link with the directory it points to.'
    );
  }
  return sourceRoot;
}

/** The single relative-path spelling this module compares and emits: POSIX separators, `.` and
 * `..` collapsed, no leading `./`, no trailing `/`. The target directory itself is `''`. */
function canonicalRelative(value: string): string {
  const normalized = path.posix.normalize(value.split(path.sep).join('/')).replace(/\/$/, '');
  return normalized === '.' ? '' : normalized;
}

function isExcluded(relativePath: string, excludes: string[]): boolean {
  const normalized = canonicalRelative(relativePath);
  return excludes.some((exclude) => {
    const prefix = canonicalRelative(exclude);
    return prefix === '' || normalized === prefix || normalized.startsWith(`${prefix}/`);
  });
}

function collectSourceFiles(root: string, sources: string[], excludes: string[]): string[] {
  return collectFiles(root, sources, excludes).filter((file) => SOURCE_EXTENSIONS.test(file));
}

function collectFiles(root: string, sources: string[], excludes: string[]): string[] {
  const files: string[] = [];
  // Keyed by real path, so a symbolic link back to an ancestor is walked once instead of until
  // the path length or the symlink limit gives out.
  const visitedDirectories = new Set<string>();
  const visit = (absolute: string, relative: string) => {
    if (isExcluded(relative, excludes) || !fs.pathExistsSync(absolute)) return;
    const stat = fs.statSync(absolute);
    if (stat.isDirectory()) {
      const realDirectory = fs.realpathSync.native(absolute);
      if (visitedDirectories.has(realDirectory)) return;
      visitedDirectories.add(realDirectory);
      for (const entry of fs.readdirSync(absolute)) {
        visit(path.join(absolute, entry), path.join(relative, entry));
      }
    } else {
      files.push(canonicalRelative(relative));
    }
  };
  for (const source of sources) {
    visit(path.join(root, source), source);
  }
  return files;
}

/**
 * Every file under the target's source directory that its `exclude` leaves in, plus its resources,
 * as absolute paths. `sources` is ignored on purpose: the superset can only cause a needless
 * rebuild, while honouring it risks a missed one. Resources are listed even when an exclude
 * covers them, for the same reason.
 */
export function listCheckedInTargetInputs(target: CheckedInResolvedTarget): string[] {
  const fromSourceRoot = (prefixed: string) => path.posix.relative('src', prefixed);
  const excludes = target.exclude.map(fromSourceRoot);
  const resources = (target.resources ?? []).map((resource) => fromSourceRoot(resource.path));
  return [
    ...collectFiles(target.sourceRoot, [''], excludes),
    ...collectFiles(target.sourceRoot, resources, []),
  ].map((file) => path.join(target.sourceRoot, file));
}

function prefixSourcePath(
  value: string,
  product: string,
  target: string,
  directory = 'target source directory'
): string {
  const prefixed = canonicalRelative(`src/${canonicalRelative(value)}`);
  if (path.isAbsolute(value) || (prefixed !== 'src' && !prefixed.startsWith('src/'))) {
    throw manifestError(
      product,
      target,
      `path ${JSON.stringify(value)} escapes the ${directory}.`,
      directory === 'package root'
        ? 'Keep the target path inside the package root.'
        : 'Keep sources, excludes, resources, and public headers inside the target directory.'
    );
  }
  return prefixed;
}

function inferLanguage(product: string, target: string, files: string[]): 'swift' | 'objc' | 'cpp' {
  if (files.length === 0) {
    throw manifestError(
      product,
      target,
      'its resolved source set is empty, so the pipeline cannot infer its language.',
      'Provide a real target path and sources containing Swift, Objective-C, C, or C++ files, and check that exclude does not remove them all.'
    );
  }
  const hasSwift = files.some((file) => /\.swift$/i.test(file));
  const hasC = files.some((file) => !/\.swift$/i.test(file));
  if (hasSwift && hasC) {
    throw manifestError(
      product,
      target,
      'it mixes Swift and C-family source files, which SwiftPM cannot compile in one target.',
      'Split the files into separate regular targets and declare their dependency.'
    );
  }
  if (hasSwift) return 'swift';
  return files.some((file) => CPP_EXTENSIONS.test(file)) ? 'cpp' : 'objc';
}

async function readExpectedPackageName(root: string, error: ManifestError): Promise<string> {
  const packageJsonPath = path.join(root, 'package.json');
  let packageJson: unknown;
  try {
    packageJson = await fs.readJson(packageJsonPath);
  } catch (cause) {
    throw error(
      `could not read ${packageJsonPath}, which names the SwiftPM package: ${cause instanceof Error ? cause.message : String(cause)}.`,
      'Check that the package directory contains a valid package.json.'
    );
  }
  const name = isRecord(packageJson) ? packageJson.name : undefined;
  if (!isNonEmptyString(name)) {
    throw error(
      `${packageJsonPath} does not declare a non-empty string "name", so the expected SwiftPM package name cannot be derived from it.`,
      'Add the npm package name to package.json.'
    );
  }
  return swiftPMPackageName(name);
}

function environmentForTarget(
  product: SPMProduct,
  targetName: string
): ObjcTarget | SwiftTarget | CppTarget | undefined {
  const target = product.targets.find((candidate) => candidate.name === targetName);
  return target?.type === 'framework' ? undefined : target;
}

/** The other products in the package's spm.config.json, which a target may depend on by name. */
export function getSiblingProductNames(pkg: SPMPackageSource, product: SPMProduct): Set<string> {
  return new Set(
    pkg
      .getSwiftPMConfiguration()
      .products.map((candidate) => candidate.name)
      .filter((name) => name !== product.name)
  );
}

/** Keep regular-target filtering and path inference aligned with parseDumpedManifest and
 * resolveTargetPaths in expo/scripts/spm/manifests.js; environment settings belong to config. */
export async function resolveCheckedInManifestAsync(
  root: string,
  product: SPMProduct,
  siblingProductNames: ReadonlySet<string>
): Promise<CheckedInResolvedTarget[]> {
  for (const target of product.targets) {
    if (target.type === 'framework') continue;
    if (target.pattern !== undefined) {
      throw manifestError(
        product.name,
        target.name,
        `spm.config.json declares pattern ${JSON.stringify(target.pattern)}, but a package built from a checked-in Package.swift takes its file set from the manifest and never applies that glob, so the target would silently gain every source file the pattern leaves out.`,
        "Remove pattern from spm.config.json, and narrow the file set with sources or exclude on the target in Package.swift, which is the single authority on a converted package's structure."
      );
    }
    if (
      target.headerPattern !== undefined ||
      target.fileMapping !== undefined ||
      target.moduleMapContent
    ) {
      const field =
        target.headerPattern !== undefined
          ? 'headerPattern'
          : target.fileMapping !== undefined
            ? 'fileMapping'
            : 'moduleMapContent';
      throw manifestError(
        product.name,
        target.name,
        `spm.config.json declares ${field}, but et prebuild uses the package sources read-only when it builds from Package.swift, so it cannot write the layout files that ${field} generates.`,
        `Remove ${field} and express that layout in Package.swift before adding the manifest.`
      );
    }
  }

  const firstTargetName =
    product.targets.find((target) => target.type !== 'framework')?.name ?? product.name;
  const expectedPackageName = await readExpectedPackageName(root, (what, how) =>
    manifestError(product.name, firstTargetName, what, how)
  );

  let dumped: DumpedManifest;
  try {
    dumped = await dumpManifest(root);
  } catch (error) {
    throw manifestError(
      product.name,
      firstTargetName,
      `Swift Package Manager could not read ${path.join(root, 'Package.swift')}: ${error instanceof Error ? error.message : String(error)}.`,
      'Fix the manifest so `swift package dump-package` succeeds.'
    );
  }
  const { manifest, localStandInPackages } = substituteDirectBuildStandIns(dumped);
  if (manifest.name !== expectedPackageName) {
    throw manifestError(
      product.name,
      firstTargetName,
      `the manifest declares Package(name: "${manifest.name}"), but this package must be named "${expectedPackageName}". A converted Expo module uses its npm package name as its SwiftPM package name, with a scoped name's "@scope/name" written as "scope-name".`,
      `Set name: "${expectedPackageName}" in the Package(...) call in ${path.join(root, 'Package.swift')}.`
    );
  }

  const allTargets = manifest.targets ?? [];
  const regular = allTargets.filter((target) => target.type === 'regular');
  const regularByName = new Map(regular.map((target) => [target.name, target]));
  const declaredByName = new Map(allTargets.map((target) => [target.name, target]));
  const libraryProduct = (manifest.products ?? []).find(
    (candidate) => candidate.name === product.name && 'library' in (candidate.type ?? {})
  );
  if (!libraryProduct) {
    throw manifestError(
      product.name,
      product.name,
      'the manifest does not declare a library product with this name.',
      `Add .library(name: "${product.name}", targets: [...]) to Package.swift.`
    );
  }
  const externalNames = new Set([
    ...(product.externalDependencies ?? []),
    ...(product.spmPackages ?? []).map((dependency) => dependency.productName),
  ]);
  const libraryProducts = (manifest.products ?? []).filter(
    (candidate) => 'library' in (candidate.type ?? {})
  );
  const checkedLibraries = [
    libraryProduct,
    ...libraryProducts.filter((candidate) => siblingProductNames.has(candidate.name)),
  ];
  for (const owner of checkedLibraries) {
    for (const name of owner.targets ?? []) {
      const other = libraryProducts.find(
        (candidate) => candidate !== owner && candidate.targets?.includes(name)
      );
      if (other) {
        const removeFrom = name === owner.name ? other.name : owner.name;
        throw manifestError(
          product.name,
          name,
          `library products "${owner.name}" and "${other.name}" both list this target, but et prebuild builds each product as its own binary, so it needs each target to belong to exactly one library product.`,
          `Remove "${name}" from the targets of .library(name: "${removeFrom}"), and add it to the dependencies of a target that "${removeFrom}" lists if that product uses it.`
        );
      }
    }
  }
  // A sibling product builds into its binary the targets its library lists and the targets those
  // reach, up to a target that another library lists and so builds into that library's binary.
  const listedByLibraries = new Set(
    libraryProducts.flatMap((candidate) => candidate.targets ?? [])
  );
  const siblingByTarget = new Map<string, string>();
  for (const sibling of libraryProducts) {
    if (!siblingProductNames.has(sibling.name)) continue;
    const ownTargets = new Map(
      [...regularByName].filter(
        ([name]) => !listedByLibraries.has(name) || sibling.targets?.includes(name)
      )
    );
    for (const target of reachableRegularTargets(sibling.targets ?? [], ownTargets)) {
      if (!siblingByTarget.has(target.name)) siblingByTarget.set(target.name, sibling.name);
    }
  }
  /** The sibling product whose binary et prebuild links in place of a dependency on target `name`,
   * or undefined when no sibling product builds that target. Throws when the dependency cannot
   * stand for the sibling's binary. */
  const siblingLinkedBy = (dependent: string, name: string): string | undefined => {
    if (!declaredByName.has(name)) return undefined;
    const siblingName = siblingByTarget.get(name) ?? (siblingProductNames.has(name) ? name : null);
    if (siblingName == null) return undefined;
    const sibling = libraryProducts.find((candidate) => candidate.name === siblingName);
    const listsProductTarget = sibling?.targets?.includes(siblingName) ?? false;
    if (listsProductTarget && name === siblingName) return siblingName;
    const declared = sibling
      ? `.library(name: "${siblingName}", targets: [${(sibling.targets ?? []).map((target) => JSON.stringify(target)).join(', ')}])`
      : `no library product named "${siblingName}"`;
    const dependOnSibling =
      name === siblingName ? '' : `, and depend on "${siblingName}" instead of "${name}"`;
    if (!listsProductTarget) {
      throw manifestError(
        product.name,
        dependent,
        `it depends on target "${name}" of "${siblingName}", another product in spm.config.json, but Package.swift declares ${declared}. et prebuild builds "${siblingName}" as its own binary and links that binary in place of a dependency on target "${siblingName}", so the library "${siblingName}" must list a target with its own name.`,
        sibling
          ? `Add ${name === siblingName ? `"${siblingName}"` : `a target named "${siblingName}"`} to the targets of .library(name: "${siblingName}") in Package.swift${dependOnSibling}.`
          : `Declare .library(name: "${siblingName}", targets: ["${siblingName}"]) in Package.swift${dependOnSibling}.`
      );
    }
    const reachedOnly = sibling?.targets?.includes(name)
      ? ''
      : `, whose targets depend on "${name}"`;
    throw manifestError(
      product.name,
      dependent,
      `it depends on target "${name}" of "${siblingName}", another product in spm.config.json, but Package.swift declares ${declared}${reachedOnly}. et prebuild builds "${name}" into the binary of "${siblingName}" and links that binary only in place of a dependency on target "${siblingName}", so this dependency would build "${name}" into a second binary.`,
      `Update the dependencies of target "${dependent}" in Package.swift${dependOnSibling}.`
    );
  };
  const reachable = new Set<string>();
  const siblingProductDependencies = new Set<string>();
  const queue = [...(libraryProduct.targets ?? [])];
  while (queue.length > 0) {
    const name = queue.shift()!;
    if (reachable.has(name)) continue;
    const target = regularByName.get(name);
    if (!target) {
      const declared = declaredByName.get(name);
      throw manifestError(
        product.name,
        name,
        `the product references ${declared ? `a ${declared.type}` : 'an unknown'} target that the generated package cannot declare.`,
        'Keep only regular targets in the library product and move unsupported targets out of its dependency graph.'
      );
    }
    reachable.add(name);
    for (const dependency of target.dependencies ?? []) {
      if (dependency.product) continue;
      const dependencyTargetName = dependencyName(dependency);
      // A sibling product links as its own prebuilt binary, so its sources must not be built again.
      if (dependencyTargetName && siblingLinkedBy(target.name, dependencyTargetName)) {
        if (
          !environmentForTarget(product, target.name)?.dependencies?.includes(dependencyTargetName)
        ) {
          throw manifestError(
            product.name,
            target.name,
            `it depends on "${dependencyTargetName}", the target of sibling product "${dependencyTargetName}", but spm.config.json does not list "${dependencyTargetName}" in this target's dependencies. et prebuild links a sibling product only when spm.config.json lists it as a dependency, so without that entry the generated package can depend on a target it does not declare.`,
            `Add "${dependencyTargetName}" to the dependencies of target "${target.name}" in spm.config.json.`
          );
        }
        siblingProductDependencies.add(dependencyTargetName);
        continue;
      }
      if (dependencyTargetName && declaredByName.has(dependencyTargetName)) {
        const declared = declaredByName.get(dependencyTargetName)!;
        if (declared.type !== 'regular') {
          throw manifestError(
            product.name,
            target.name,
            `it depends on non-regular target "${dependencyTargetName}" (${declared.type}), which the generated package does not mirror.`,
            'Remove that dependency or move its implementation into a regular target.'
          );
        }
        queue.push(dependencyTargetName);
      } else if (!dependencyTargetName || !externalNames.has(dependencyTargetName)) {
        throw manifestError(
          product.name,
          target.name,
          `it names unknown dependency "${dependencyTargetName ?? JSON.stringify(dependency)}", which the generated package cannot resolve.`,
          'Declare a regular target or list the dependency in externalDependencies or spmPackages in spm.config.json.'
        );
      }
    }
  }
  // spm.config.json can link a sibling product that no manifest edge reaches, even one that shares
  // its name with a regular target, because this product does not build that target.
  for (const name of reachable) {
    for (const dependency of environmentForTarget(product, name)?.dependencies ?? []) {
      if (siblingProductNames.has(dependency) && !reachable.has(dependency)) {
        siblingProductDependencies.add(dependency);
      }
    }
  }

  const packagesUsedBy = (targets: DumpedTarget[]) =>
    new Set(
      targets.flatMap((target) =>
        (target.dependencies ?? []).flatMap((dependency) =>
          dependency.product ? [dependency.product[1].toLowerCase()] : []
        )
      )
    );
  const reachableRegular = regular.filter((target) => reachable.has(target.name));
  const namedDependencies = new Set(
    reachableRegular.flatMap((target) =>
      (target.dependencies ?? []).flatMap((dependency) =>
        dependency.byName ? [dependency.byName[0]] : []
      )
    )
  );
  const usedByProduct = new Set([
    ...packagesUsedBy(reachableRegular),
    ...(product.spmPackages ?? [])
      .filter((entry) => namedDependencies.has(entry.productName))
      .map((entry) => configuredPackageName(entry).toLowerCase()),
  ]);
  const usedByOtherProducts = packagesUsedBy(
    reachableRegularTargets(
      libraryProducts
        .filter((candidate) => candidate !== libraryProduct)
        .flatMap((candidate) => candidate.targets ?? []),
      regularByName
    )
  );
  // A package that only other library products use is theirs to check, its requirement included.
  const productPackages = Array.isArray(manifest.dependencies)
    ? manifest.dependencies.filter((dependency) => {
        const entry = isRecord(dependency) ? sole(dependency.sourceControl) : undefined;
        const identity =
          isRecord(entry) && isNonEmptyString(entry.identity) ? entry.identity.toLowerCase() : null;
        return (
          identity == null || usedByProduct.has(identity) || !usedByOtherProducts.has(identity)
        );
      })
    : manifest.dependencies;

  assertCheckedInManifestKeys(
    { ...manifest, dependencies: productPackages },
    product.name,
    reachable,
    product.swiftLanguageVersions
  );

  const packagesTargetName =
    libraryProduct.targets?.[0] ??
    product.targets.find((target) => target.type !== 'framework')?.name ??
    product.name;
  const packageError: ManifestError = (what, how) =>
    manifestError(product.name, packagesTargetName, what, how);
  reconcilePackages(
    readDeclaredPackages(productPackages, packageError),
    product.spmPackages ?? [],
    packageError
  );

  for (const target of [...reachable].map((name) => regularByName.get(name)!)) {
    for (const dependency of target.dependencies ?? []) {
      const dependencyTargetName = dependencyName(dependency);
      if (
        dependency.byName?.[1] != null ||
        dependency.target?.[1] != null ||
        dependency.product?.[3] != null
      ) {
        throw manifestError(
          product.name,
          target.name,
          `dependency "${dependencyTargetName}" has a platform condition, but the generated dependency format cannot preserve it.`,
          'Remove the condition only if the dependency applies to every platform, or remove Package.swift to build this product from spm.config.json instead.'
        );
      }
      if (dependency.product?.[2] != null) {
        throw manifestError(
          product.name,
          target.name,
          `dependency "${dependencyTargetName}" declares moduleAliases, which the generated dependency format cannot preserve.`,
          'Remove moduleAliases, or remove Package.swift to build this product from spm.config.json instead.'
        );
      }
      if (!dependency.product) continue;
      const [productName, packageName] = dependency.product;
      const dependencyLabel = `.product(name: "${productName}", package: "${packageName}")`;
      const standIns = directBuildStandIns(packageName, localStandInPackages);
      if (standIns) {
        const supported = Object.keys(standIns)
          .map((name) => `.product(name: "${name}", package: "${packageName}")`)
          .join(' or ');
        throw manifestError(
          product.name,
          target.name,
          `it depends on ${dependencyLabel}, but et prebuild can stand in only for ${supported} from that package when it builds a direct manifest, because the local path package does not resolve from the package directory.`,
          `Use ${supported} instead, or depend on "${productName}" by name and list it in externalDependencies in spm.config.json.`
        );
      }
      // The generated manifest names the package the way SPMPackage.ts does, and SwiftPM matches
      // it against the package identity regardless of letter case.
      const configuredPackageNames = (product.spmPackages ?? [])
        .filter((entry) => entry.productName === productName)
        .map(configuredPackageName);
      if (configuredPackageNames.length === 0) {
        throw manifestError(
          product.name,
          target.name,
          `it depends on ${dependencyLabel}, but no spmPackages entry in spm.config.json has productName "${productName}".`,
          `Add an spmPackages entry with productName "${productName}", or fix the product name in Package.swift.`
        );
      }
      if (
        !configuredPackageNames.some(
          (configured) => configured.toLowerCase() === packageName.toLowerCase()
        )
      ) {
        throw manifestError(
          product.name,
          target.name,
          `it depends on ${dependencyLabel}, but spm.config.json resolves product "${productName}" to package ${configuredPackageNames.map((name) => JSON.stringify(name)).join(' or ')}, so the generated manifest would take it from a different package.`,
          'Set packageName in spm.config.json or package: in Package.swift so both name the same package; letter case does not matter.'
        );
      }
    }
  }

  // Config settings reach a manifest target only by name, so an unmatched config target would
  // silently lose its compilerFlags, linkedFrameworks, and the rest.
  for (const target of product.targets) {
    if (target.type === 'framework' || reachable.has(target.name)) continue;
    if (regularByName.has(target.name)) {
      throw manifestError(
        product.name,
        target.name,
        `spm.config.json gives this target settings, and the manifest declares it, but the library product "${product.name}" does not reach it, so it is never built and those settings apply to nothing.`,
        `Add "${target.name}" to the targets of .library(name: "${product.name}") or to the dependencies of a target the product builds, or remove it from spm.config.json.`
      );
    }
    throw manifestError(
      product.name,
      target.name,
      `spm.config.json declares this target, but the checked-in Package.swift declares no regular target with that name, so the settings spm.config.json gives it apply to nothing.`,
      "Set the target's name in spm.config.json to the one Package.swift declares, or remove the target from spm.config.json."
    );
  }

  for (const target of regular.filter((candidate) => reachable.has(candidate.name))) {
    for (const [productName, packageName] of (target.dependencies ?? []).flatMap((dependency) =>
      dependency.product ? [dependency.product] : []
    )) {
      if (reachable.has(productName) || siblingProductDependencies.has(productName)) {
        throw manifestError(
          product.name,
          target.name,
          `dependency .product(name: "${productName}", package: "${packageName}") has the same name as regular target "${productName}", and the generated manifest refers to both by that one name, so it cannot tell them apart.`,
          'Use a target name that differs from every product in spmPackages, or remove Package.swift to build this product from spm.config.json instead.'
        );
      }
    }
  }

  for (const target of allTargets) {
    if (target.type === 'system' || target.type === 'macro') {
      throw manifestError(
        product.name,
        target.name,
        `the manifest declares an unsupported ${target.type} target.`,
        'Remove it or move it to a package that is not mirrored by the prebuild pipeline.'
      );
    }
  }

  const entryTargets = new Set(libraryProduct.targets ?? []);
  const externalDependencies = product.externalDependencies ?? [];
  const configSourceTargetNames = new Set(
    product.targets.filter((target) => target.type !== 'framework').map((target) => target.name)
  );
  const resolvableConfigDependencies = new Set([
    ...externalNames,
    ...product.targets.filter((target) => target.type === 'framework').map((target) => target.name),
    ...siblingProductNames,
  ]);
  const result: CheckedInResolvedTarget[] = [];
  for (const target of regular.filter((candidate) => reachable.has(candidate.name))) {
    const sourceRoot = resolveCheckedInTargetSourceRoot(root, product.name, target, regular.length);
    const prefix = (value: string) => prefixSourcePath(value, product.name, target.name);
    const excludes = target.exclude ?? [];
    const prefixedExcludes = excludes.map(prefix);
    const prefixedSources = target.sources?.map(prefix);
    const prefixedHeaders =
      target.publicHeadersPath == null ? undefined : prefix(target.publicHeadersPath);
    const hasExplicitSources = target.sources !== undefined;
    const declaredSources = target.sources ?? [];
    const nonSources = [...excludes, ...(target.resources ?? []).map((resource) => resource.path)];
    const files = collectSourceFiles(
      sourceRoot,
      hasExplicitSources ? declaredSources : [''],
      nonSources
    );
    const uncoveredTests = files.find((file) =>
      file.split('/').some((segment) => segment.endsWith('Tests'))
    );
    if (uncoveredTests) {
      throw manifestError(
        product.name,
        target.name,
        `its tests directory contains source "${uncoveredTests}" that is not excluded and would ship in the artifact.`,
        hasExplicitSources
          ? "Remove the tests directory from this target's sources in Package.swift, or add it to the target's exclude list."
          : "Add the tests directory to this target's exclude list in Package.swift."
      );
    }
    const config = environmentForTarget(product, target.name);
    const siblingDependencies = (target.dependencies ?? [])
      .map(dependencyName)
      .filter((name): name is string => name != null && reachable.has(name));
    const configDependencies = (config?.dependencies ?? []).filter(
      (dependency) =>
        siblingProductDependencies.has(dependency) ||
        (!regularByName.has(dependency) && !configSourceTargetNames.has(dependency))
    );
    const unresolvable = configDependencies.find(
      (dependency) => !resolvableConfigDependencies.has(dependency)
    );
    if (unresolvable) {
      throw manifestError(
        product.name,
        target.name,
        `spm.config.json lists dependency "${unresolvable}", which the generated package cannot resolve because it is not a regular target in Package.swift, a framework target, another product in spm.config.json, or a name in externalDependencies or spmPackages.`,
        'Fix the name, or declare it as a regular target in Package.swift, or list the dependency in externalDependencies or spmPackages in spm.config.json.'
      );
    }
    const dependencies = Array.from(
      new Set([
        ...(target.dependencies ?? [])
          .map(dependencyName)
          .filter((name): name is string => name != null),
        ...configDependencies,
        ...externalDependencies,
      ])
    );
    const resources = (target.resources ?? []).map((resource) => {
      const rule = Object.keys(resource.rule ?? {})[0];
      const options = resource.rule[rule] as { localization?: string } | undefined;
      const localizedPath = resource.path
        .split('/')
        .some((component) => component.endsWith('.lproj'));
      if (options?.localization != null || localizedPath) {
        throw manifestError(
          product.name,
          target.name,
          `resource "${resource.path}" uses localization metadata that the generated target cannot represent.`,
          'Remove the localization, or remove Package.swift to build this product from spm.config.json instead.'
        );
      }
      if (rule !== 'copy' && rule !== 'process') {
        throw manifestError(
          product.name,
          target.name,
          `resource "${resource.path}" uses unsupported rule ${JSON.stringify(rule)}.`,
          'Use .copy or .process for resources built by the prebuild pipeline.'
        );
      }
      return { path: prefix(resource.path), rule: rule as 'copy' | 'process' };
    });
    const language = inferLanguage(product.name, target.name, files);
    if (config && config.type !== language) {
      throw manifestError(
        product.name,
        target.name,
        `spm.config.json declares type "${config.type}", but the target's sources resolve to type "${language}" (C and Objective-C sources both resolve to "objc"). The settings in spm.config.json are applied by the resolved type, so settings for the declared type would be ignored.`,
        `Set "type" to "${language}" for this target in spm.config.json.`
      );
    }
    // SwiftPM gives a file in a listed source directory a second rule when it is also a resource.
    const sources = prefixedSources ?? (resources.length ? files.map(prefix).sort() : ['src']);
    const linkedFrameworks = parseLinkedFrameworks(config?.linkedFrameworks, target.name);
    if (language === 'swift' && (linkedFrameworks.length || siblingDependencies.length)) {
      sources.push(`${product.name}+Exports.swift`);
    }
    result.push({
      type: language,
      name: target.name,
      path: target.name,
      sourceRoot,
      productMember: entryTargets.has(target.name),
      sources,
      exclude: prefixedExcludes,
      dependencies,
      linkedFrameworks,
      resources,
      publicHeadersPath:
        (language === 'objc' || language === 'cpp') && config?.publicHeaders !== false
          ? (prefixedHeaders ?? DEFAULT_PUBLIC_HEADERS_PATH)
          : undefined,
    });
  }
  return result;
}

/**
 * A target built from a checked-in Package.swift has no generated include directory;
 * its headers stay in its sources. Returns the public headers directory of each ObjC and C++
 * target of `product`, keyed by target name, or an empty map when `pkg` has no checked-in manifest.
 * Throws for a target without one, because et prebuild composes the framework's module headers
 * from that directory.
 */
export async function resolveCheckedInHeaderDirectoriesAsync(
  pkg: SPMPackageSource,
  product: SPMProduct
): Promise<Map<string, string>> {
  const root = resolveCheckedInManifestRoot(pkg);
  if (root == null) return new Map();
  const targets = await resolveCheckedInManifestAsync(
    root,
    product,
    getSiblingProductNames(pkg, product)
  );
  const directories = new Map<string, string>();
  for (const target of targets) {
    if (target.type === 'swift') continue;
    if (target.publicHeadersPath == null) {
      throw manifestError(
        product.name,
        target.name,
        'spm.config.json sets "publicHeaders": false for this target, so the generated package declares no public headers directory for it, and et prebuild cannot build the module headers of the framework without one.',
        'Remove "publicHeaders": false from this target in spm.config.json, or remove Package.swift to build this product from spm.config.json instead.'
      );
    }
    const declared = path.relative('src', target.publicHeadersPath);
    const directory = path.join(target.sourceRoot, declared);
    const stat = await fs.stat(directory).catch(() => null);
    if (stat != null && !stat.isDirectory()) {
      throw manifestError(
        product.name,
        target.name,
        `its public headers path ${directory} is a file, not a directory, and et prebuild builds the module headers of the framework from a directory.`,
        `Set publicHeadersPath on target "${target.name}" in Package.swift to the directory that holds its public headers.`
      );
    }
    if (stat == null) {
      // A manifest that spells out publicHeadersPath: "include" resolves to the default too, and
      // the default's advice (add include/) fits it as well.
      throw target.publicHeadersPath === DEFAULT_PUBLIC_HEADERS_PATH
        ? manifestError(
            product.name,
            target.name,
            `its public headers directory ${directory} does not exist, so Package.swift declares no public headers for this target, and et prebuild cannot build the module headers of the framework without them.`,
            `Set publicHeadersPath on target "${target.name}" in Package.swift to the directory that holds its public headers, or add an include/ directory to the target.`
          )
        : manifestError(
            product.name,
            target.name,
            `the publicHeadersPath "${declared}" declared in Package.swift does not exist at ${directory}, and et prebuild builds the module headers of the framework from that directory.`,
            `Add that directory with the public headers of the target, or fix publicHeadersPath on target "${target.name}" in Package.swift.`
          );
    }
    directories.set(target.name, directory);
  }
  return directories;
}
