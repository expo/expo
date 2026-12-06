import spawnAsync from '@expo/spawn-async';
import chalk from 'chalk';
import { spawn } from 'child_process';
import fs from 'fs-extra';
import path from 'path';

import { getExpoRepositoryRootDir } from '../Directories';
import logger from '../Logger';
import {
  type CheckedInResolvedTarget,
  getSiblingProductNames,
  resolveCheckedInManifestAsync,
  resolveCheckedInManifestRoot,
} from './CheckedInManifest';
import type { SPMPackageSource } from './ExternalPackage';
import { Frameworks } from './Frameworks';
import { usesPackageLocalBuildPath } from './PackageLocalBuild';
import { BuildFlavor } from './Prebuilder.types';
import {
  BuildPlatform,
  ProductPlatform,
  SPMPackageDependencyConfig,
  SPMPackageVariantConfig,
  SPMProduct,
} from './SPMConfig.types';
import { SPMGenerator } from './SPMGenerator';
import { derivePackageNameFromUrl, normalizeGitUrl } from './SPMGitUrl';
import { assertSafeSPMIdentifier, swiftPMPackageName } from './SPMIdentifier';
import { createAsyncSpinner } from './Utils';
import { spawnXcodeBuildWithSpinner } from './XCodeRunner';

export const SPMBuild = {
  /**
   * Builds the Swift package using xcodebuild.
   * @param pkg Pacakge to build
   * @param product Product to build
   * @param buildType Build flavor (Debug or Release)
   * @param platform Optional activate platform to build for
   * @param hermesIncludeDirs Optional hermes include directories to pass via xcodebuild flags
   */
  buildSwiftPackageAsync: async (
    pkg: SPMPackageSource,
    product: SPMProduct,
    buildType: BuildFlavor,
    platform?: BuildPlatform,
    hermesIncludeDirs?: string[]
  ): Promise<void> => {
    logger.verbose(
      `🏗  Build Package.swift for ${chalk.green(pkg.packageName)}/${chalk.green(product.name)} [${buildType.toLowerCase()}]`
    );

    // Verify that we have a Package.swift file in the package directory
    const packageSwiftPath = SPMGenerator.getSwiftPackagePath(pkg, product);
    if (!fs.existsSync(packageSwiftPath)) {
      throw new Error(`No Package.swift file found in package: ${pkg.packageName}`);
    }

    // Resolve SPM dependencies and apply patches to known problematic packages
    if (product.spmPackages && product.spmPackages.length > 0) {
      await resolveSPMDependenciesAndPatch(path.dirname(packageSwiftPath));
    }

    // Collect all build platforms, filtering if a specific platform is requested
    const buildPlatforms = getBuildPlatformsForProduct(product, platform);
    if (buildPlatforms.length === 0) {
      throw new Error(
        `No build platforms found for product: ${product.name} in package: ${pkg.packageName}`
      );
    }

    // Resolved here rather than per platform: the layout is the same for every platform.
    const checkedInRoot = resolveCheckedInManifestRoot(pkg);
    const checkedIn = checkedInRoot
      ? {
          root: checkedInRoot,
          targets: await resolveCheckedInManifestAsync(
            checkedInRoot,
            product,
            getSiblingProductNames(pkg, product)
          ),
        }
      : undefined;

    // Build for each platform
    for (const buildPlatform of buildPlatforms) {
      await buildForPlatformAsync(
        pkg,
        product,
        buildType,
        buildPlatform,
        packageSwiftPath,
        checkedIn,
        hermesIncludeDirs
      );
    }

    logger.verbose(`🏗  Swift package successfully built.`);
  },

  /**
   * Cleans the build output folder
   * @param pkg Package
   * @param product Product
   * @param buildType Build flavor
   */
  cleanBuildFolderAsync: async (
    pkg: SPMPackageSource,
    product: SPMProduct,
    buildType: BuildFlavor
  ): Promise<void> => {
    const buildFolderToClean = SPMBuild.getPackageBuildPath(pkg, product, buildType);
    logger.verbose(
      `🧹 Cleaning build folder ${chalk.green(path.relative(pkg.buildPath, buildFolderToClean))}...`
    );
    await fs.remove(buildFolderToClean);
  },

  /**
   * Returns the output path where we'll build the frameworks for the package.
   * Build artifacts are stored under packages/precompile/.build/<package-name>/output/<flavor>/frameworks/<product>/
   * so they survive yarn reinstalls and are centralized.
   * @param pkg Package
   * @param product Product
   * @param buildType Build flavor
   * @returns Output path
   */
  getPackageBuildPath: (pkg: SPMPackageSource, product: SPMProduct, buildType: BuildFlavor) => {
    if (usesPackageLocalBuildPath(pkg)) {
      return path.join(
        pkg.buildPath,
        'intermediates',
        'products',
        buildType.toLowerCase(),
        product.name
      );
    }
    return path.join(pkg.buildPath, 'output', buildType.toLowerCase(), 'frameworks', product.name);
  },

  /**
   * Returns the path to the built product for a given package product and build type.
   * @param pkg Pacakge
   * @param product product
   * @param buildType buildType
   * @param buildPlatform build platform
   * @returns Path to the folder where to find the built product and its bundles
   */
  getProductArtifactsPath: (
    pkg: SPMPackageSource,
    product: SPMProduct,
    buildType: BuildFlavor,
    buildPlatform: BuildPlatform
  ) => {
    const buildOutputPath = SPMBuild.getPackageBuildPath(pkg, product, buildType);

    const buildFolderPrefix = getBuildFolderPrefixForPlatform(buildPlatform);

    return path.join(buildOutputPath, 'Build', 'Products', `${buildType}-${buildFolderPrefix}`);
  },

  /**
   * Returns the path to the built product framework for a given package product and build type.
   * @param pkg Pacakge
   * @param product product
   * @param buildType buildType
   * @param buildPlatform build platform
   * @returns Path to the folder where to find the built product framework is found
   */
  getProductFrameworkArtifactsPath: (
    pkg: SPMPackageSource,
    product: SPMProduct,
    buildType: BuildFlavor,
    buildPlatform: BuildPlatform
  ) => {
    const productOutputPath = SPMBuild.getProductArtifactsPath(
      pkg,
      product,
      buildType,
      buildPlatform
    );

    return path.join(productOutputPath, 'PackageFrameworks', `${product.name}.framework`);
  },

  /**
   * Returns the path to the build product's dSYM symbols bundle.
   * @param pkg Pacakge
   * @param product product
   * @param buildType buildType
   * @param buildPlatform build platform
   * @returns Path to the folder where to find the built product framework's symbol bundle is found
   */
  getProductSymbolsBundleArtifactsPath: (
    pkg: SPMPackageSource,
    product: SPMProduct,
    buildType: BuildFlavor,
    buildPlatform: BuildPlatform
  ) => {
    const productOutputPath = SPMBuild.getProductArtifactsPath(
      pkg,
      product,
      buildType,
      buildPlatform
    );

    return path.join(productOutputPath, `${product.name}.framework.dSYM`);
  },
};

