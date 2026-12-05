/**
 * Run-scope pipeline steps: validation, discovery, and cache cleaning.
 *
 * Also hosts helper functions moved from PrebuildPackages.ts:
 *  - sortPackagesByDependencies
 *  - expandWithUnbuiltDependencies
 *  - resolveFlavorTemplatedPath
 *  - CACHE_DEPS
 */
import chalk from 'chalk';
import fs from 'fs';
import fsExtra from 'fs-extra';
import { isDeepStrictEqual } from 'node:util';
import path from 'path';
import { globSync } from 'tinyglobby';

import { PACKAGES_DIR } from '../../Constants';
import logger from '../../Logger';
import { getPackageByName } from '../../Packages';
import { getBundledVersionsAsync } from '../../ProjectVersions';
import { Artifacts } from '../Artifacts';
import {
  getSiblingProductNames,
  listCheckedInTargetInputs,
  resolveCheckedInManifestAsync,
  resolveCheckedInManifestRoot,
} from '../CheckedInManifest';
import { Dependencies } from '../Dependencies';
import type { SPMPackageSource } from '../ExternalPackage';
import { getExternalPackageByProductName, isExternalPackage } from '../ExternalPackage';
import { Frameworks } from '../Frameworks';
import { withPackageLocalBuildPath } from '../PackageLocalBuild';
import type { BuildFlavor } from '../Prebuilder.types';
import { buildSharedSPMDependencyAsync, getSharedSPMDepStorageName } from '../SPMBuild';
import type { SPMPackageDependencyConfig, SPMProduct, SPMTarget } from '../SPMConfig.types';
import { getTargetExcludePatterns } from '../SPMGenerator';
import {
  getVersionsInfoAsync,
  resolveFrameworkTargetPath,
  setForceNonInteractive,
  validateAllPodNamesAsync,
  verifyAllPackagesAsync,
  verifyLocalTarballPathsIfSetAsync,
} from '../Utils';
import { resolveInstalledPackage } from '../resolvePackage';
import type { PrebuildContext } from './Context';
import type { Step } from './Types';

// The SwiftPM plugin applies the same rule at sync time; one implementation keeps them identical.
const {
  spmPackageConditionProblem,
  spmPackageDuplicateProblem,
  spmPackageSwitchProblem,
}: {
  spmPackageConditionProblem(spmPackage: SPMPackageDependencyConfig): string | null;
  spmPackageDuplicateProblem(spmPackages: SPMPackageDependencyConfig[]): string | null;
  spmPackageSwitchProblem(spmPackages: SPMPackageDependencyConfig[]): string | null;
} = require(path.join(PACKAGES_DIR, 'expo/scripts/spm/autolink-gate'));

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Standard external dependencies that come from the cache (not from other packages).
 */
export const CACHE_DEPS = new Set(['ReactNativeDependencies', 'React', 'Hermes']);

// ---------------------------------------------------------------------------
// Helper: rebindExternalPackagesToBundledVersions
// ---------------------------------------------------------------------------

/**
 * Rebinds each external package's `path` / `packageVersion` to the install in
 * any monorepo workspace whose version satisfies `packages/expo/bundledNativeModules.json`
 * — the canonical SDK manifest end users resolve against via `expo install`.
 * Packages absent from the bundled map are left untouched. Throws when a
 * bundled-listed package has no satisfying install anywhere in the workspace.
 */
export function rebindExternalPackagesToBundledVersions(
  externalPackages: SPMPackageSource[],
  bundledNativeModules: Record<string, string>,
  resolve: (name: string, range: string) => { path: string; version: string } | null
): void {
  for (const pkg of externalPackages) {
    const range = bundledNativeModules[pkg.packageName];
    if (!range) continue;
    const resolved = resolve(pkg.packageName, range);
    if (!resolved) {
      throw new Error(
        `No installed version of "${pkg.packageName}" in the monorepo satisfies ${range} ` +
          `(from packages/expo/bundledNativeModules.json — the canonical SDK manifest for ` +
          `"expo install" and create-expo templates). Without a satisfying install, the ` +
          `prebuilt XCFramework would be invisible to precompiled_modules.rb at end-user ` +
          `pod install. Fix: add "${pkg.packageName}" to some workspace at a version ` +
          `satisfying ${range} and run "pnpm install".`
      );
    }
    pkg.path = resolved.path;
    pkg.packageVersion = resolved.version;
  }
}

