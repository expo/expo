import fs from 'fs';
import path from 'path';

import { findModulesAsync } from './autolinking/findModules';
import type { LinkingOptionsLoader } from './commands/autolinkingOptions';
import { scanDependenciesInSearchPath } from './dependencies';
import { createMemoizer } from './memoize';
import {
  buildVersionPrefix,
  getArtifactBases,
  getArtifactSuffixes,
  getRemoteArtifactKey,
  getSharedSpmDepBases,
  getSharedSpmDepSuffix,
  PREBUILT_FLAVORS,
  type ArtifactSuffixes,
  type PrebuiltFlavor,
} from './prebuiltArtifactPaths';
import { createReactNativeConfigAsync } from './reactNativeConfig';
import type { RNConfigDependency } from './reactNativeConfig/reactNativeConfig.types';
import { scanFilesRecursively } from './utils';

/** `remoteKey` is external-only: the artifact store is never written for internal
 * products, so a key for one would address something that cannot exist. */
export type PrebuiltArtifactFlavorPaths = ArtifactSuffixes & { remoteKey?: string };

export type PrebuiltSharedSpmDepLocator = Record<PrebuiltFlavor, string> & { bases: string[] };

/** Where a product's xcframeworks may live. Both flavors are always described,
 * because the CocoaPods integrator stages both and picks one inside Xcode. */
export type PrebuiltArtifactLocator = Record<PrebuiltFlavor, PrebuiltArtifactFlavorPaths> & {
  bases: string[];
  sharedSpmDeps: Record<string, PrebuiltSharedSpmDepLocator>;
};

export interface PrebuiltMetadataEntry extends PrebuiltProductFields {
  type: 'internal' | 'external';
  npmPackage: string;
  packageRoot: string;
  podspecDir: string;
  productName: string;
  artifact: PrebuiltArtifactLocator;
}

/** The fields read from a product's spm.config.json entry. Each needs a reader in
 * `PRODUCT_FIELD_READERS`, which the compiler enforces. */
export interface PrebuiltProductFields {
  /** The product is built from source only — the prebuild pipeline never
   * produces an XCFramework for it. Absent where it does. */
  sourceOnly?: boolean;
  /** The product exists only in the package's checked-in Package.swift: it has no CocoaPods pod
   * and no prebuild unit, so its entry names no pod. Absent where it does. */
  manifestOnly?: boolean;
  /** The product's iOS deployment floor as a plain version string ("16.4").
   * Absent where the config declares none this can read. */
  iosDeploymentTarget?: string;
  /** The SPM packages the product links. A consumer of the precompiled product
   * links each one as the XCFramework named after its `productName`, shipped
   * beside the product; a consumer building from source declares the package.
   * Absent where the product declares none this can render. */
  spmPackages?: PrebuiltSpmPackage[];
  /** Why the product cannot be linked with the SPM packages it declares: one sentence for each
   * entry `spmPackages` leaves out because this cannot read it, and one for two entries that
   * declare one package, which `spmPackages` keeps both of. A consumer must not link the product
   * while any is listed. Absent where there is none. */
  spmPackageProblems?: string[];
  /** The products of other npm packages the product depends on, from the `<package>/<product>`
   * entries of its `externalDependencies`. A consumer building it from source declares the
   * package of each one also built from source. Every product of expo-modules-core and
   * expo-modules-jsi is left out, the worklets products included: a source-built module reaches
   * those packages another way. Absent where none remain. */
  expoDependencies?: PrebuiltExpoDependency[];
  /** The gate deciding whether the product is linked at all, present whenever
   * the product declares one — a gate this could not read whole is a gate that
   * is never met, not an absent one. Absent where the product declares none. */
  autolinkWhen?: PrebuiltAutolinkWhen;
}

export type PrebuiltSpmVersion =
  | { exact: string }
  | { from: string }
  | { branch: string }
  | { revision: string };

export interface PrebuiltSpmPackage {
  url: string;
  productName: string;
  version: PrebuiltSpmVersion;
  /** The gate deciding whether a consumer links the package, kept as a product's
   * `autolinkWhen` is. Absent where the package declares none. */
  autolinkWhen?: PrebuiltAutolinkWhen;
  /** At most one build of the package with other manifest patches, linked in place of
   * the default one when its Podfile property is set to its `equals`. Absent where the
   * package declares none. */
  variants?: PrebuiltSpmPackageVariant[];
}

