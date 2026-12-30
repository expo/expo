import path from 'path';

import { loadModulesScanner, pickInlineClassNames } from '../platforms/apple/moduleScanner';
import type { ScannedClassNames } from '../platforms/apple/moduleScanner';
import type { ModuleIosConfig, SupportedPlatform } from '../types';
import { maybeRealpath } from '../utils';
import type { InlineModulesScanOptions } from './inlineModules';
import { getMirrorStateObject } from './inlineModules';

export interface IosInlineModulesScanOptions extends InlineModulesScanOptions {
  /** Path to the installed `expo-modules-core`, which depends on the scanner in `expo-modules-macros`. */
  corePath?: string | null;
  /** The platform the target builds for. Classes that don't compile for it aren't linked. */
  platform: SupportedPlatform;
}

/** The Swift inline modules, and the classes that inline code exports in the `$local` package. */
export interface IosInlineModules {
  /** All Swift inline modules. */
  modules: ModuleIosConfig[];
  /** The modules declared with the `@ExpoModule` macro (Expo Modules API 2.0). */
  expoModules: ModuleIosConfig[];
  /** The `@SharedObject` classes. */
  expoSharedObjects: string[];
  /** The `@ExpoView` classes. */
  expoViews: string[];
}

/**
 * Returns the Swift inline modules. The scanner of `expo-modules-macros` finds the classes declared
 * with the Expo Modules API 2.0 macros, as it does for the local modules. When the scan isn't
 * available, the `@ExpoModule` files are linked by their file names, without their shared objects
 * and views.
 */
export async function getIosInlineModulesClassNames(
  options: IosInlineModulesScanOptions
): Promise<IosInlineModules> {
  const stateObject = await getMirrorStateObject(options);
  const toConfig = (className: string): ModuleIosConfig => ({ class: className, name: null });
  const scanned = await scanInlineClassesAsync(options);

  if (!scanned) {
    return {
      modules: stateObject.swiftModuleClassNames.map(toConfig),
      expoModules: stateObject.swiftExpoModuleClassNames.map(toConfig),
      expoSharedObjects: [],
      expoViews: [],
    };
  }
  // The scan gives the class names of the `@ExpoModule` files, so their file names aren't used.
  const macroFileNames = new Set(stateObject.swiftExpoModuleClassNames);
  const definitionModules = stateObject.swiftModuleClassNames.filter(
    (className) => !macroFileNames.has(className)
  );
  return {
    modules: [...definitionModules, ...scanned.modules].map(toConfig),
    expoModules: scanned.modules.map(toConfig),
    expoSharedObjects: scanned.sharedObjects,
    expoViews: scanned.views,
  };
}

/**
 * Scans the watched directories for the classes declared with the Expo Modules API 2.0 macros.
 * Returns null when the scanner is missing or the scan fails.
 */
async function scanInlineClassesAsync({
  watchedDirectories,
  appRoot,
  corePath,
  platform,
}: IosInlineModulesScanOptions): Promise<ScannedClassNames | null> {
  const scanner = corePath ? loadModulesScanner(corePath) : null;
  if (!scanner) {
    return null;
  }
  const roots: string[] = [];
  for (const directory of watchedDirectories) {
    const root = await maybeRealpath(path.resolve(appRoot, directory));
    if (root) {
      roots.push(root);
    }
  }
  if (!roots.length) {
    return null;
  }

  try {
    const output = await scanner.scanPackages(roots, { timeout: 5000 });
    for (const warning of output.warnings) {
      console.warn(
        `${warning.file}:${warning.line}: warning: ${warning.message}. An inline class declared inside this conditional compilation block isn't linked. Move the class out of the block to link it.`
      );
    }
    return pickInlineClassNames(output, platform);
  } catch (error: any) {
    console.warn(
      `warning: Scanning the inline modules for Expo Modules API 2.0 classes failed, so the @ExpoModule classes are linked by their file names, and their shared objects and views aren't linked: ${error.message ?? error}. Build again to retry the scan.`
    );
    return null;
  }
}

function extractTargetNameFromPath(targetPath: string): string | undefined {
  const targetRegex = /\/Pods-(.+?)\/ExpoModulesProvider\.swift$/;
  return targetPath.match(targetRegex)?.[1];
}

export function isTargetInInlineModulesTargets({
  targetName,
  targetPath,
  inlineModulesTargets,
}: {
  targetName?: string;
  targetPath: string;
  inlineModulesTargets: { mainTarget?: string; targets: string[] };
}): boolean {
  const resolvedTargetName = targetName ?? extractTargetNameFromPath(targetPath);
  if (resolvedTargetName === undefined) {
    return false;
  }
  if (inlineModulesTargets.mainTarget) {
    return resolvedTargetName === inlineModulesTargets.mainTarget;
  }
  return inlineModulesTargets.targets.includes(resolvedTargetName);
}