// ---------------------------------------------------------------------------
// Helper: resolveFlavorTemplatedPath
// ---------------------------------------------------------------------------

/**
 * Resolves a local tarball path, substituting `{flavor}` with the current build flavor.
 * If the path contains no `{flavor}` placeholder, it is used as-is.
 */
export function resolveFlavorTemplatedPath(
  templatePath: string | undefined,
  flavor: BuildFlavor
): string | undefined {
  if (!templatePath) {
    return undefined;
  }
  return templatePath.replace(/\{flavor\}/gi, flavor);
}

// ---------------------------------------------------------------------------
// Helper: sortPackagesByDependencies
// ---------------------------------------------------------------------------

export interface TopologicalSortResult {
  sorted: SPMPackageSource[];
  /** packageName → set of packageNames it depends on (within the build set) */
  dependsOn: Map<string, Set<string>>;
}

/**
 * Sorts packages in topological order based on their externalDependencies.
 * Packages with no dependencies come first, followed by packages that depend on them.
 * Also returns the dependency map for use by the parallel scheduler.
 */
export function sortPackagesByDependencies(packages: SPMPackageSource[]): TopologicalSortResult {
  // Build a map of package name -> Package
  const packageMap = new Map<string, SPMPackageSource>();
  for (const pkg of packages) {
    packageMap.set(pkg.packageName, pkg);
  }

  // Build a map of product name -> package name
  // This is needed because external packages reference each other by product name
  // (e.g., "RNWorklets") rather than package name (e.g., "react-native-worklets")
  // Source-only products are excluded — they are never built as xcframeworks,
  // so other products cannot depend on them as binary dependencies.
  const productToPackage = new Map<string, string>();
  for (const pkg of packages) {
    try {
      const spmConfig = pkg.getSwiftPMConfiguration();
      for (const product of spmConfig.products) {
        if (product.sourceOnly) continue;
        productToPackage.set(product.name, pkg.packageName);
      }
    } catch {
      // If we can't read the config, skip
    }
  }

  // Build dependency graph: package name -> set of package names it depends on
  const dependsOn = new Map<string, Set<string>>();

  for (const pkg of packages) {
    const deps = new Set<string>();
    try {
      const spmConfig = pkg.getSwiftPMConfiguration();
      for (const product of spmConfig.products) {
        // Source-only products are not built, so their externalDependencies
        // do not influence prebuild ordering.
        if (product.sourceOnly) continue;
        if (product.externalDependencies) {
          for (const dep of product.externalDependencies) {
            // Dependencies can be "package-name" or "package-name/ProductName"
            // or "@scope/package-name/ProductName" or just "ProductName"
            let packageName: string;
            if (dep.includes('/')) {
              // Handle scoped packages: @expo/ui/ExpoUI -> @expo/ui
              const parts = dep.split('/');
              packageName = parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
            } else {
              // Could be a bare product name (e.g., "RNWorklets") or a package name
              // Try to resolve as product name first, fallback to literal
              packageName = productToPackage.get(dep) ?? dep;
            }
            // Only track dependencies that are in our build set, and ignore
            // intra-package product references (a product depending on another
            // product within the same package is not a build-order dependency).
            if (packageMap.has(packageName) && packageName !== pkg.packageName) {
              deps.add(packageName);
            }
          }
        }
      }
    } catch {
      // If we can't read the config, assume no dependencies
    }
    dependsOn.set(pkg.packageName, deps);
  }

  // Topological sort using Kahn's algorithm
  const sorted: SPMPackageSource[] = [];
  const inDegree = new Map<string, number>();

  // Calculate in-degrees (number of dependencies each package has within our build set)
  for (const [name, deps] of dependsOn) {
    inDegree.set(name, deps.size);
  }

  // Find all packages with no dependencies (in-degree 0)
  const queue: string[] = [];
  for (const [name, degree] of inDegree) {
    if (degree === 0) {
      queue.push(name);
    }
  }

  // Process queue
  while (queue.length > 0) {
    const name = queue.shift()!;
    const pkg = packageMap.get(name);
    if (pkg) {
      sorted.push(pkg);
    }

    // For each package that depends on this one, decrement its in-degree
    for (const [otherName, deps] of dependsOn) {
      if (deps.has(name)) {
        const newDegree = (inDegree.get(otherName) ?? 1) - 1;
        inDegree.set(otherName, newDegree);
        if (newDegree === 0) {
          queue.push(otherName);
        }
      }
    }
  }

  // If we didn't get all packages, there's a cycle - report it and return original order
  if (sorted.length !== packageMap.size) {
    const sortedNames = new Set(sorted.map((p) => p.packageName));
    const unsortedPackages = [...packageMap.keys()].filter((name) => !sortedNames.has(name));

    logger.warn(`⚠️  Circular dependency detected in packages, building in original order`);
    logger.warn(`   Packages involved in cycle: ${chalk.yellow(unsortedPackages.join(', '))}`);

    for (const pkgName of unsortedPackages) {
      const deps = dependsOn.get(pkgName);
      if (deps && deps.size > 0) {
        const cycleDeps = [...deps].filter((d) => unsortedPackages.includes(d));
        if (cycleDeps.length > 0) {
          logger.warn(
            `   ${chalk.cyan(pkgName)} depends on: ${chalk.yellow(cycleDeps.join(', '))}`
          );
        }
      }
    }

    return { sorted: [...packageMap.values()], dependsOn };
  }

  // Log the build order if it differs from input
  const originalOrder = [...packageMap.keys()].join(', ');
  const sortedOrder = sorted.map((p) => p.packageName).join(', ');
  if (originalOrder !== sortedOrder) {
    logger.info(`📋 Build order (sorted by dependencies):\n${chalk.cyan(sortedOrder)}`);
  }

  return { sorted, dependsOn };
}

