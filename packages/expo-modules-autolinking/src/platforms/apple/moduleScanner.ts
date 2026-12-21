import fs from 'fs';
import path from 'path';

import type { SearchResults, SupportedPlatform } from '../../types';
import { isPathInside } from '../../utils';

/**
 * Scanner platform names by autolinking platform. The umbrella `apple` platform isn't listed, so it
 * links every scanned module.
 */
const SCANNER_PLATFORM_NAMES: Record<string, string> = {
  ios: 'iOS',
  macos: 'macOS',
  tvos: 'tvOS',
};

/** An `@ExpoModule`, `@SharedObject` or `@ExpoView` class that the scanner found. */
interface ScannedClass {
  /** The Swift class name. */
  name: string;
  /**
   * The `@ExpoModule("Foo")` or `@SharedObject("Foo")` name, or the class name. Unused: core reads
   * the runtime `_jsName`, which must stay below a module's own `Name(...)` in `ModuleHolder.name`.
   */
  jsName: string;
  /** The spelled access modifier, or `internal` when none is written. */
  accessLevel: 'open' | 'public' | 'package' | 'internal' | 'fileprivate' | 'private';
  /**
   * Absolute path of the source file the module was found in, as the scanner reports it. Symlinks
   * are resolved with Foundation, which isn't always `fs.realpathSync`'s result on macOS: see
   * `resolveScannedFile`.
   */
  file: string;
  /**
   * The Apple platforms the class compiles on. Empty when the condition can't be evaluated
   * statically (`#if DEBUG`, `canImport(...)`).
   */
  platforms: string[];
}

interface ScanWarning {
  message: string;
  file: string;
  line: number;
}

export interface ScanPackagesOutput {
  schemaVersion: number;
  modules: ScannedClass[];
  sharedObjects?: ScannedClass[];
  views?: ScannedClass[];
  warnings: ScanWarning[];
  stats: { filesScanned: number; filesParsed: number; durationMs: number };
}

/** The part of the `expo-modules-macros` API used here. */
export interface ModulesScanner {
  scanPackages(paths: string[], options?: { timeout?: number }): Promise<ScanPackagesOutput>;
}

/**
 * Loads `expo-modules-macros`, a dependency of the installed `expo-modules-core` at the given
 * path. Returns null when it's missing.
 */
export function loadModulesScanner(resolutionBasePath: string): ModulesScanner | null {
  try {
    const scanner = require(
      require.resolve('expo-modules-macros', { paths: [resolutionBasePath] })
    );
    // `scanModules` is the name before expo-modules-macros 0.37.0.
    const scanPackages = scanner?.scanPackages ?? scanner?.scanModules;
    return typeof scanPackages === 'function' ? { scanPackages } : null;
  } catch {
    return null;
  }
}

/** Mirrors `prunedDirectoryNames` in the scanner's `SourceScan.swift`. */
const PRUNED_DIRECTORY_NAMES = new Set([
  '.build',
  'Pods',
  '.git',
  'node_modules',
  'Tests',
  'UITests',
  '__tests__',
  '__mocks__',
  'example',
  'examples',
  'e2e',
]);

/** An `@ExpoModule` attribute, possibly after other attributes, at the start of a line. */
const MODULE_ANNOTATION_PATTERN = /^[ \t]*(?:@\w+(?:\([^)\n]*\))?[ \t]+)*@ExpoModule\b/m;

/**
 * Whether any Swift source in the package has an `@ExpoModule` attribute. A plain text search, used
 * when the scan didn't complete.
 */
export function hasModuleAnnotations(packageRoot: string): boolean {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(packageRoot, { withFileTypes: true });
  } catch {
    return false;
  }
  for (const entry of entries) {
    const entryPath = path.join(packageRoot, entry.name);
    if (entry.isDirectory()) {
      if (!PRUNED_DIRECTORY_NAMES.has(entry.name) && hasModuleAnnotations(entryPath)) {
        return true;
      }
    } else if (entry.isFile() && entry.name.endsWith('.swift')) {
      try {
        if (MODULE_ANNOTATION_PATTERN.test(fs.readFileSync(entryPath, 'utf8'))) {
          return true;
        }
      } catch {}
    }
  }
  return false;
}