/**
 * Gets all build platforms for a product, optionally filtering to a specific platform.
 * @param product SPM product
 * @param platform Optional platform to filter to
 * @returns Array of build platforms
 */
export const getBuildPlatformsForProduct = (
  product: SPMProduct,
  platform?: BuildPlatform
): BuildPlatform[] => {
  const allPlatforms = product.platforms.flatMap(getBuildPlatformsFromProductPlatform);
  return platform ? allPlatforms.filter((p) => p === platform) : allPlatforms;
};

/** What a checked-in `Package.swift` contributes here: where a target's sources really live, and
 * the language the resolver inferred from them. */
export type CheckedInTargetLayout = Pick<CheckedInResolvedTarget, 'name' | 'sourceRoot' | 'type'>;

/**
 * A package layout read from a checked-in `Package.swift`. `root` is the canonical package
 * directory `resolveCheckedInManifestRoot` returned and every `sourceRoot` was resolved against,
 * so the two are comparable: `pkg.path` is not canonicalised anywhere and can spell the same
 * directory differently.
 */
export type CheckedInLayout = {
  root: string;
  targets: readonly CheckedInTargetLayout[];
};

/**
 * Builds the xcodebuild arguments for a platform build.
 * @param pkg Package
 * @param product Product
 * @param buildType Build flavor
 * @param buildPlatform Target platform
 * @param checkedIn Layout resolved from a checked-in Package.swift; absent without one
 * @param hermesIncludeDirs Optional hermes include directories to pass via xcodebuild flags
 * @returns Array of xcodebuild arguments
 */
export const buildXcodeBuildArgs = (
  pkg: SPMPackageSource,
  product: SPMProduct,
  buildType: BuildFlavor,
  buildPlatform: BuildPlatform,
  checkedIn?: CheckedInLayout,
  hermesIncludeDirs?: string[]
): string[] => {
  const derivedDataPath = SPMBuild.getPackageBuildPath(pkg, product, buildType);
  const containsSwiftTargets = (checkedIn?.targets ?? product.targets).some(
    (target) => target.type === 'swift'
  );

  // Remap absolute build paths to a canonical /expo-src prefix in DWARF debug info.
  // This ensures dSYMs are portable across machines — the canonical prefix is resolved
  // to the consumer's local package path at build time via UUID plists.
  // Two separate flags are needed for Swift targets:
  //   -debug-prefix-map: remaps paths in Swift's own DWARF output
  //   -Xcc -fdebug-prefix-map: remaps paths in Clang calls made by Swift (bridging headers, etc.)
  const repoRoot = getExpoRepositoryRootDir();

  // Per-target debug prefix maps: remap staging directory paths to canonical source paths.
  // Every target is built out of a staging directory, <buildPath>/generated/<productName>/
  // <targetName>/, holding either copies of its sources or a read-only `src` link to them, and
  // the compiler records that staging path rather than where the sources really are. These maps
  // make DWARF record the canonical /expo-src/packages/<package>/<source dir>/ prefix instead,
  // so the resolve-dsym-sourcemaps.js script can map it to the consumer's local package path.
  // Sources generated during the build have no checkout path, so their staging directory maps to
  // /expo-src/generated/<package>/<product>/<target>/ instead, which the dSYM check knows to
  // expect. So do the sources SwiftPM derives itself, such as resource_bundle_accessor.swift,
  // under the derived data directory's Build/Intermediates.noindex/; they map to
  // …/<product>/DerivedData/Build/Intermediates.noindex/, beside the target directories. Only that
  // subdirectory is mapped: SourcePackages/checkouts/ beside it holds third-party sources, which
  // are not generated and must stay flagged when they leak. The derived data directory is a
  // sibling of the staging directory under pkg.buildPath in both build path layouts, so its map
  // never overlaps a per-target one.
  const stagingBase = path.resolve(pkg.buildPath, 'generated', product.name);
  // posix.join rather than interpolation: an empty source directory — a target whose source
  // root is the package root — must not leave a doubled separator that matches nothing.
  const sourcePath = (sourceDirectory: string) =>
    path.posix.join(`/expo-src/packages/${pkg.packageName}`, sourceDirectory);
  const generatedPath = (targetName: string) =>
    path.posix.join('/expo-src/generated', pkg.packageName, product.name, targetName);
  // Ordered from the least to the most specific prefix, which matters where one target maps both
  // its staging directory and the `src` link inside it.
  const targetPrefixMaps: { from: string; to: string }[] = [
    {
      from: path.join(path.resolve(derivedDataPath), 'Build', 'Intermediates.noindex'),
      to: path.posix.join(generatedPath('DerivedData'), 'Build', 'Intermediates.noindex'),
    },
  ];
  if (checkedIn) {
    // The manifest alone decides which targets are built, and every one is reached through the
    // `src` link rather than copied, so its target directory holds only generated files such as
    // <Product>+Exports.swift.
    for (const target of checkedIn.targets) {
      // Relative to the manifest root rather than to pkg.path: only the manifest root is
      // canonicalised, and the two can spell one directory two ways.
      const sourceDirectory = path.relative(checkedIn.root, target.sourceRoot);
      if (sourceDirectory === '..' || sourceDirectory.startsWith(`..${path.sep}`)) {
        throw new Error(
          `Cannot remap debug info for ${product.name}/${target.name}: its source root ` +
            `${target.sourceRoot} is outside the manifest root ${checkedIn.root}, so it has no ` +
            `canonical /expo-src/packages/${pkg.packageName}/… path to record. A correct build ` +
            `cannot reach this, because the manifest reader resolves every source root against ` +
            `that same root. Find how the two roots came to differ; the package itself is fine.`
        );
      }
      const stagingTargetPath = path.join(stagingBase, target.name);
      targetPrefixMaps.push(
        { from: stagingTargetPath, to: generatedPath(target.name) },
        { from: path.join(stagingTargetPath, 'src'), to: sourcePath(sourceDirectory) }
      );
    }
  } else {
    for (const target of product.targets) {
      // Skip binary framework targets (no source files to compile)
      if (target.type === 'framework') continue;

      const stagingTargetPath = path.join(stagingBase, target.name);
      if (target.path?.startsWith('.build/')) {
        targetPrefixMaps.push({ from: stagingTargetPath, to: generatedPath(target.name) });
      } else if (target.path) {
        targetPrefixMaps.push({ from: stagingTargetPath, to: sourcePath(target.path) });
      }
      // A target with no path is an error SPMGenerator reports before anything is built.
    }
  }

  // Trailing '/' ensures directory-boundary matching — without it, a target named
  // "ExpoModulesCore" would also match "ExpoModulesCore_ios_objc" as a string prefix.
  const cTargetPrefixMaps = targetPrefixMaps.map(
    ({ from, to }) => `-fdebug-prefix-map=${from}/=${to}/`
  );
  const swiftTargetPrefixMaps = [...targetPrefixMaps]
    .reverse()
    .map(({ from, to }) => `-debug-prefix-map ${from}/=${to}/`);

  // General repo root map as catch-all
  const debugPrefixMap = `-fdebug-prefix-map=${repoRoot}=/expo-src`;
  const swiftDebugPrefixMap = `-debug-prefix-map ${repoRoot}=/expo-src`;

  // The more specific map must win: clang applies the last matching flag, while swiftc applies
  // the first. The catch-all therefore leads the two clang-facing lists but trails the Swift
  // list, and the per-target maps run in opposite orders for the same reason.
  const allCPrefixMaps = [debugPrefixMap, ...cTargetPrefixMaps].join(' ');
  const allSwiftPrefixMaps = [...swiftTargetPrefixMaps, swiftDebugPrefixMap].join(' ');
  const allXccPrefixMaps = [debugPrefixMap, ...cTargetPrefixMaps].map((m) => `-Xcc ${m}`).join(' ');

  // Build extra include flags for headers that can't be in Package.swift
  // (e.g. Hermes headers that conflict with React's jsi/ headers)
  const extraIncludeFlags = (hermesIncludeDirs ?? []).map((dir) => `-I${dir}`);

  return [
    '-scheme',
    swiftPMPackageName(pkg.packageName),
    '-destination',
    `generic/platform=${buildPlatform}`,
    '-derivedDataPath',
    derivedDataPath,
    '-configuration',
    buildType,
    'SKIP_INSTALL=NO',
    ...(containsSwiftTargets ? ['BUILD_LIBRARY_FOR_DISTRIBUTION=YES'] : []),
    // Mirror Xcode's default project-level preprocessor definitions for each configuration.
    // SPM targets do NOT inherit these automatically (unlike .xcodeproj targets), so we must
    // set them explicitly. Without NDEBUG in Release, React Native headers expose non-inline
    // symbols (e.g. Sealable) that the Release React.xcframework doesn't export.
    ...(buildType === 'Release'
      ? ['GCC_PREPROCESSOR_DEFINITIONS=$(inherited) NDEBUG=1 NS_BLOCK_ASSERTIONS=1']
      : ['GCC_PREPROCESSOR_DEFINITIONS=$(inherited) DEBUG=1']),
    'DEBUG_INFORMATION_FORMAT=dwarf-with-dsym',
    `OTHER_CFLAGS=$(inherited) ${allCPrefixMaps}${extraIncludeFlags.length > 0 ? ' ' + extraIncludeFlags.join(' ') : ''}`,
    `OTHER_CPLUSPLUSFLAGS=$(inherited) ${allCPrefixMaps}${extraIncludeFlags.length > 0 ? ' ' + extraIncludeFlags.join(' ') : ''}`,
    ...(containsSwiftTargets
      ? [
          `OTHER_SWIFT_FLAGS=$(inherited) ${allSwiftPrefixMaps} ${allXccPrefixMaps}${
            extraIncludeFlags.length > 0
              ? ' ' + extraIncludeFlags.map((f) => `-Xcc ${f}`).join(' ')
              : ''
          }`,
        ]
      : []),
    'build',
  ];
};