// ---------------------------------------------------------------------------
// Helper: dependency framework status
// ---------------------------------------------------------------------------

type DependencyFrameworkStatus =
  | { status: 'fresh' }
  | { status: 'missing'; flavor: BuildFlavor }
  | { status: 'stale'; flavor: BuildFlavor }
  | { status: 'unknown-inputs'; reason: string };

type NewestProductInput = { mtimeMs: number } | { unknownReason: string };

function getPathMtimeMs(filePath: string): number {
  try {
    return fs.statSync(filePath).mtimeMs;
  } catch {
    // Unreadable input → force a rebuild rather than silently passing as fresh.
    return Number.POSITIVE_INFINITY;
  }
}

function getFrameworkMtimeMs(frameworkPath: string): number {
  // Info.plist is rewritten on each build; without it the bundle is stale.
  const infoPlistPath = path.join(frameworkPath, 'Info.plist');
  try {
    return fs.statSync(infoPlistPath).mtimeMs;
  } catch {
    return 0;
  }
}

function getSourceTargetPath(pkg: SPMPackageSource, target: SPMTarget): string | null {
  if (target.type === 'framework') {
    return resolveFrameworkTargetPath(pkg.path, target);
  }

  // Source targets of a package with a checked-in Package.swift are never listed here, and a
  // pathless one without it already forced a rebuild, so no freshness decision rests on this null.
  if (!target.path) return null;

  const isBuildArtifact = target.path.startsWith('.build/');
  const targetRoot = isBuildArtifact ? pkg.buildPath : pkg.path;
  const targetPath = isBuildArtifact ? target.path.slice('.build/'.length) : target.path;
  return path.resolve(targetRoot, targetPath);
}

function collectTargetInputPaths(pkg: SPMPackageSource, target: SPMTarget): string[] {
  const targetSourcePath = getSourceTargetPath(pkg, target);
  if (!targetSourcePath || !fs.existsSync(targetSourcePath)) {
    return [];
  }

  if (target.type === 'framework') {
    return [targetSourcePath];
  }

  return globSync('**/*', {
    cwd: targetSourcePath,
    ignore: getTargetExcludePatterns(target),
    onlyFiles: true,
  }).map((file) => path.join(targetSourcePath, file));
}

/**
 * Whether a non-framework target omits `path` with no checked-in manifest to supply the layout —
 * a config error, and one this check has to catch itself. The error SPMGenerator raises for it is
 * only reached by building the package, which a product judged fresh never is.
 * Framework targets are exempt: `resolveFrameworkTargetPath` derives their path from the flavor.
 */
function hasPathlessSourceTarget(product: SPMProduct): boolean {
  return product.targets.some((target) => target.type !== 'framework' && !target.path);
}