/**
 * The directory to scan for each package. Paths are realpath-resolved, and a directory shared by
 * two package names (an npm alias) is kept for the first one. The scanner's paths aren't always
 * the same as these: see `resolveScannedFile`.
 */
export function collectPackageRoots(searchResults: SearchResults): Record<string, string> {
  const packageRoots: Record<string, string> = {};
  const seenRoots = new Set<string>();
  for (const [packageName, revision] of Object.entries(searchResults)) {
    let root: string;
    try {
      root = fs.realpathSync(revision.path);
    } catch {
      continue;
    }
    if (seenRoots.has(root)) {
      continue;
    }
    seenRoots.add(root);
    packageRoots[packageName] = root;
  }
  return packageRoots;
}

/**
 * Scans all package roots in one run and prints the scanner's warnings. Returns null, with a
 * warning, when the scan fails.
 */
export async function scanExpoModulesAsync(
  scanner: ModulesScanner,
  packageRoots: Record<string, string>
): Promise<ScanPackagesOutput | null> {
  const roots = Object.values(packageRoots);
  if (!roots.length) {
    return null;
  }

  let output: ScanPackagesOutput;
  try {
    output = await scanner.scanPackages(roots, { timeout: 5000 });
  } catch (error: any) {
    console.warn(
      `warning: Scanning for Expo modules failed, only modules declared in expo-module.config.json will be linked: ${error.message ?? error}`
    );
    return null;
  }

  for (const warning of output.warnings) {
    console.warn(
      `${warning.file}:${warning.line}: warning: ${warning.message}. If a module class is declared inside this conditional compilation block, declare it in expo-module.config.json to link it.`
    );
  }
  return output;
}

/** A scanned class that is linked in a package. */
export interface PackageClass {
  /** The Swift class name. */
  name: string;
  /** Path of the source file the class was found in, inside the real path of its package root. */
  file: string;
}

/** The scanned classes of each kind, by package name. */
export interface ScannedPackageClasses {
  /** The `@ExpoModule` classes. */
  modules: Record<string, PackageClass[]>;
  /** The `@SharedObject` classes. */
  sharedObjects: Record<string, PackageClass[]>;
  /** The `@ExpoView` classes. */
  views: Record<string, PackageClass[]>;
}

/**
 * Groups the scanned modules, shared objects and views by package, as `groupScannedClasses` does.
 */
export function groupScannedPackageClasses(
  output: ScanPackagesOutput,
  packageRoots: Record<string, string>,
  platform: SupportedPlatform
): ScannedPackageClasses {
  return {
    modules: groupScannedModules(output, packageRoots, platform),
    // An internal shared object or view can still be in `@ExpoModule(classes:)` or `@ExpoModule(views:)`,
    // so the internal ones don't warn.
    sharedObjects: groupScannedClasses(output.sharedObjects ?? [], null, packageRoots, platform),
    views: groupScannedClasses(output.views ?? [], null, packageRoots, platform),
  };
}

/**
 * Groups the scanned modules by package, as `groupScannedClasses` does.
 */
export function groupScannedModules(
  output: ScanPackagesOutput,
  packageRoots: Record<string, string>,
  platform: SupportedPlatform
): Record<string, PackageClass[]> {
  return groupScannedClasses(output.modules, '@ExpoModule', packageRoots, platform);
}

/**
 * The real path of a scanned source file, to compare with realpath-resolved directories (the package
 * roots here, the pod directories in `apple.ts`).
 * The scanner resolves symlinks with Foundation, which drops the `/private` prefix of `/private/tmp`
 * and `/private/var` on macOS, so its paths differ from `fs.realpathSync` for a project in those
 * directories. Falls back to the reported path when the file can't be resolved.
 */
function resolveScannedFile(file: string): string {
  try {
    return fs.realpathSync(file);
  } catch {
    return file;
  }
}

/**
 * Groups the scanned classes by the package with the longest root containing their source file.
 * Leaves out classes that aren't `public` or `open` or don't compile for the platform, and lists
 * each class once per package, with the first file it was found in. Warns about an internal class
 * and about a class outside every root when `macroName` (the macro of the classes) is given.
 */