/**
 * Builds the package for a specific platform.
 * @param pkg Package
 * @param product Product
 * @param buildType Build flavor
 * @param buildPlatform Target platform
 * @param packageSwiftPath Path to Package.swift
 * @param checkedIn Layout resolved from a checked-in Package.swift; absent without one
 */
const buildForPlatformAsync = async (
  pkg: SPMPackageSource,
  product: SPMProduct,
  buildType: BuildFlavor,
  buildPlatform: BuildPlatform,
  packageSwiftPath: string,
  checkedIn: CheckedInLayout | undefined,
  hermesIncludeDirs?: string[]
): Promise<void> => {
  const args = buildXcodeBuildArgs(
    pkg,
    product,
    buildType,
    buildPlatform,
    checkedIn,
    hermesIncludeDirs
  );

  const { code, error: buildError } = await spawnXcodeBuildWithSpinner(
    args,
    path.dirname(packageSwiftPath),
    `Building ${chalk.green(pkg.packageName)}/${chalk.green(product.name)} for ${chalk.green(buildPlatform)}/${chalk.green(buildType.toLowerCase())}`
  );

  if (code !== 0) {
    throw new Error(
      `xcodebuild failed with code ${code}:\n${buildError}\n\nxcodebuild ${args.join(' ')}`
    );
  }
};

/**
 * Resolves SPM package dependencies using spawn with a spinner for progress feedback.
 * Shows which packages are being fetched/resolved in real time.
 */