function getResourceInputPaths(pkg: SPMPackageSource, product: SPMProduct): string[] {
  return product.targets.flatMap((target) =>
    target.type === 'framework'
      ? []
      : (target.resources ?? []).flatMap((resource) =>
          globSync(resource.path, { expandDirectories: false, cwd: pkg.path, onlyFiles: true }).map(
            (file) => path.join(pkg.path, file)
          )
        )
  );
}

/**
 * A package with a checked-in Package.swift takes its source targets from the manifest alone, so
 * a `path` left behind in its converted config cannot name a source root the build never reads.
 * Inputs that cannot be listed yield a reason instead of an mtime, so they never read as fresh;
 * building the package reports the underlying error in full.
 */
async function getNewestProductInputAsync(
  pkg: SPMPackageSource,
  product: SPMProduct
): Promise<NewestProductInput> {
  const inputPaths = [path.join(pkg.path, 'package.json'), path.join(pkg.path, 'spm.config.json')];
  const frameworkTargets = product.targets.filter((target) => target.type === 'framework');
  const checkedInRoot = resolveCheckedInManifestRoot(pkg);

  if (checkedInRoot) {
    let targets;
    try {
      targets = await resolveCheckedInManifestAsync(
        checkedInRoot,
        product,
        getSiblingProductNames(pkg, product)
      );
    } catch {
      return { unknownReason: 'its checked-in Package.swift could not be resolved' };
    }
    let targetInputs;
    try {
      targetInputs = targets.flatMap(listCheckedInTargetInputs);
    } catch {
      return { unknownReason: 'the files its checked-in Package.swift names could not be listed' };
    }
    inputPaths.push(
      path.join(checkedInRoot, 'Package.swift'),
      ...targetInputs,
      ...frameworkTargets.flatMap((target) => collectTargetInputPaths(pkg, target))
    );
  } else {
    if (hasPathlessSourceTarget(product)) {
      return { unknownReason: 'a target declares no "path" in spm.config.json' };
    }
    inputPaths.push(
      ...product.targets.flatMap((target) => collectTargetInputPaths(pkg, target)),
      ...getResourceInputPaths(pkg, product)
    );
  }

  return { mtimeMs: Math.max(...inputPaths.map(getPathMtimeMs)) };
}

async function getDependencyFrameworkStatusAsync(
  pkg: SPMPackageSource,
  product: SPMProduct,
  buildFlavors: BuildFlavor[]
): Promise<DependencyFrameworkStatus> {
  const newestInput = await getNewestProductInputAsync(pkg, product);

  for (const flavor of buildFlavors) {
    const frameworkPath = Frameworks.findFrameworkAtAnyVersion(pkg.buildPath, product.name, flavor);
    if (!frameworkPath) {
      return { status: 'missing', flavor };
    }

    if ('unknownReason' in newestInput) {
      return { status: 'unknown-inputs', reason: newestInput.unknownReason };
    }

    if (getFrameworkMtimeMs(frameworkPath) < newestInput.mtimeMs) {
      return { status: 'stale', flavor };
    }
  }

  return { status: 'fresh' };
}

// ---------------------------------------------------------------------------
// Helper: expandWithUnbuiltDependencies
// ---------------------------------------------------------------------------

type DependencyExpansionOptions = {
  buildFlavors?: BuildFlavor[];
  clean?: boolean;
  resolvePackageByName?: (packageName: string) => SPMPackageSource | null;
};

/**
 * Expands the package list to include unbuilt dependencies.
 * When a package depends on another monorepo package (via externalDependencies)
 * and that dependency's xcframework doesn't exist yet, it's automatically added
 * to the build set so the build can succeed without manual intervention.
 */