export interface PrebuiltSpmPackageVariant {
  name: string;
  when: { podfileProperty: string; equals: string };
}

export interface PrebuiltExpoDependency {
  npmPackage: string;
  productName: string;
}

/** A companion product's autolinking gate, as Ruby's
 * `companion_autolink_condition_met?` and its port in
 * `expo/scripts/spm/autolink-gate.js` evaluate it: the first subject the
 * condition declares decides it and the rest are never read — `podName` (a pod
 * this install emits), then `npmPackage` (a package the app autolinks), then
 * `podfileProperty` (set to `equals` when the condition declares one,
 * otherwise to anything but `disabledValue`). A condition declaring no subject
 * is never met, so an unreadable gate withholds its product rather than
 * releasing it. `disabledValue` and `equals` qualify only
 * `podfileProperty` and keep whatever the config gave them, of whatever type:
 * each is compared against a property value, never rendered, and narrowing it
 * would answer a comparison differently from CocoaPods.
 *
 * The comparison is strict equality, which agrees with Ruby's `!=` on every
 * scalar but not on containers — Ruby holds two equal-valued hashes equal
 * where JavaScript compares them by identity. A Podfile property is a string
 * in practice, so this limit is unreachable; do not close it with a deep
 * equality neither integration promises. */
export interface PrebuiltAutolinkWhen {
  podName?: string;
  npmPackage?: string;
  podfileProperty?: string;
  disabledValue?: unknown;
  equals?: unknown;
}

export type PrebuiltMetadataDocument = Record<string, PrebuiltMetadataEntry>;

export interface ResolvePrebuiltMetadataOptions {
  /** 'catalog' scans the expo repository's packages/ tree (app-independent);
   * 'app-plan' locates configs through the app's module resolution.
   * Defaults to 'catalog' inside an expo repository checkout, 'app-plan' elsewhere. */
  mode?: 'catalog' | 'app-plan';
  /** External products are published under `<packageVersion>/<reactNativeVersion>/<hermesVersion>`.
   * The package version is read per package during the scan; resolving the other two stays
   * with the caller until ENG-26089 single-sources them. Whenever one of the three is
   * missing, that package's candidates degrade to the unversioned ones, as Ruby does. */
  reactNativeVersion?: string | null;
  hermesVersion?: string | null;
  /** Searched before the local builds directory: replaces it for product artifacts, and
   * precedes it for shared SPM dependencies. Omit it to read `EXPO_PRECOMPILED_MODULES_PATH`,
   * the same variable the CocoaPods integrator reads; pass null to ignore that variable. */
  customModulesPath?: string | null;
}

/** The parts of the artifact grammar that are the same for every product in one run. */
interface ArtifactContext {
  localBuildsPath: string | null;
  customModulesPath: string | null;
  reactNativeVersion: string | null;
  hermesVersion: string | null;
}

/** Package identity as both discovery modes already report it. */
type DiscoveredPackages = Record<string, { path: string } | undefined>;

/** Resolves the prebuilt-modules metadata document (ENG-25370): the identity
 * join between npm packages, pods, and products, for internal and external
 * products. */
export async function resolvePrebuiltMetadataAsync(
  optionsLoader: LinkingOptionsLoader,
  {
    mode,
    reactNativeVersion,
    hermesVersion,
    customModulesPath,
  }: ResolvePrebuiltMetadataOptions = {}
): Promise<PrebuiltMetadataDocument> {
  return createMemoizer().withMemoizer(async () => {
    const appRoot = await optionsLoader.getAppRoot();
    const repoRoot = findExpoRepoRoot();
    const resolvedMode = mode ?? (repoRoot ? 'catalog' : 'app-plan');
    const packages =
      resolvedMode === 'catalog'
        ? await scanRepoPackagesAsync()
        : await findAppPackagesAsync(appRoot, optionsLoader);

    const artifactContext: ArtifactContext = {
      localBuildsPath: repoRoot ? getRepoLocalBuildsPath(repoRoot) : null,
      customModulesPath:
        customModulesPath !== undefined
          ? customModulesPath
          : (process.env.EXPO_PRECOMPILED_MODULES_PATH ?? null),
      reactNativeVersion: reactNativeVersion ?? null,
      hermesVersion: hermesVersion ?? null,
    };

    const entries: PrebuiltMetadataDocument = {};
    for (const name of Object.keys(packages).sort()) {
      const packageRoot = packages[name]?.path;
      if (packageRoot) {
        addInternalProducts(entries, packageRoot, artifactContext);
      }
    }

    const reactNativeConfig = await createReactNativeConfigAsync({
      autolinkingOptions: await optionsLoader.getPlatformOptions('ios'),
      appRoot,
      sourceDir: undefined,
    });
    await scanExternalConfigsAsync(reactNativeConfig.dependencies ?? {}, entries, artifactContext);

    return Object.fromEntries(
      Object.keys(entries)
        .sort()
        .map((podName) => [podName, entries[podName]!])
    );
  });
}