async function resolveSPMDependenciesAsync(packageDir: string): Promise<void> {
  const spinner = createAsyncSpinner('📦 Resolving SPM package dependencies...');

  return new Promise<void>((resolve, reject) => {
    const proc = spawn('swift', ['package', 'resolve'], {
      cwd: packageDir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderr = '';

    proc.stdout.on('data', (data: Buffer) => {
      for (const line of data.toString().split('\n')) {
        const trimmed = line.trim();
        if (trimmed) {
          spinner.info(`📦 ${trimmed}`);
        }
      }
    });

    proc.stderr.on('data', (data: Buffer) => {
      const text = data.toString();
      stderr += text;
      // SPM writes progress to stderr (Fetching, Computing, Resolving, etc.)
      for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (trimmed) {
          spinner.info(`📦 ${trimmed}`);
        }
      }
    });

    proc.on('close', (code) => {
      if (code === 0) {
        spinner.succeed('📦 SPM package dependencies resolved.');
        resolve();
      } else {
        spinner.fail('📦 Failed to resolve SPM package dependencies.');
        reject(new Error(`swift package resolve failed with code ${code}:\n${stderr}`));
      }
    });
  });
}

/**
 * Resolves SPM package dependencies (swift package resolve) and applies
 * source patches to known problematic packages that break under
 * BUILD_LIBRARY_FOR_DISTRIBUTION=YES (library evolution).
 */
async function resolveSPMDependenciesAndPatch(packageDir: string): Promise<void> {
  // Resolve SPM dependencies first
  await resolveSPMDependenciesAsync(packageDir);

  // Patch Reachability.swift: module/class name collision breaks .swiftinterface generation.
  // The typealiases `(Reachability) -> ()` expand to `(Reachability.Reachability) -> ()`
  // in the module interface, which is ambiguous. We rewrite them using Void return syntax.
  const reachabilitySource = path.join(
    packageDir,
    '.build',
    'checkouts',
    'Reachability.swift',
    'Sources',
    'Reachability',
    'Reachability.swift'
  );

  if (fs.existsSync(reachabilitySource)) {
    let content = fs.readFileSync(reachabilitySource, 'utf8');

    // Fix library evolution .swiftinterface issue: the module and class are both
    // named "Reachability", so the compiler emits `Reachability.Reachability` in
    // the interface which is ambiguous inside the class body. We add a module-level
    // typealias and rewrite the class typealiases to reference it instead.
    if (
      content.includes('public typealias NetworkReachable = (Reachability) -> ()') &&
      !content.includes('public typealias _ReachabilityRef')
    ) {
      // Add module-level typealias before the class definition
      content = content.replace(
        /^(public class Reachability)/m,
        'public typealias _ReachabilityRef = Reachability\n\n$1'
      );
      // Rewrite the class-level typealiases to use the module-level alias
      content = content.replace(
        'public typealias NetworkReachable = (Reachability) -> ()',
        'public typealias NetworkReachable = (_ReachabilityRef) -> ()'
      );
      content = content.replace(
        'public typealias NetworkUnreachable = (Reachability) -> ()',
        'public typealias NetworkUnreachable = (_ReachabilityRef) -> ()'
      );
      fs.writeFileSync(reachabilitySource, content, 'utf8');
      logger.verbose('🩹 Patched Reachability.swift (library evolution typealias fix)');
    }
  }
}

export function applyManifestPatches(content: string, dep: SPMPackageDependencyConfig): string {
  for (const { find, replace } of dep.manifestPatches ?? []) {
    if (!content.includes(find)) {
      throw new Error(
        `Could not patch the Package.swift of ${dep.productName}: it does not contain ${JSON.stringify(find)}. ` +
          `The upstream manifest probably changed in a new version. ` +
          `Update "manifestPatches" for ${dep.productName} in spm.config.json to match the new Package.swift.`
      );
    }
    content = content.replace(find, replace);
  }
  return content;
}

/**
 * Maps a ProductPlatform to an array of BuildPlatforms
 */
export const getBuildPlatformsFromProductPlatform = (
  platform: ProductPlatform
): BuildPlatform[] => {
  if (platform.startsWith('iOS(')) {
    return ['iOS', 'iOS Simulator'];
  }
  if (platform.startsWith('macOS(')) {
    return ['macOS'];
  }
  if (platform.startsWith('tvOS(')) {
    return ['tvOS', 'tvOS Simulator'];
  }
  if (platform.startsWith('macCatalyst(')) {
    return ['macOS,variant=Mac Catalyst'];
  }
  return [];
};

/**
 * Returns the output folder postfix for a given build platform
 * @param platform Platform
 * @returns Folder name postfix
 */
export const getBuildFolderPrefixForPlatform = (platform: BuildPlatform): string => {
  switch (platform) {
    case 'iOS':
      return 'iphoneos';
    case 'iOS Simulator':
      return 'iphonesimulator';
    case 'macOS':
      return 'macosx';
    case 'macOS,variant=Mac Catalyst':
      return 'maccatalyst';
    case 'tvOS':
      return 'appletvos';
    case 'tvOS Simulator':
      return 'appletvsimulator';
    case 'visionOS':
      return 'visionos';
    case 'visionOS Simulator':
      return 'visionossimulator';
    default:
      return '';
  }
};

/**
 * Detects which of the shared SPM dependencies are also dependencies of a given checkout.
 * Parses the checkout's Package.swift for `.package(url:)` entries and matches them
 * against the full set of shared deps by URL.
 *
 * @returns Array of productNames that are both shared deps and dependencies of this checkout
 */
function getSharedInterDeps(
  checkoutPkgSwift: string,
  allSharedDeps: Map<string, SPMPackageDependencyConfig>
): string[] {
  // Extract all .package(url: "...") URLs from the checkout's Package.swift
  const urlPattern = /\.package\(\s*url:\s*"([^"]+)"/g;
  const checkoutUrls = new Set<string>();
  let match;
  while ((match = urlPattern.exec(checkoutPkgSwift)) !== null) {
    checkoutUrls.add(normalizeGitUrl(match[1]));
  }

  // Match against shared deps
  const interDeps: string[] = [];
  for (const [productName, dep] of allSharedDeps) {
    if (checkoutUrls.has(normalizeGitUrl(dep.url))) {
      interDeps.push(productName);
    }
  }
  return interDeps;
}

/**
 * Patches a checkout's Package.swift to use pre-built binary targets for shared deps
 * instead of fetching them from source. This prevents duplicate symbols when multiple
 * shared xcframeworks are linked together.
 *
 * Strategy:
 * 1. Remove the `.package(url:)` entry for each shared dep
 * 2. Add a `.binaryTarget(name:, path:)` entry in the targets array
 * The target's `dependencies:` references (e.g., `"SDWebImage"`) resolve automatically
 * since SPM matches by name regardless of whether it's a package product or binary target.
 */
async function patchCheckoutWithSharedDeps(
  pkgSwiftPath: string,
  builtDeps: Map<string, string> // productName → absolute xcframework path (will be made relative)
): Promise<void> {
  let content = await fs.readFile(pkgSwiftPath, 'utf-8');
  const pkgDir = path.dirname(pkgSwiftPath);
  const headerSearchFlags: string[] = [];

  for (const [productName, xcframeworkPath] of builtDeps) {
    assertSafeSPMIdentifier(productName, 'productName');
    // Create a local wrapper package that provides the xcframework as a binary target.
    // This avoids bumping the checkout's swift-tools-version (which causes compatibility
    // issues like strict resource validation and explicit product declarations).
    // The wrapper uses 5.3 (minimum for .binaryTarget) while the checkout stays at its
    // original version and uses .package(path:) to reference it.
    const wrapperDir = path.join(pkgDir, '_deps', productName);
    await fs.mkdirp(wrapperDir);
    // Path must be relative to the wrapper package root
    const xcfwRelativePath = path.relative(wrapperDir, xcframeworkPath);
    await fs.writeFile(
      path.join(wrapperDir, 'Package.swift'),
      `// swift-tools-version:5.3\nimport PackageDescription\nlet package = Package(\n    name: "${productName}",\n    products: [.library(name: "${productName}", targets: ["${productName}"])],\n    targets: [.binaryTarget(name: "${productName}", path: "${xcfwRelativePath}")]\n)\n`,
      'utf-8'
    );

    // Replace .package(url:) with .package(path:) pointing to the local wrapper
    const pkgPattern = new RegExp(
      `\\.package\\(\\s*url:\\s*"[^"]*\\b${productName}\\b[^"]*"[^)]*\\)`,
      'i'
    );
    const relativePath = path.relative(pkgDir, wrapperDir);
    content = content.replace(pkgPattern, `.package(path: "${relativePath}")`);

    // Binary targets don't expose C headers automatically — collect -I flags
    const headersDir = path.join(
      xcframeworkPath,
      'ios-arm64',
      `${productName}.framework`,
      'Headers'
    );
    if (await fs.pathExists(headersDir)) {
      headerSearchFlags.push(`"-I", "${headersDir}"`);
    }
  }

  // Inject -I flags for binary target headers into the main target's cSettings.
  if (headerSearchFlags.length > 0) {
    const flagsStr = `.unsafeFlags([${headerSearchFlags.join(', ')}])`;
    if (content.includes('cSettings:')) {
      content = content.replace(/cSettings:\s*\[/, `cSettings: [\n                ${flagsStr},`);
    } else {
      // Add cSettings before the closing `)` of the main .target
      content = content.replace(
        /(\n(\s*)\)\s*\n\s*\]\s*\n\s*\)\s*)$/,
        `,\n$2    cSettings: [${flagsStr}]$1`
      );
    }
  }

  await fs.writeFile(pkgSwiftPath, content, 'utf-8');
}