export async function expandWithUnbuiltDependencies(
  packages: SPMPackageSource[],
  options: DependencyExpansionOptions = {}
): Promise<SPMPackageSource[]> {
  const buildFlavors = options.buildFlavors ?? ['Debug', 'Release'];
  const resolvePackageByName = options.resolvePackageByName ?? getPackageByName;
  const packagesByName = new Map(packages.map((p) => [p.packageName, p]));
  const added = new Map<string, SPMPackageSource>();

  // Iterate until no new packages are discovered
  let changed = true;
  while (changed) {
    changed = false;
    const currentSet = [...packagesByName.values(), ...added.values()];

    for (const pkg of currentSet) {
      let spmConfig;
      try {
        spmConfig = pkg.getSwiftPMConfiguration();
      } catch {
        continue;
      }

      for (const product of spmConfig.products) {
        // Source-only products are never built, so their externalDependencies
        // do not need to be present in the build set.
        if (product.sourceOnly) continue;
        if (!product.externalDependencies) continue;

        for (const dep of product.externalDependencies) {
          let depPackageName: string;
          let depProductName: string;

          if (dep.includes('/')) {
            // Parse package name and product name (handle scoped: @expo/ui/ExpoUI)
            const parts = dep.split('/');
            const isScoped = parts[0].startsWith('@');
            depPackageName = isScoped ? `${parts[0]}/${parts[1]}` : parts[0];
            depProductName = isScoped ? parts[2] : parts[1];
          } else {
            // Bare product name (e.g., "RNWorklets")
            // Resolve to package via external package configs
            const externalPkg = getExternalPackageByProductName(dep);
            if (!externalPkg) continue;
            depPackageName = externalPkg.packageName;
            depProductName = dep;
          }

          // Skip cache deps and deps already in the build set
          if (CACHE_DEPS.has(depPackageName)) continue;
          if (packagesByName.has(depPackageName) || added.has(depPackageName)) continue;

          // Resolve the dep package once — needed for both the customBuild check
          // and the auto-add below.
          const depPkg = resolvePackageByName(depPackageName);
          if (!depPkg) continue;
          let depConfig;
          try {
            depConfig = depPkg.getSwiftPMConfiguration();
          } catch {
            continue;
          }

          // customBuild products own their staleness signal (their build script
          // hashes its own inputs and no-ops on cache hit). Always include them
          // so the script runs and can detect source changes the existence
          // check below cannot.
          const depProduct = depConfig.products.find((p) => p.name === depProductName);
          const isCustomBuild = !!depProduct?.customBuild;

          let reason = 'xcframework not found';

          if (options.clean) {
            reason = 'clean requested';
          } else if (isCustomBuild) {
            reason = 'customBuild — script decides cache';
          } else if (depProduct) {
            const status = await getDependencyFrameworkStatusAsync(
              depPkg,
              depProduct,
              buildFlavors
            );
            if (status.status === 'fresh') continue;

            if (status.status === 'missing') {
              reason = `${status.flavor} xcframework not found`;
            } else if (status.status === 'unknown-inputs') {
              // Its sources may well be untouched; nothing here can tell. Saying "stale" would
              // send a developer looking for a change that need not exist.
              reason = status.reason;
            } else {
              reason = `${status.flavor} xcframework stale`;
            }
          }

          logger.info(
            `📎 Auto-adding ${chalk.cyan(depPackageName)} (required by ${chalk.green(pkg.packageName)}, ${reason})`
          );
          added.set(depPackageName, depPkg);
          changed = true;
        }
      }
    }
  }

  if (added.size > 0) {
    return [...packages, ...added.values()];
  }
  return packages;
}

// ---------------------------------------------------------------------------
// Run-scope steps
// ---------------------------------------------------------------------------