/** The expo repository root when this package runs from its packages/ checkout
 * (its own location is the same anchor used for external-configs below).
 * precompiled_modules.rb:1821 instead walks up from the app, so a checkout that
 * resolves this package outside packages/ (a pnpm store path) yields null here
 * while Ruby still finds the root. */
function findExpoRepoRoot(): string | null {
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  return fs.existsSync(path.join(repoRoot, 'packages', 'expo-modules-core', 'spm.config.json'))
    ? repoRoot
    : null;
}

/** The monorepo layout is private to this file, and goes away with catalog mode. */
function getRepoLocalBuildsPath(repoRoot: string): string {
  return path.join(repoRoot, 'packages', 'precompile', '.build');
}

/** Every package in the expo repository, whether or not an app depends on it. */
async function scanRepoPackagesAsync(): Promise<DiscoveredPackages> {
  const repoRoot = findExpoRepoRoot();
  if (!repoRoot) {
    throw new Error(
      'The prebuilt-metadata catalog requires an expo repository checkout. Use the app-plan mode for standalone projects.'
    );
  }
  return scanDependenciesInSearchPath(path.join(repoRoot, 'packages'));
}

/** Only the packages the app itself resolves. */
async function findAppPackagesAsync(
  appRoot: string,
  optionsLoader: LinkingOptionsLoader
): Promise<DiscoveredPackages> {
  return findModulesAsync({
    appRoot,
    autolinkingOptions: await optionsLoader.getPlatformOptions('apple'),
  });
}

function warnPrebuiltMetadata(what: string, why: string, next: string) {
  const sentences = [what, why, next].map((part) => part.trimEnd().replace(/\.$/, ''));
  // The SwiftPM sync runs this during an Xcode build; Xcode lists only lines that start with `warning:`.
  console.warn(`warning: [prebuilt-metadata] ${sentences.join('. ')}.`);
}

function readJsonFile(filePath: string): any | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  let contents: string;
  try {
    contents = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    warnPrebuiltMetadata(
      `Could not read ${filePath}`,
      `Reading the file failed (${error}), so the prebuilt metadata skips it`,
      'Check that the path is a readable file, then run the command again'
    );
    return null;
  }
  try {
    return JSON.parse(contents);
  } catch (error) {
    warnPrebuiltMetadata(
      `Could not read ${filePath}`,
      `The file is not valid JSON (${error}), so the prebuilt metadata skips it`,
      'Fix the JSON syntax in the file, then run the command again'
    );
    return null;
  }
}