function groupScannedClasses(
  classes: ScannedClass[],
  macroName: string | null,
  packageRoots: Record<string, string>,
  platform: SupportedPlatform
): Record<string, PackageClass[]> {
  const rootEntries = Object.entries(packageRoots).sort(
    ([, rootA], [, rootB]) => rootB.length - rootA.length
  );
  const findOwner = (file: string) => rootEntries.find(([, root]) => isPathInside(file, root));
  const grouped: Record<string, PackageClass[]> = {};
  const seenClassesByPackage: Record<string, Set<string>> = {};
  const warnedClasses = new Set<string>();

  for (const scannedClass of classes) {
    // Skip a malformed entry instead of failing the whole scan.
    if (typeof scannedClass.file !== 'string' || typeof scannedClass.name !== 'string') {
      continue;
    }
    if (!compilesForPlatform(scannedClass, platform)) {
      continue;
    }
    if (scannedClass.accessLevel !== 'public' && scannedClass.accessLevel !== 'open') {
      // Only `internal` warns: it's the default, so likely a mistake. A lower level is an opt-out.
      if (
        macroName &&
        scannedClass.accessLevel === 'internal' &&
        !warnedClasses.has(scannedClass.file + scannedClass.name)
      ) {
        console.warn(
          `warning: The ${macroName} class '${scannedClass.name}' (${scannedClass.file}) is internal, so the generated modules provider cannot reference it. Declare it public to link it automatically, or use a lower access level such as private to opt it out of linking.`
        );
        warnedClasses.add(scannedClass.file + scannedClass.name);
      }
      continue;
    }
    let file = scannedClass.file;
    let owner = findOwner(file);
    if (!owner) {
      file = resolveScannedFile(file);
      owner = findOwner(file);
    }
    if (!owner) {
      // The scanner only reads the package roots, so this path doesn't match its root as spelled.
      if (macroName && !warnedClasses.has(scannedClass.file + scannedClass.name)) {
        console.warn(
          `warning: The ${macroName} class '${scannedClass.name}' (${scannedClass.file}) is not inside any of the scanned packages, so it won't be linked. Declare it in expo-module.config.json to link it.`
        );
        warnedClasses.add(scannedClass.file + scannedClass.name);
      }
      continue;
    }
    const packageName = owner[0];
    seenClassesByPackage[packageName] ??= new Set<string>();
    const seenClasses = seenClassesByPackage[packageName];
    if (seenClasses.has(scannedClass.name)) {
      continue;
    }
    seenClasses.add(scannedClass.name);
    (grouped[packageName] ??= []).push({ name: scannedClass.name, file });
  }
  return grouped;
}

/**
 * Whether the scanned class compiles for the platform. An empty list is a condition the scanner
 * couldn't evaluate (it already warned), so the class is left out for the umbrella platform too.
 */
function compilesForPlatform(scannedClass: ScannedClass, platform: SupportedPlatform): boolean {
  const targetPlatformName = SCANNER_PLATFORM_NAMES[platform];
  return (
    !!scannedClass.platforms?.length &&
    (!targetPlatformName || scannedClass.platforms.includes(targetPlatformName))
  );
}

/** The names of the scanned classes of each kind. */
export interface ScannedClassNames {
  /** The `@ExpoModule` classes. */
  modules: string[];
  /** The `@SharedObject` classes. */
  sharedObjects: string[];
  /** The `@ExpoView` classes. */
  views: string[];
}

/**
 * Picks the inline classes from the scan: the ones that compile for the platform, each name once,
 * sorted by code unit. Inline modules compile in the app target, the Swift module of the modules
 * provider, so it can reference `internal` and `package` classes too. A `private` or `fileprivate`
 * class is an opt-out.
 */
export function pickInlineClassNames(
  output: ScanPackagesOutput,
  platform: SupportedPlatform
): ScannedClassNames {
  const pick = (classes: ScannedClass[] = []) => {
    const names = classes
      .filter(
        (scannedClass) =>
          typeof scannedClass.name === 'string' &&
          scannedClass.accessLevel !== 'private' &&
          scannedClass.accessLevel !== 'fileprivate' &&
          compilesForPlatform(scannedClass, platform)
      )
      .map((scannedClass) => scannedClass.name);
    return [...new Set(names)].sort();
  };
  return {
    modules: pick(output.modules),
    sharedObjects: pick(output.sharedObjects),
    views: pick(output.views),
  };
}