export const prepareInputsStep: Step<PrebuildContext> = {
  id: 'prepare:inputs',
  scope: 'run',
  label: 'Prepare inputs',
  onError: 'stop-run',

  shouldRun: () => true,

  async run(ctx) {
    const { request } = ctx;

    // Verbose widens what gets logged but doesn't change interactive vs.
    // non-interactive — TTY users can opt into the full per-step trace and
    // still see spinners. CI is non-interactive on its own.
    logger.setVerbose(request.verbose);

    // Force non-interactive when building in parallel — ora spinners from
    // concurrent packages would overwrite each other's terminal lines.
    if (request.concurrency > 1) {
      setForceNonInteractive(true);
    }

    if (request.packageNames.length > 0) {
      logger.info(`📦 Prebuilding packages: ${chalk.green(request.packageNames.join(', '))}`);
    } else if (request.externalOnly) {
      logger.info(`📦 Discovering external packages with spm.config.json...`);
    } else {
      const scope = request.allPackages ? 'all' : 'the default distributed set of';
      const externalNote = request.includeExternal ? ' (including external packages)' : '';
      logger.info(`📦 Discovering ${scope} packages with spm.config.json${externalNote}...`);
    }

    // 1. Verify packages exist and have spm.config.json (or discover the default set)
    let requestedPackages = await verifyAllPackagesAsync(
      request.packageNames,
      request.includeExternal,
      request.externalOnly,
      request.allPackages
    );

    if (request.exactPackage) {
      if (request.packageNames.length !== 1 || requestedPackages.length !== 1) {
        throw new Error('Exact-package mode requires exactly one package.');
      }
      requestedPackages = requestedPackages.map(withPackageLocalBuildPath);
    }

    // 2. Auto-add unbuilt dependencies to the build set
    const unsortedPackages = request.exactPackage
      ? requestedPackages
      : await expandWithUnbuiltDependencies(requestedPackages, {
          buildFlavors: request.buildFlavors,
          clean: request.clean,
        });

    // 3. Validate podName in spm.config.json matches actual .podspec files
    await validateAllPodNamesAsync(unsortedPackages);

    // 4. Sort packages by dependencies (packages with no deps first)
    const { sorted, dependsOn } = sortPackagesByDependencies(unsortedPackages);
    ctx.packages = sorted;
    ctx.dependsOn = dependsOn;

    const externalPackages = ctx.packages.filter((p) => isExternalPackage(p));

    // 4b. Rebind each external package's source path to the install in any
    // workspace whose version satisfies bundledNativeModules.json. This decouples
    // the precompile from apps/bare-expo's pin, which drifts. Packages absent
    // from the bundled map keep their bare-expo-resolved path.
    rebindExternalPackagesToBundledVersions(
      externalPackages,
      await getBundledVersionsAsync(),
      resolveInstalledPackage
    );

    // Log external packages with their resolved versions, so the post-rebind
    // values are visible in the build output.
    if (externalPackages.length > 0) {
      logger.info(
        `📦 External packages to build:\n${chalk.blue(
          externalPackages.map((p) => `${p.packageName}@${p.packageVersion}`).join(', ')
        )}`
      );
    }

    // 5. Get versions for React Native and Hermes
    const { reactNativeVersion, hermesVersion } = await getVersionsInfoAsync({
      reactNativeVersion: request.reactNativeVersionOverride,
      hermesVersion: request.hermesVersionOverride,
    });
    ctx.reactNativeVersion = reactNativeVersion;
    ctx.hermesVersion = hermesVersion;

    // 5b. Set versioned output prefix on external packages
    for (const pkg of ctx.packages) {
      if (isExternalPackage(pkg)) {
        pkg.outputVersionPrefix = path.join(pkg.packageVersion, reactNativeVersion, hermesVersion);
      }
    }

    // 6. Verify local tarball paths exist if provided
    const hasPlaceholder = (p?: string) => p?.includes('{flavor}') || p?.includes('{Flavor}');
    await verifyLocalTarballPathsIfSetAsync({
      reactNativeTarballPath: hasPlaceholder(request.localTarballTemplates.reactNative)
        ? undefined
        : request.localTarballTemplates.reactNative,
      hermesTarballPath: hasPlaceholder(request.localTarballTemplates.hermes)
        ? undefined
        : request.localTarballTemplates.hermes,
      reactNativeDependenciesTarballPath: hasPlaceholder(
        request.localTarballTemplates.reactNativeDependencies
      )
        ? undefined
        : request.localTarballTemplates.reactNativeDependencies,
    });

    // Resolve artifacts path
    ctx.artifactsPath = request.exactPackage
      ? path.join(ctx.packages[0].buildPath, 'intermediates', 'artifacts')
      : Artifacts.getArtifactsPath(PACKAGES_DIR);
  },
};

export const prepareCacheStep: Step<PrebuildContext> = {
  id: 'prepare:cache',
  scope: 'run',
  label: 'Clean cache',
  onError: 'stop-run',

  shouldRun: (ctx) => ctx.request.cleanCache,

  async run(ctx) {
    await Dependencies.cleanArtifactsAsync(ctx.artifactsPath);
  },
};

// ---------------------------------------------------------------------------
// Helper: collectSharedSPMDependencies
// ---------------------------------------------------------------------------

export interface SharedSPMDependency {
  dep: SPMPackageDependencyConfig;
  /** Package names that use this dependency */
  usedBy: string[];
}

/**
 * Collects all unique SPM package dependencies across all packages/products.
 * Dependencies are deduplicated by productName — the first encountered version wins.
 * Also tracks which packages use each dependency. Throws when a dependency that declares
 * variants is used by more than one package: only the first declaration's variants are built.
 * Throws too when the gate or a variant of a dependency cannot be read, when one product declares
 * one dependency twice, when the package gates and variants of a product disagree, when two
 * products of one package declare one dependency differently, and when two dependencies would
 * build into one `.spm-deps` folder.
 */