/**
 * Copies Headers/ and Modules/ into a framework bundle from build intermediates.
 * SPM's PackageFrameworks/ output only contains the binary — headers and module maps
 * are in the build intermediates. We need them for the xcframework to be usable as
 * a build dependency with `import Module`.
 */
export async function enrichFrameworkWithHeaders(
  frameworkPath: string,
  productName: string,
  checkoutDir: string,
  derivedDataPath: string,
  buildFolderPrefix: string,
  buildType: string
): Promise<void> {
  assertSafeSPMIdentifier(productName, 'productName');

  // 1. Copy public headers from the checkout.
  // SPM packages declare public headers via `publicHeadersPath` in Package.swift,
  // relative to the target's `path:`. We parse both to find the actual headers dir.
  const checkoutPkgSwift = await fs.readFile(path.join(checkoutDir, 'Package.swift'), 'utf-8');

  // Extract target path and publicHeadersPath for the product's target.
  // Find the `.target(` block that contains `name: "<productName>"` by matching
  // from `.target(` through to `publicHeadersPath` or the closing `)`.
  const targetBlockMatch = checkoutPkgSwift.match(
    new RegExp(
      `\\.target\\(\\s*\\n[\\s\\S]*?name:\\s*"${productName}"[\\s\\S]*?(?=\\.target\\(|\\.testTarget\\(|\\.binaryTarget\\(|\\]\\s*[\\n\\r])`
    )
  );
  const targetBlock = targetBlockMatch ? targetBlockMatch[0] : '';
  const targetPathMatch = targetBlock.match(/\bpath:\s*"([^"]+)"/);
  const publicHeadersMatch = targetBlock.match(/publicHeadersPath:\s*"([^"]+)"/);
  const targetPath = targetPathMatch ? targetPathMatch[1] : '.';

  const headersCandidates = [
    // Explicit publicHeadersPath relative to target path
    ...(publicHeadersMatch ? [path.join(checkoutDir, targetPath, publicHeadersMatch[1])] : []),
    // Default SPM conventions
    path.join(checkoutDir, productName, 'include', productName),
    path.join(checkoutDir, productName, 'include'),
    path.join(checkoutDir, targetPath, 'include', productName),
    path.join(checkoutDir, targetPath, 'include'),
    path.join(checkoutDir, 'include', productName),
    path.join(checkoutDir, 'include'),
  ];
  const headersDir = await findFirstExisting(headersCandidates);
  if (headersDir) {
    const destHeaders = path.join(frameworkPath, 'Headers');
    await fs.mkdirp(destHeaders);
    // Copy .h files preserving subdirectory structure (e.g., avif/avif.h).
    // Use -L to follow symlinks (some packages symlink umbrella headers from other dirs).
    // --include='*/' keeps subdirectories, --include='*.h' keeps headers, --exclude='*' drops the rest.
    await spawnAsync(
      'rsync',
      ['-aL', '--include=*/', '--include=*.h', '--exclude=*', `${headersDir}/`, `${destHeaders}/`],
      { stdio: 'pipe' }
    );
  }

  // 2. Copy the generated module map
  const modulemapPaths = [
    path.join(
      derivedDataPath,
      'Build',
      'Intermediates.noindex',
      `GeneratedModuleMaps-${buildFolderPrefix}`,
      `${productName}.modulemap`
    ),
    path.join(
      derivedDataPath,
      'Build',
      'Intermediates.noindex',
      `${productName}.build`,
      `${buildType}-${buildFolderPrefix}`,
      `${productName}.build`,
      `${productName}.modulemap`
    ),
    // Fallback: SPM-generated module map in the checkout's public headers directory.
    // For ObjC packages built via SPM, the module map may only exist here when
    // Xcode doesn't copy it to Build/Intermediates.noindex/.
    ...(headersDir ? [path.join(headersDir, 'module.modulemap')] : []),
  ];
  const modulemapPath = await findFirstExisting(modulemapPaths);
  if (modulemapPath) {
    const destModules = path.join(frameworkPath, 'Modules');
    await fs.mkdirp(destModules);
    // Rewrite the xcodebuild-generated modulemap to use the framework's Headers/ directory.
    // The original modulemap may use:
    //   umbrella header "/absolute/path/to/Header.h"  → umbrella header "Header.h"
    //   umbrella "/absolute/path/to/dir"               → umbrella "Headers"
    let modulemapContent = await fs.readFile(modulemapPath, 'utf-8');
    const destHeaders = path.join(frameworkPath, 'Headers');

    // The xcodebuild-generated modulemap uses `module X` but inside a .framework
    // bundle it must be `framework module X` so Clang resolves headers from Headers/.
    modulemapContent = modulemapContent.replace(/^module /m, 'framework module ');

    if (modulemapContent.includes('umbrella header')) {
      // Extract the umbrella header path to decide how to rewrite it.
      const umbrellaPathMatch = modulemapContent.match(/umbrella header "([^"]+)"/);
      if (umbrellaPathMatch && path.isAbsolute(umbrellaPathMatch[1])) {
        // Absolute path (from xcodebuild-generated modulemaps) — strip to just the filename.
        // Relative paths are preserved — they resolve correctly relative to the framework's Headers/ dir.
        const filename = path.basename(umbrellaPathMatch[1]);
        modulemapContent = modulemapContent.replace(
          /umbrella header "[^"]+"/,
          `umbrella header "${filename}"`
        );
      }

      // Copy the umbrella header if not already in Headers/
      const umbrellaMatch = modulemapContent.match(/umbrella header "([^"]+)"/);
      if (umbrellaMatch) {
        const umbrellaName = umbrellaMatch[1];
        const destUmbrella = path.join(destHeaders, umbrellaName);
        if (!(await fs.pathExists(destUmbrella))) {
          const umbrellaSource = await findFirstExisting([
            path.join(checkoutDir, productName, 'Module', umbrellaName),
            path.join(checkoutDir, 'Sources', productName, umbrellaName),
            path.join(checkoutDir, productName, umbrellaName),
          ]);
          if (umbrellaSource) {
            await fs.copy(umbrellaSource, destUmbrella);
          }
        }
      }
    } else {
      // Directory-based umbrella — rewrite to point to the framework's Headers/ dir
      modulemapContent = modulemapContent.replace(/umbrella "[^"]+"/, 'umbrella "Headers"');
    }
    await fs.writeFile(path.join(destModules, 'module.modulemap'), modulemapContent, 'utf-8');
  }

  // 3. Copy Swift module interfaces if they exist (for Swift packages)
  const swiftmoduleDir = path.join(
    derivedDataPath,
    'Build',
    'Intermediates.noindex',
    `${productName}.build`,
    `${buildType}-${buildFolderPrefix}`,
    `${productName}.build`,
    'Objects-normal'
  );
  if (await fs.pathExists(swiftmoduleDir)) {
    for (const arch of await fs.readdir(swiftmoduleDir)) {
      const swiftinterface = path.join(swiftmoduleDir, arch, `${productName}.swiftinterface`);
      if (await fs.pathExists(swiftinterface)) {
        const destSwiftmodule = path.join(frameworkPath, 'Modules', `${productName}.swiftmodule`);
        await fs.mkdirp(destSwiftmodule);
        await fs.copy(
          swiftinterface,
          path.join(destSwiftmodule, `${arch}-apple-ios.swiftinterface`)
        );
      }
    }
  }
}