const IOS_PLATFORM_RX = /^iOS\(\s*(?:["']([\d.]+)["']|\.v(\d+))\s*\)$/;

/**
 * The iOS floor of an spm.config.json `platforms` array, as a plain version
 * string: `iOS(.v15)` and `iOS("15.0")` are the same floor to every consumer, and
 * only a Package.swift can spell the case form. A declaration this cannot read is
 * no floor at all — a guessed deployment target is a compile error in someone
 * else's module.
 */
function readIosDeploymentTarget(platforms: unknown): string | undefined {
  if (!Array.isArray(platforms)) {
    return undefined;
  }
  for (const platform of platforms) {
    if (typeof platform !== 'string' || !platform.trim().startsWith('iOS(')) {
      continue;
    }
    const match = IOS_PLATFORM_RX.exec(platform.trim());
    return match == null ? undefined : (match[1] ?? `${match[2]}.0`);
  }
  return undefined;
}

const SPM_VERSION_KEYS = ['exact', 'from', 'branch', 'revision'] as const;

/** An SPM version requirement, when the entry declares exactly one this knows and
 * spells it as a string. Two requirements are as unrenderable as none. */
function readSpmVersion(version: unknown): PrebuiltSpmVersion | undefined {
  if (typeof version !== 'object' || version === null) {
    return undefined;
  }
  const declared = SPM_VERSION_KEYS.filter((key) => key in version);
  const requirement = declared.length === 1 ? declared[0] : undefined;
  if (requirement == null) {
    return undefined;
  }
  const value = (version as Record<string, unknown>)[requirement];
  return typeof value === 'string' ? ({ [requirement]: value } as PrebuiltSpmVersion) : undefined;
}

/** The SPM packages of a product, as the coordinates a generated manifest needs, and a problem
 * for each entry left out. An entry missing any of them, or naming one as an empty string, is
 * left out: a package declaration SwiftPM cannot resolve fails the whole graph. An entry naming
 * a package identity of its own is left out for the same reason — SwiftPM derives identity from
 * the URL, and no manifest can say otherwise. */
function readSpmPackages(spmPackages: unknown): {
  packages?: PrebuiltSpmPackage[];
  problems?: string[];
} {
  if (spmPackages == null) {
    return {};
  }
  if (!Array.isArray(spmPackages)) {
    return { problems: [`spmPackages is ${JSON.stringify(spmPackages)}, not a list.`] };
  }
  const packages: PrebuiltSpmPackage[] = [];
  const problems: string[] = [];
  spmPackages.forEach((entry: unknown, index) => {
    const read = readSpmPackage(entry);
    if (typeof read === 'string') {
      const productName = (entry as { productName?: unknown } | null)?.productName;
      const label = isNonEmptyString(productName)
        ? `spmPackages[${index}] ("${productName}")`
        : `spmPackages[${index}]`;
      problems.push(`${label} ${read}.`);
    } else {
      packages.push(read);
    }
  });
  const duplicate = spmPackageDuplicateProblem(spmPackages);
  if (duplicate != null) {
    problems.push(duplicate);
  }
  return {
    ...(packages.length > 0 && { packages }),
    ...(problems.length > 0 && { problems }),
  };
}

/** Two entries that declare one Swift package or one package product, as
 * `spmPackageDuplicateProblem` in expo/scripts/spm/autolink-gate.js finds them. */
function spmPackageDuplicateProblem(spmPackages: unknown[]): string | null {
  for (let later = 1; later < spmPackages.length; later++) {
    for (let earlier = 0; earlier < later; earlier++) {
      const shared = sharedSpmDeclaration(spmPackages[earlier], spmPackages[later]);
      if (shared != null) {
        return (
          `spmPackages[${earlier}] and spmPackages[${later}] both declare ${shared}. The app links one build of each ` +
          'package, so it could follow only one of the two entries, which can differ in their gate, variant or version. ' +
          'Declare it in one entry.'
        );
      }
    }
  }
  return null;
}

function sharedSpmDeclaration(a: unknown, b: unknown): string | null {
  const fieldsOf = (entry: unknown) =>
    typeof entry === 'object' && entry !== null ? (entry as Record<string, unknown>) : {};
  const [first, second] = [fieldsOf(a), fieldsOf(b)];
  const identity = spmPackageIdentity(first.url);
  if (identity !== '' && identity === spmPackageIdentity(second.url)) {
    return `the Swift package ${identity}`;
  }
  if (isNonEmptyString(first.productName) && first.productName === second.productName) {
    return `the package product ${first.productName}`;
  }
  return null;
}

/** The identity SwiftPM gives the package at `url`, which it compares without case: the last
 * path component, without a `.git` suffix. Empty for anything but a URL. */
function spmPackageIdentity(url: unknown): string {
  if (!isNonEmptyString(url)) {
    return '';
  }
  return url
    .replace(/\/+$/, '')
    .split('/')
    .pop()!
    .replace(/\.git$/, '')
    .toLowerCase();
}

/** The package an entry declares, or what keeps it from declaring one. */
function readSpmPackage(entry: unknown): PrebuiltSpmPackage | string {
  if (typeof entry !== 'object' || entry === null) {
    return 'is not an object';
  }
  const { url, productName, version, variants, autolinkWhen } = entry as Record<string, unknown>;
  if (!isNonEmptyString(productName)) {
    return 'has no productName';
  }
  if (!isNonEmptyString(url)) {
    return 'has no url';
  }
  const requirement = readSpmVersion(version);
  if (requirement == null) {
    return 'declares no version requirement this can read (exactly one of exact, from, branch or revision, as a string)';
  }
  if ('packageName' in entry) {
    return 'names a packageName, which SwiftPM derives from the url instead';
  }
  const gateProblem = spmAutolinkWhenProblem(autolinkWhen);
  if (gateProblem != null) {
    return gateProblem;
  }
  const declared: PrebuiltSpmPackage = {
    url,
    productName,
    version: requirement,
    ...(autolinkWhen != null && { autolinkWhen: { ...(autolinkWhen as PrebuiltAutolinkWhen) } }),
  };
  if (variants === undefined) {
    return declared;
  }
  if (!Array.isArray(variants)) {
    return `has a "variants" of ${JSON.stringify(variants)}, not a list (a package without variants leaves "variants" out)`;
  }
  if (variants.length > 1) {
    return (
      `declares ${variants.length} variants, and an SPM package can declare at most one variant: the app links one build ` +
      'of a package, so of two variants it would link the first one selected, while a gate on the Podfile property of the ' +
      'other could leave out a package that build still needs (keep one variant)'
    );
  }
  if (!variants.every(isSpmPackageVariant)) {
    return (
      'declares a variant this cannot read (it needs a name of at most 128 letters, digits, "_", ".", "+" and "-", ' +
      'starting with a letter, digit or "_", without "..", a when with only a podfileProperty and equals, as strings, ' +
      'and a list of manifestPatches)'
    );
  }
  // A variant's manifest patches matter only to the build.
  const readVariants = variants.map(({ name, when: { podfileProperty, equals } }) => ({
    name,
    when: { podfileProperty, equals },
  }));
  return { ...declared, variants: readVariants };
}

function isSpmPackageVariant(variant: unknown): variant is PrebuiltSpmPackageVariant {
  if (typeof variant !== 'object' || variant === null) {
    return false;
  }
  const { name, when, manifestPatches } = variant as Record<string, unknown>;
  if (
    !isSpmPackageVariantName(name) ||
    typeof when !== 'object' ||
    when === null ||
    !Array.isArray(manifestPatches)
  ) {
    return false;
  }
  const { podfileProperty, equals, ...otherKeys } = when as Record<string, unknown>;
  return (
    isNonEmptyString(podfileProperty) &&
    typeof equals === 'string' &&
    Object.keys(otherKeys).length === 0
  );
}

/** The rule of tools/src/prebuilds/SPMIdentifier.ts, which names the prebuilt variant's directory. */
const SAFE_SPM_IDENTIFIER = /^[A-Za-z0-9_][A-Za-z0-9_.+-]{0,127}$/;

/** A variant's name becomes one directory name in the paths of its build, so it must not hold a
 * separator or `..`. */
function isSpmPackageVariantName(name: unknown): name is string {
  return typeof name === 'string' && SAFE_SPM_IDENTIFIER.test(name) && !name.includes('..');
}

const SPM_AUTOLINK_WHEN_KEYS = ['podfileProperty', 'disabledValue', 'equals'];

/** What keeps a SwiftPM build from evaluating an SPM package's gate, which only a Podfile
 * property can decide; null when it can, or when the package declares none. */
function spmAutolinkWhenProblem(condition: unknown): string | null {
  if (condition == null) {
    return null;
  }
  if (typeof condition !== 'object' || Array.isArray(condition)) {
    return 'has an autolinkWhen that is not an object (gate it on a podfileProperty, with a disabledValue or equals)';
  }
  const unsupportedKeys = Object.keys(condition).filter(
    (key) => !SPM_AUTOLINK_WHEN_KEYS.includes(key)
  );
  if (unsupportedKeys.length > 0) {
    return (
      `gates its linking on ${unsupportedKeys.join(', ')}, which a SwiftPM build never evaluates for an SPM package, so the gate could never be met ` +
      '(gate it on a podfileProperty, with a disabledValue or equals, instead)'
    );
  }
  if (!isNonEmptyString((condition as Record<string, unknown>).podfileProperty)) {
    return 'has an autolinkWhen without a podfileProperty name to test (gate it on a podfileProperty, with a disabledValue or equals)';
  }
  if ('disabledValue' in condition && 'equals' in condition) {
    return 'has an autolinkWhen with both a disabledValue and an equals, so it is not clear whether the package is opt-out or opt-in (give it a disabledValue or equals, not both)';
  }
  const nonString = ['disabledValue', 'equals'].find(
    (key) => key in condition && typeof (condition as Record<string, unknown>)[key] !== 'string'
  );
  if (nonString != null) {
    return `has an autolinkWhen whose ${nonString} is not a string, so it would never match a Podfile property value (give it the value as a string)`;
  }
  return null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

const PACKAGES_EVERY_MODULE_REACHES = new Set(['expo-modules-core', 'expo-modules-jsi']);

/** `@scope/package/Product` or `package/Product`, as the prebuild pipeline splits them. The scope
 * and the package take only the characters npm allows in a package name. */
const EXPO_DEPENDENCY = /^((?:@[\w.~-]+\/)?[\w.~-]+)\/([^\s/]+)$/;

const RESERVED_NPM_NAMES = new Set(['node_modules', 'favicon.ico']);

/** Whether `validate-npm-package-name`, which create-expo-module checks names with, accepts
 * `name` as the name of an existing package. */
function isNpmPackageName(name: string): boolean {
  if (name.startsWith('@')) {
    return !name.split('/')[1]!.startsWith('.');
  }
  return !/^[._]/.test(name) && !RESERVED_NPM_NAMES.has(name.toLowerCase());
}

function readExpoDependency(entry: unknown): PrebuiltExpoDependency | null {
  const match = typeof entry === 'string' ? EXPO_DEPENDENCY.exec(entry) : null;
  return match != null && isNpmPackageName(match[1]!)
    ? { npmPackage: match[1]!, productName: match[2]! }
    : null;
}

function readExpoDependencies(externalDependencies: unknown): PrebuiltExpoDependency[] | undefined {
  if (!Array.isArray(externalDependencies)) {
    return undefined;
  }
  const dependencies = new Map<string, PrebuiltExpoDependency>();
  for (const dependency of externalDependencies.map(readExpoDependency)) {
    if (dependency != null && !PACKAGES_EVERY_MODULE_REACHES.has(dependency.npmPackage)) {
      dependencies.set(`${dependency.npmPackage}/${dependency.productName}`, dependency);
    }
  }
  return dependencies.size > 0 ? [...dependencies.values()] : undefined;
}

const AUTOLINK_WHEN_SUBJECTS = ['podName', 'npmPackage', 'podfileProperty'] as const;

type AutolinkWhenSubject = (typeof AUTOLINK_WHEN_SUBJECTS)[number];

function isAutolinkWhenSubject(key: string): key is AutolinkWhenSubject {
  return (AUTOLINK_WHEN_SUBJECTS as readonly string[]).includes(key);
}

/** The autolinking gate a product declares, keeping only the keys an evaluator
 * reads. A declared gate always survives as a condition, even an empty one:
 * both evaluators answer "not met" for a condition naming no subject, so
 * dropping the key here would link under SwiftPM what CocoaPods leaves out —
 * the parity this document exists to keep. */
function readAutolinkWhen(
  condition: unknown,
  podName: string,
  configPath: string
): PrebuiltAutolinkWhen | undefined {
  if (condition == null) {
    return undefined;
  }
  if (typeof condition !== 'object' || Array.isArray(condition)) {
    warnUnreadableAutolinkWhen(
      podName,
      configPath,
      [`is ${Array.isArray(condition) ? 'an array' : `a ${typeof condition}`}, not an object`],
      false
    );
    return {};
  }

  const declared: PrebuiltAutolinkWhen = {};
  const unread: string[] = [];
  for (const [key, value] of Object.entries(condition as Record<string, unknown>)) {
    if (key === 'disabledValue' || key === 'equals') {
      declared[key] = value;
      continue;
    }
    if (isAutolinkWhenSubject(key) && typeof value === 'string') {
      declared[key] = value;
      continue;
    }
    unread.push(key);
  }

  const hasSubject = AUTOLINK_WHEN_SUBJECTS.some((subject) => declared[subject] != null);
  const problems =
    unread.length > 0 ? [`declares ${unread.join(', ')}, which this cannot read`] : [];
  if ('disabledValue' in declared && 'equals' in declared) {
    problems.push('declares both disabledValue and equals, so equals decides');
  }
  if (!hasSubject) {
    problems.push('names no podName, npmPackage, or podfileProperty to test');
  }
  if (problems.length > 0) {
    warnUnreadableAutolinkWhen(podName, configPath, problems, hasSubject);
  }
  return declared;
}

/** A gate nobody warns about fails silently: the module is simply missing from
 * the build, with no diagnostic anywhere naming the condition that withheld it. */
function warnUnreadableAutolinkWhen(
  podName: string,
  configPath: string,
  problems: string[],
  hasSubject: boolean
) {
  warnPrebuiltMetadata(
    `The autolinkWhen condition of ${podName} in ${configPath} ${problems.join(' and ')}`,
    hasSubject
      ? 'The rest of the condition still decides the gate'
      : 'A condition naming no subject is never met, so the product is left out of the build',
    'Check the condition for a typo, and use only podName, npmPackage, podfileProperty, and one of disabledValue or equals, and give podName, npmPackage, and podfileProperty string values'
  );
}

/** An spm.config.json product as parsed; nothing beyond its names is trusted. */
interface SpmConfigProduct {
  podName?: string;
  name?: string;
  [key: string]: unknown;
}

interface ProductContext {
  podName: string;
  configPath: string;
}

type ProductFieldReaders = {
  [Field in keyof PrebuiltProductFields]-?: (
    product: SpmConfigProduct,
    context: ProductContext
  ) => PrebuiltProductFields[Field];
};

/** Declaration order is the document's key order. */
const PRODUCT_FIELD_READERS: ProductFieldReaders = {
  sourceOnly: (product) => (product.sourceOnly === true ? true : undefined),
  manifestOnly: (product) => (product.manifestOnly === true ? true : undefined),
  iosDeploymentTarget: (product) => readIosDeploymentTarget(product.platforms),
  spmPackages: (product) => readSpmPackages(product.spmPackages).packages,
  spmPackageProblems: (product) => readSpmPackages(product.spmPackages).problems,
  expoDependencies: (product) => readExpoDependencies(product.externalDependencies),
  autolinkWhen: (product, { podName, configPath }) =>
    readAutolinkWhen(product.autolinkWhen, podName, configPath),
};

function readProductFields(
  product: SpmConfigProduct,
  context: ProductContext
): PrebuiltProductFields {
  const fields: Record<string, unknown> = {};
  for (const [field, read] of Object.entries(PRODUCT_FIELD_READERS)) {
    const value = read(product, context);
    if (value !== undefined) {
      fields[field] = value;
    }
  }
  return fields as PrebuiltProductFields;
}

type ProductSource = PackageIdentity & {
  podspecDir: (podName: string) => string;
  configPath: string;
};

function addProducts(
  entries: PrebuiltMetadataDocument,
  config: { products?: SpmConfigProduct[] } | null,
  source: ProductSource,
  artifactContext: ArtifactContext
) {
  const { configPath } = source;
  // Like Ruby, a config that fails mid-processing is warned about and skipped.
  try {
    for (const product of config?.products ?? []) {
      const podName = product.podName;
      if (podName == null) {
        continue;
      }
      const productName = product.name || podName;
      entries[podName] = {
        type: source.type,
        npmPackage: source.npmPackage,
        packageRoot: source.packageRoot,
        podspecDir: source.podspecDir(podName),
        productName,
        artifact: buildArtifactLocator({ ...source, productName, product }, artifactContext),
        ...readProductFields(product, { podName, configPath }),
      };
    }
  } catch (error) {
    warnPrebuiltMetadata(
      `Could not process ${configPath}: ${error}`,
      'The config does not have the expected shape, so some or all of its products are left out of the prebuilt metadata',
      'Make `products` an array of objects'
    );
  }
}

function addInternalProducts(
  entries: PrebuiltMetadataDocument,
  packageRoot: string,
  artifactContext: ArtifactContext
) {
  const configPath = path.join(packageRoot, 'spm.config.json');
  const config = readJsonFile(configPath);
  if (!config) {
    return;
  }
  // Both resolvers synthesize a name from the directory when package.json cannot be
  // read, so the npm name is only trustworthy from the manifest itself. Like Ruby,
  // skip the config rather than emit a name derived from the path.
  const npmPackage = readJsonFile(path.join(packageRoot, 'package.json'))?.name;
  if (!npmPackage) {
    return;
  }
  addProducts(
    entries,
    config,
    {
      type: 'internal',
      npmPackage,
      packageRoot,
      versionPrefix: null,
      podspecDir: (podName) => resolvePodspecDir(packageRoot, podName),
      configPath,
    },
    artifactContext
  );
}

/** Podspecs live in `ios/` unless the package keeps one at its root. */
function resolvePodspecDir(packageRoot: string, podName: string): string {
  return !fs.existsSync(path.join(packageRoot, 'ios', `${podName}.podspec`)) &&
    fs.existsSync(path.join(packageRoot, `${podName}.podspec`))
    ? packageRoot
    : path.join(packageRoot, 'ios');
}

async function scanExternalConfigsAsync(
  dependencies: Record<string, RNConfigDependency>,
  entries: PrebuiltMetadataDocument,
  artifactContext: ArtifactContext
) {
  const externalConfigsDir = path.join(__dirname, '..', 'external-configs', 'ios');
  for await (const file of scanFilesRecursively(externalConfigsDir, undefined, true)) {
    if (file.name !== 'spm.config.json') {
      continue;
    }
    const npmPackage = path.relative(externalConfigsDir, file.parentPath).split(path.sep).join('/');
    const dependency = dependencies[npmPackage];
    if (!dependency?.root) {
      continue;
    }
    const packageRoot = dependency.root;
    // precompiled_modules.rb:1564,1570-1573: the version react-native config reports for
    // the installed package wins, its manifest is the fallback.
    const packageVersion: string | undefined =
      dependency.platforms?.ios?.version ??
      readJsonFile(path.join(packageRoot, 'package.json'))?.version;
    const versionPrefix = buildVersionPrefix(
      packageVersion,
      artifactContext.reactNativeVersion,
      artifactContext.hermesVersion
    );
    addProducts(
      entries,
      readJsonFile(file.path),
      {
        type: 'external',
        npmPackage,
        packageRoot,
        versionPrefix,
        podspecDir: () => packageRoot,
        configPath: file.path,
      },
      artifactContext
    );
  }
}

/** The version prefix is per package, since external packages are versioned independently
 * of each other. Internal products are never published under one, so their variant admits
 * nothing else. */
type PackageIdentity = { npmPackage: string; packageRoot: string } & (
  | { type: 'internal'; versionPrefix: null }
  | { type: 'external'; versionPrefix: string | null }
);

type ProductIdentity = PackageIdentity & { productName: string; product: SpmConfigProduct };

function byFlavor<T>(build: (flavor: PrebuiltFlavor) => T): Record<PrebuiltFlavor, T> {
  return Object.fromEntries(PREBUILT_FLAVORS.map((flavor) => [flavor, build(flavor)])) as Record<
    PrebuiltFlavor,
    T
  >;
}

function buildArtifactLocator(
  { type, npmPackage, packageRoot, productName, product, versionPrefix }: ProductIdentity,
  { localBuildsPath, customModulesPath }: ArtifactContext
): PrebuiltArtifactLocator {
  const common = { npmPackage, packageRoot, customModulesPath, localBuildsPath };
  return {
    bases: getArtifactBases(
      type === 'external' ? { ...common, type, versionPrefix } : { ...common, type: 'internal' }
    ),
    ...byFlavor((flavor) => ({
      ...getArtifactSuffixes(productName, flavor),
      ...(type === 'external' && {
        remoteKey: getRemoteArtifactKey(npmPackage, versionPrefix, productName, flavor),
      }),
    })),
    sharedSpmDeps: Object.fromEntries(
      sharedSpmDepNames(product).map((depName) => [
        depName,
        {
          bases: getSharedSpmDepBases(depName, { packageRoot, customModulesPath, localBuildsPath }),
          ...byFlavor((flavor) => getSharedSpmDepSuffix(depName, flavor)),
        },
      ])
    ),
  };
}

/** Mirrors precompiled_modules.rb: the shared xcframeworks a product bundles are the
 * product names of its SPM packages. */
function sharedSpmDepNames(product: SpmConfigProduct): string[] {
  if (!Array.isArray(product.spmPackages)) {
    return [];
  }
  return product.spmPackages
    .map((spmPackage: unknown) => (spmPackage as { productName?: unknown } | null)?.productName)
    .filter((name): name is string => typeof name === 'string' && name !== '');
}