export function collectSharedSPMDependencies(packages: SPMPackageSource[]): SharedSPMDependency[] {
  const seen = new Map<string, SharedSPMDependency>();
  const withVariants = new Set<string>();

  for (const pkg of packages) {
    let spmConfig;
    try {
      spmConfig = pkg.getSwiftPMConfiguration();
    } catch {
      continue;
    }

    // et prebuild builds one copy of each SPM package, so the products of one module must agree on it.
    const declarations = new Map<
      string,
      { productName: string; dep: SPMPackageDependencyConfig }
    >();
    for (const product of spmConfig.products) {
      if (!product.spmPackages) continue;
      const duplicateProblem = spmPackageDuplicateProblem(product.spmPackages);
      if (duplicateProblem != null) {
        throw new Error(
          `Cannot prebuild the SPM packages of ${product.name} in ${pkg.packageName}: the product declares one SPM package twice in its spm.config.json. ` +
            duplicateProblem
        );
      }
      for (const dep of product.spmPackages) {
        const declared = declarations.get(dep.productName);
        const differences = declared ? differingBuildFields(declared.dep, dep) : [];
        if (declared && differences.length > 0) {
          const fields = [differences.slice(0, -1).join(', '), differences.at(-1)]
            .filter(Boolean)
            .join(' and ');
          throw new Error(
            `Cannot prebuild the SPM packages of ${pkg.packageName}: its products ${declared.productName} and ${product.name} declare ${dep.productName} differently in spm.config.json, and the two declarations differ in their ${fields}. ` +
              `et prebuild builds one ${dep.productName} for the module, so one of the two products would link a build it does not declare. ` +
              `Declare ${dep.productName} the same way in both products.`
          );
        }
        declarations.set(dep.productName, declared ?? { productName: product.name, dep });
        const conditionProblem = spmPackageConditionProblem(dep);
        if (conditionProblem != null) {
          throw new Error(
            `Cannot prebuild the SPM packages of ${product.name} in ${pkg.packageName}: the gate or the variants of ${dep.productName} in its spm.config.json cannot be read. ` +
              `${conditionProblem} Fix them, as "Build switches" in packages/expo/scripts/spm/README.md describes.`
          );
        }
      }
      const switchProblem = spmPackageSwitchProblem(product.spmPackages);
      if (switchProblem != null) {
        throw new Error(
          `Cannot prebuild the SPM packages of ${product.name} in ${pkg.packageName}: the package gates and variants in its spm.config.json disagree. ` +
            `${switchProblem} Make them agree, as "Build switches" in packages/expo/scripts/spm/README.md describes.`
        );
      }
      for (const dep of product.spmPackages) {
        if (dep.variants?.length) {
          withVariants.add(dep.productName);
        }
        const existing = seen.get(dep.productName);
        if (existing) {
          if (!existing.usedBy.includes(pkg.packageName)) {
            existing.usedBy.push(pkg.packageName);
          }
        } else {
          seen.set(dep.productName, { dep, usedBy: [pkg.packageName] });
        }
      }
    }
  }

  const shared = [...seen.values()];
  for (const { dep, usedBy } of shared) {
    if (usedBy.length > 1 && withVariants.has(dep.productName)) {
      throw new Error(
        `Cannot build ${dep.productName} from ${dep.url}: more than one package declares it (${usedBy.join(', ')}), and it declares variants. ` +
          'Sharing an SPM package with variants between modules is not supported yet: only the variants of the first declaration would be built. ' +
          `Declare ${dep.productName} and its variants in one module only.`
      );
    }
  }
  assertDistinctSPMDepStorageNames(shared);
  return shared;
}

/**
 * The fields that decide what et prebuild builds for an SPM package, in which `a` and `b` differ.
 * An empty list is the same as none. A gate decides only whether an app links the build.
 */
function differingBuildFields(
  a: SPMPackageDependencyConfig,
  b: SPMPackageDependencyConfig
): string[] {
  const buildInput = (dep: SPMPackageDependencyConfig, field: keyof SPMPackageDependencyConfig) => {
    const value = dep[field];
    return Array.isArray(value) && value.length === 0 ? undefined : value;
  };
  return (['url', 'packageName', 'version', 'manifestPatches', 'variants'] as const).filter(
    (field) => !isDeepStrictEqual(buildInput(a, field), buildInput(b, field))
  );
}