/** Recursively searches a directory for an xcframework with the given product name. */
export async function findXCFrameworkInDir(
  dir: string,
  productName: string
): Promise<string | null> {
  assertSafeSPMIdentifier(productName, 'productName');
  const target = `${productName}.xcframework`;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === target) return fullPath;
      const found = await findXCFrameworkInDir(fullPath, productName);
      if (found) return found;
    }
  }
  return null;
}

/** Returns the first path that exists, or null if none do. */
export async function findFirstExisting(paths: string[]): Promise<string | null> {
  for (const p of paths) {
    if (await fs.pathExists(p)) return p;
  }
  return null;
}

/**
 * Formats a version requirement for Package.swift.
 */
export function formatVersionRequirement(version: SPMPackageDependencyConfig['version']): string {
  if ('exact' in version) return `exact: "${version.exact}"`;
  if ('from' in version) return `from: "${version.from}"`;
  if ('branch' in version) return `branch: "${version.branch}"`;
  if ('revision' in version) return `revision: "${version.revision}"`;
  throw new Error(`Invalid SPM version: ${JSON.stringify(version)}`);
}

/**
 * Generates a minimal Package.swift to build a standalone SPM dependency as a dynamic library.
 */
function generateStandaloneSPMPackageSwift(dep: SPMPackageDependencyConfig): string {
  assertSafeSPMIdentifier(dep.productName, 'productName');
  // derivePackageNameFromUrl strips the last URL segment without sanitizing, so re-check.
  const packageName = dep.packageName || derivePackageNameFromUrl(dep.url);
  assertSafeSPMIdentifier(packageName, 'packageName');
  const versionReq = formatVersionRequirement(dep.version);

  return `// swift-tools-version: 5.9
// Auto-generated for standalone SPM dependency build

import PackageDescription

let package = Package(
    name: "${dep.productName}-standalone",

    platforms: [
        .iOS("16.4")
    ],

    products: [
        .library(
            name: "${dep.productName}-standalone",
            type: .dynamic,
            targets: ["${dep.productName}-standalone"]
        )
    ],

    dependencies: [
        .package(url: "${dep.url}", ${versionReq})
    ],

    targets: [
        .target(
            name: "${dep.productName}-standalone",
            dependencies: [
                .product(name: "${dep.productName}", package: "${packageName}")
            ],
            path: "Sources"
        )
    ]
)
`;
}

/** The `.spm-deps` directory of a shared dependency, or of one of its variants. */
export function getSharedSPMDepStorageName(
  dep: SPMPackageDependencyConfig,
  variant?: SPMPackageVariantConfig
): string {
  if (!variant) {
    return dep.productName;
  }
  assertSafeSPMIdentifier(variant.name, 'variant name');
  return `${dep.productName}-${variant.name}`;
}

/**
 * Throws unless `variant` can be built as the SwiftPM plugin builds it from source: the package
 * at one exact version, with manifest patches of its own.
 */
function assertBuildableSPMVariant(
  dep: SPMPackageDependencyConfig,
  variant: SPMPackageVariantConfig
): void {
  const what = `Cannot build the "${variant.name}" variant of ${dep.productName} from ${dep.url}.`;
  if (!('exact' in dep.version)) {
    throw new Error(
      `${what} spm.config.json pins ${dep.productName} to ${JSON.stringify(dep.version)}, and the SwiftPM plugin ` +
        'refuses a variant of a package without an exact version, so the prebuilt variant would match no source build. ' +
        `Pin ${dep.productName} with "exact", or remove the variant.`
    );
  }
  if (!variant.manifestPatches?.length) {
    throw new Error(
      `${what} The variant has no "manifestPatches" in spm.config.json, so it would build the same ` +
        `${dep.productName} as the default. Give it the patches that make it differ, or remove it.`
    );
  }
}

function binaryVariantError(
  dep: SPMPackageDependencyConfig,
  variant: SPMPackageVariantConfig
): Error {
  const { productName } = dep;
  return new Error(
    `Cannot build the "${variant.name}" variant of ${productName} from ${dep.url}. ${productName} ships as a ` +
      'prebuilt XCFramework (a .binaryTarget), which manifest patches cannot change, so the variant would be ' +
      `a copy of the default ${productName}. Remove the variant, or depend on a package that builds ${productName} from source.`
  );
}

/**
 * Copies the prebuilt XCFramework of `dep` (a `.binaryTarget`) to `destPath`. Throws for a
 * variant instead: manifest patches cannot change a binary, so the copy would be the default.
 */
async function copyBinarySPMDependencyAsync(
  xcframeworkPath: string,
  destPath: string,
  dep: SPMPackageDependencyConfig,
  variant: SPMPackageVariantConfig | undefined
): Promise<void> {
  if (variant) {
    throw binaryVariantError(dep, variant);
  }
  await fs.mkdirp(path.dirname(destPath));
  await fs.remove(destPath);
  await spawnAsync('rsync', ['-a', `${xcframeworkPath}/`, `${destPath}/`], { stdio: 'pipe' });
}

/**
 * Builds a standalone SPM dependency as an xcframework and stores it at the shared location.
 *
 * This is called on first encounter when building a product that depends on an SPM package.
 * The resulting xcframework is shared across all products that use the same dependency,
 * preventing duplicate symbols at runtime.
 *
 * If this dependency depends on other shared SPM deps, those are built first (recursively)
 * and provided as binary targets to avoid statically linking duplicate code.
 *
 * @param dep The SPM package dependency config
 * @param buildType Build flavor (Debug or Release)
 * @param allSharedDeps Map of all shared SPM deps (productName → config) for inter-dep detection
 * @param platforms Build platforms to target (defaults to iOS + iOS Simulator)
 * @param variant One of `dep.variants`: builds the same product with the variant's manifest
 *   patches into `<productName>-<variant name>/` instead of `<productName>/`.
 */
export async function buildSharedSPMDependencyAsync(
  dep: SPMPackageDependencyConfig,
  buildType: BuildFlavor,
  allSharedDeps: Map<string, SPMPackageDependencyConfig> = new Map(),
  platforms: BuildPlatform[] = ['iOS', 'iOS Simulator'],
  storageRoot: string = Frameworks.getSharedSPMDepsRoot(),
  variant?: SPMPackageVariantConfig
): Promise<void> {
  const productName = dep.productName;
  assertSafeSPMIdentifier(productName, 'productName');
  if (dep.packageName != null) {
    assertSafeSPMIdentifier(dep.packageName, 'packageName');
  }
  if (variant) {
    assertBuildableSPMVariant(dep, variant);
  }

  // Check if already built
  const getFrameworkPath = (name: string): string =>
    path.join(storageRoot, name, buildType.toLowerCase(), `${name}.xcframework`);

  const storageName = getSharedSPMDepStorageName(dep, variant);
  const destPath = path.join(
    storageRoot,
    storageName,
    buildType.toLowerCase(),
    `${productName}.xcframework`
  );

  if (await fs.pathExists(destPath)) {
    logger.info(`⏭️  Shared SPM dep ${chalk.cyan(storageName)} already exists for ${buildType}`);
    return;
  }

  logger.verbose(
    `🔨 Building shared SPM dependency ${chalk.cyan(storageName)} [${buildType.toLowerCase()}]...`
  );

  // Set up build directory under .spm-deps/<storageName>/
  // SourcePackages are shared across all shared dep builds via -clonedSourcePackagesDirPath
  // so xcodebuild clones each transitive dependency only once. DerivedData is per-dep
  // to avoid "Multiple commands produce" conflicts between different dep builds.
  const spmDepsRoot = storageRoot;
  const buildDir = path.join(spmDepsRoot, storageName, '_build');
  const derivedDataPath = path.join(buildDir, 'DerivedData');
  const sharedSourcePackages = path.join(spmDepsRoot, '_SourcePackages');
  await fs.mkdirp(sharedSourcePackages);
  const sourcesDir = path.join(buildDir, 'Sources');

  // Only re-resolve if the Package.swift has changed (avoids re-downloading deps).
  // The stub and Package.swift are deterministic, so we compare against the previous content.
  await fs.mkdirp(sourcesDir);

  const stubPath = path.join(sourcesDir, 'Stub.swift');
  const stubContent = `// Stub file for standalone SPM dependency build\nimport Foundation\n`;
  const packageSwiftContent = generateStandaloneSPMPackageSwift(dep);
  const packageSwiftPath = path.join(buildDir, 'Package.swift');

  const existingPackageSwift = (await fs.pathExists(packageSwiftPath))
    ? await fs.readFile(packageSwiftPath, 'utf-8')
    : null;
  const needsResolve = existingPackageSwift !== packageSwiftContent;

  await fs.writeFile(stubPath, stubContent, 'utf-8');
  await fs.writeFile(packageSwiftPath, packageSwiftContent, 'utf-8');

  if (needsResolve) {
    // Package.swift changed or first run — resolve from scratch
    await resolveSPMDependenciesAndPatch(buildDir);
  } else {
    logger.verbose(`   ⏭️  SPM dependencies already resolved (Package.swift unchanged)`);
  }

  // Build from the dependency's own checkout so we get a framework with the correct
  // module name. The wrapper approach produces `<name>-standalone.framework` which has
  // the wrong module name. Building the checkout directly uses the dependency's own
  // Package.swift and scheme, producing `<name>.framework`.
  //
  // We copy the checkout to a clean location outside .build/ because SPM gets confused
  // about the workspace root when the checkout is nested inside another SPM workspace.
  const checkoutsDir = path.join(buildDir, '.build', 'checkouts');
  // Covers the URL-derived branch that bypasses the top-of-function check.
  const packageName = dep.packageName || derivePackageNameFromUrl(dep.url);
  assertSafeSPMIdentifier(packageName, 'packageName');
  const checkoutSource = path.join(checkoutsDir, packageName);

  if (!(await fs.pathExists(checkoutSource))) {
    throw new Error(
      `Checkout not found for ${productName} at ${checkoutSource}. ` +
        `Available: ${(await fs.readdir(checkoutsDir)).join(', ')}`
    );
  }

  // Check if this is a binary xcframework (pre-compiled, not built from source).
  // If the Package.swift contains a .binaryTarget for this product, the xcframework
  // is downloaded during resolution — just copy it to the shared location.
  const checkoutPkgSwift = await fs.readFile(path.join(checkoutSource, 'Package.swift'), 'utf-8');
  if (checkoutPkgSwift.includes('.binaryTarget(')) {
    // Look for the downloaded artifact in SPM's artifacts cache
    const artifactsDir = path.join(buildDir, '.build', 'artifacts');
    if (await fs.pathExists(artifactsDir)) {
      const xcframeworkPath = await findXCFrameworkInDir(artifactsDir, productName);
      if (xcframeworkPath) {
        await copyBinarySPMDependencyAsync(xcframeworkPath, destPath, dep, variant);
        logger.info(
          `✅ Copied binary SPM dep ${chalk.cyan(productName)} → ${path.relative(process.cwd(), destPath)}`
        );
        // Keep buildDir for caching — resolved artifacts persist for reuse
        return;
      }
    }
    logger.warn(
      `⚠️  ${productName} has .binaryTarget but xcframework not found in artifacts, falling back to build`
    );
  }

  // Copy checkout to a clean location so xcodebuild can resolve its own dependencies.
  // We patch the copy to ensure xcodebuild produces a .framework bundle:
  //  - Remove .xcodeproj/.xcworkspace so xcodebuild uses Package.swift for SPM resolution
  //  - Force the library type to .dynamic (automatic defaults to static → no .framework)
  const cleanBuildDir = path.join(buildDir, '_pkg');
  await fs.remove(cleanBuildDir);
  await spawnAsync('rsync', ['-a', `${checkoutSource}/`, `${cleanBuildDir}/`], { stdio: 'pipe' });
  // Make the copy writable (git checkouts may be read-only)
  await spawnAsync('chmod', ['-R', 'u+w', cleanBuildDir], { stdio: 'pipe' });
  for (const entry of await fs.readdir(cleanBuildDir)) {
    if (entry.endsWith('.xcodeproj') || entry.endsWith('.xcworkspace')) {
      await fs.remove(path.join(cleanBuildDir, entry));
    }
  }
  // Patch Package.swift: change `.library(name: "...", targets:` to `.library(name: "...", type: .dynamic, targets:`
  // so that xcodebuild produces a .framework bundle instead of a static archive.
  const pkgSwift = path.join(cleanBuildDir, 'Package.swift');
  let pkgSwiftContent = await fs.readFile(pkgSwift, 'utf-8');
  pkgSwiftContent = pkgSwiftContent.replace(
    /\.library\(\s*name:\s*"([^"]+)",\s*targets:/g,
    '.library(name: "$1", type: .dynamic, targets:'
  );
  pkgSwiftContent = applyManifestPatches(
    pkgSwiftContent,
    variant ? { ...dep, manifestPatches: variant.manifestPatches } : dep
  );
  // xcodebuild copies a .binaryTarget's framework into Build/Products, where the fallback
  // below would pick it up as this variant's build.
  if (
    variant &&
    new RegExp(`\\.binaryTarget\\(\\s*name:\\s*"${productName}"`).test(pkgSwiftContent)
  ) {
    throw binaryVariantError(dep, variant);
  }
  await fs.writeFile(pkgSwift, pkgSwiftContent, 'utf-8');

  // Detect inter-dependencies with other shared SPM deps.
  // If SDWebImageWebPCoder depends on SDWebImage (also a shared dep), we need to:
  // 1. Build SDWebImage first (recursively)
  // 2. Patch this checkout's Package.swift to use SDWebImage as a binary target
  // This prevents SDWebImage from being statically linked into SDWebImageWebPCoder,
  // which would cause duplicate symbols at runtime.
  if (allSharedDeps.size > 0) {
    const interDeps = getSharedInterDeps(pkgSwiftContent, allSharedDeps);
    // Filter out self-reference
    const externalInterDeps = interDeps.filter((d) => d !== productName);

    if (externalInterDeps.length > 0) {
      logger.verbose(
        `   🔗 ${productName} depends on shared deps: ${externalInterDeps.map((d) => chalk.cyan(d)).join(', ')}`
      );

      // Recursively build any inter-deps that haven't been built yet
      for (const interDepName of externalInterDeps) {
        const interDep = allSharedDeps.get(interDepName);
        if (interDep && !(await fs.pathExists(getFrameworkPath(interDepName)))) {
          logger.verbose(`   ↳ Building dependency ${chalk.cyan(interDepName)} first...`);
          await buildSharedSPMDependencyAsync(
            interDep,
            buildType,
            allSharedDeps,
            platforms,
            storageRoot
          );
        }
      }

      // Patch the checkout's Package.swift to use pre-built binary targets
      const builtDeps = new Map<string, string>();
      for (const interDepName of externalInterDeps) {
        const xcfwPath = getFrameworkPath(interDepName);
        if (await fs.pathExists(xcfwPath)) {
          builtDeps.set(interDepName, xcfwPath);
        }
      }
      if (builtDeps.size > 0) {
        await patchCheckoutWithSharedDeps(pkgSwift, builtDeps);
      }
    }
  }

  for (const platform of platforms) {
    const args = [
      '-scheme',
      productName,
      '-destination',
      `generic/platform=${platform}`,
      '-derivedDataPath',
      derivedDataPath,
      '-clonedSourcePackagesDirPath',
      sharedSourcePackages,
      '-configuration',
      buildType,
      'SKIP_INSTALL=NO',
      'BUILD_LIBRARY_FOR_DISTRIBUTION=YES',
      ...(buildType === 'Release'
        ? ['GCC_PREPROCESSOR_DEFINITIONS=$(inherited) NDEBUG=1 NS_BLOCK_ASSERTIONS=1']
        : ['GCC_PREPROCESSOR_DEFINITIONS=$(inherited) DEBUG=1']),
      'build',
    ];

    const { code, error: buildError } = await spawnXcodeBuildWithSpinner(
      args,
      cleanBuildDir,
      `Building ${chalk.cyan(productName)} for ${chalk.green(platform)}/${chalk.green(buildType.toLowerCase())}`
    );

    if (code !== 0) {
      throw new Error(
        `Failed to build shared SPM dep ${productName} for ${platform}:\n${buildError}\n\nxcodebuild ${args.join(' ')}`
      );
    }
  }

  // Collect built frameworks for xcframework creation
  const frameworkArgs: string[] = ['-create-xcframework'];

  for (const platform of platforms) {
    const buildFolderPrefix = getBuildFolderPrefixForPlatform(platform);
    const buildProductsDir = path.join(
      derivedDataPath,
      'Build',
      'Products',
      `${buildType}-${buildFolderPrefix}`
    );
    // Check PackageFrameworks/ first (where SPM places dependency frameworks),
    // then the top-level build products dir
    const candidatePaths = [
      path.join(buildProductsDir, 'PackageFrameworks', `${productName}.framework`),
      path.join(buildProductsDir, `${productName}.framework`),
    ];

    const frameworkPath = await findFirstExisting(candidatePaths);
    const dsymPath = await findFirstExisting(candidatePaths.map((p) => `${p}.dSYM`));

    if (frameworkPath) {
      // SPM's PackageFrameworks/ output doesn't include Headers/ or Modules/ —
      // they're in the build intermediates. We need to copy them into the framework
      // so the xcframework can be used as a build dependency with module imports.
      await enrichFrameworkWithHeaders(
        frameworkPath,
        productName,
        cleanBuildDir,
        derivedDataPath,
        buildFolderPrefix,
        buildType
      );
      frameworkArgs.push('-framework', frameworkPath);
      if (dsymPath) {
        frameworkArgs.push('-debug-symbols', dsymPath);
      }
    } else {
      // The dependency might be delivered as a binary xcframework (not built from source).
      // Check SourcePackages/artifacts for it.
      const artifactXCFrameworkPath = path.join(
        derivedDataPath,
        'SourcePackages',
        'artifacts',
        packageName,
        productName,
        `${productName}.xcframework`
      );

      if (await fs.pathExists(artifactXCFrameworkPath)) {
        await copyBinarySPMDependencyAsync(artifactXCFrameworkPath, destPath, dep, variant);
        logger.info(`✅ Copied binary SPM dep ${chalk.cyan(productName)} to shared location`);

        // Clean up build directory
        await fs.remove(buildDir);
        return;
      }

      logger.warn(
        `⚠️  Framework not found for ${productName} at platform ${platform}. Checked:\n` +
          candidatePaths.map((p) => `      ${p}`).join('\n')
      );
    }
  }

  // Create the xcframework
  await fs.mkdirp(path.dirname(destPath));
  await fs.remove(destPath);
  frameworkArgs.push('-output', destPath);

  const { code, error: composeError } = await spawnXcodeBuildWithSpinner(
    frameworkArgs,
    buildDir,
    `Composing ${chalk.cyan(productName)}.xcframework`
  );

  if (code !== 0) {
    throw new Error(`Failed to compose xcframework for ${productName}:\n${composeError}`);
  }

  // Keep the build directory for caching — resolved checkouts persist so
  // subsequent rebuilds (after deleting the xcframework) skip re-downloading.
  // Only DerivedData is cleaned since it's large and not reusable across builds.
  await fs.remove(derivedDataPath);

  logger.info(
    `✅ Built shared SPM dep ${chalk.cyan(storageName)} → ${path.relative(process.cwd(), destPath)}`
  );
}