/**
 * Throws when two of `shared`, or their variants, build into one `.spm-deps` folder: the second
 * build would be skipped as "already exists", and only one of the two would be published.
 */
function assertDistinctSPMDepStorageNames(shared: SharedSPMDependency[]): void {
  const builds = new Map<string, { label: string; isVariant: boolean }>();
  for (const { dep, usedBy } of shared) {
    for (const variant of [undefined, ...(dep.variants ?? [])]) {
      const storageName = getSharedSPMDepStorageName(dep, variant);
      const declaredBy = `which ${usedBy.join(', ')} ${usedBy.length === 1 ? 'declares' : 'declare'}`;
      const label = variant
        ? `the "${variant.name}" variant of ${dep.productName}, ${declaredBy}`
        : `${dep.productName}, ${declaredBy}`;
      // The default macOS file system ignores case, so "libavif-Core" and "libavif-core" are one folder.
      const folderKey = storageName.toLowerCase();
      const previous = builds.get(folderKey);
      if (previous && !previous.isVariant && !variant) {
        throw new Error(
          `Cannot build ${previous.label}, and ${label}: their names differ only in case, so on a case-insensitive file system, such as the default one on macOS, both build into the .spm-deps folder "${storageName}" and one build would replace the other. ` +
            'Rename one of the two package products, so that their names differ in more than case.'
        );
      }
      if (previous) {
        throw new Error(
          `Cannot build ${previous.label}, and ${label}: both build into the .spm-deps folder "${storageName}", so one build would replace the other. ` +
            'Rename the variant, so that its folder does not have the name of another SPM package.'
        );
      }
      builds.set(folderKey, { label, isVariant: variant != null });
    }
  }
}

// ---------------------------------------------------------------------------
// prepare:shared-spm-deps
// ---------------------------------------------------------------------------

export const prepareSharedSPMDepsStep: Step<PrebuildContext> = {
  id: 'prepare:shared-spm-deps',
  scope: 'run',
  label: 'Build shared SPM dependencies',
  onError: 'stop-run',

  shouldRun: (ctx) => {
    // Skip if builds are being skipped entirely
    if (ctx.request.skipBuild && ctx.request.skipGenerate) return false;
    // Only run if any package has spmPackages
    const shared = collectSharedSPMDependencies(ctx.packages);
    return shared.length > 0;
  },

  async run(ctx) {
    const shared = collectSharedSPMDependencies(ctx.packages);
    const spmDepsRoot = ctx.request.exactPackage
      ? path.join(ctx.packages[0].buildPath, 'intermediates', 'spm-deps')
      : Frameworks.getSharedSPMDepsRoot();

    logger.info(
      `📦 Found ${shared.length} shared SPM ${shared.length === 1 ? 'dependency' : 'dependencies'}:`
    );
    for (const { dep, usedBy } of shared) {
      logger.info(`   ${chalk.cyan(dep.productName)} ← ${usedBy.join(', ')}`);
    }

    // When --clean is passed, wipe shared SPM dep build dirs and xcframeworks
    // so they're rebuilt from scratch (including re-resolving dependencies).
    if (ctx.request.clean) {
      logger.info(`🧹 Cleaning shared SPM dependency caches...`);
      for (const { dep } of shared) {
        for (const variant of [undefined, ...(dep.variants ?? [])]) {
          await fsExtra.remove(path.join(spmDepsRoot, getSharedSPMDepStorageName(dep, variant)));
        }
      }
      // Also clean the shared SourcePackages cache
      await fsExtra.remove(path.join(spmDepsRoot, '_SourcePackages'));
    }

    // Build a lookup map of all shared deps for inter-dependency detection
    const allSharedDeps = new Map(shared.map(({ dep }) => [dep.productName, dep]));

    for (const flavor of ctx.request.buildFlavors) {
      for (const { dep } of shared) {
        for (const variant of [undefined, ...(dep.variants ?? [])]) {
          await buildSharedSPMDependencyAsync(
            dep,
            flavor,
            allSharedDeps,
            ['iOS', 'iOS Simulator'],
            spmDepsRoot,
            variant
          );
        }
      }
    }
  },
};

/**
 * All run-scope steps in execution order.
 */
export const runSteps: Step<PrebuildContext>[] = [
  prepareInputsStep,
  prepareCacheStep,
  prepareSharedSPMDepsStep,
];
