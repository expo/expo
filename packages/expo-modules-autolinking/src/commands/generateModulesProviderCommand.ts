import type commander from 'commander';
import { InvalidOptionArgumentError, Option } from 'commander';

import { findModulesAsync } from '../autolinking/findModules';
import { generateModulesProviderAsync } from '../autolinking/generatePackageList';
import { resolveModulesAsync } from '../autolinking/resolveModules';
import { hasModuleAnnotations } from '../platforms/apple/moduleScanner';
import { readPodfileProperties } from '../platforms/apple/podfileProperties';
import type { SearchResults, SupportedPlatform } from '../types';
import type { AutolinkingCommonArguments } from './autolinkingOptions';
import { createAutolinkingOptionsLoader, registerAutolinkingArguments } from './autolinkingOptions';

interface GenerateModulesProviderArguments extends AutolinkingCommonArguments {
  target: string;
  targetName?: string;
  podfilePropertiesFilePath: string;
  strictPodfileProperties?: boolean;
  entitlement?: string;
  packages?: string[] | null;
  targetPlatform?: SupportedPlatform;
  appRoot?: string;
  swiftModuleName?: Map<string, string>;
}

type PartialPodfileProperties = {
  'expo.inlineModules.watchedDirectories'?: string;
  'expo.inlineModules.xcodeProjectTargets'?: string;
};

/**
 * Warns about expected packages missing from the resolution. When the scan failed, returns the
 * packages left empty that don't declare their modules but have `@ExpoModule` in their sources.
 */
export function findPackagesMissingScannedModules(
  expectedPackageNames: string[],
  resolvedModules: { packageName: string; modules?: unknown[] }[],
  scanSucceeded: boolean,
  searchResults: SearchResults
): string[] {
  const modulesByName = new Map(resolvedModules.map((module) => [module.packageName, module]));
  const packagesMissingModules: string[] = [];

  for (const packageName of expectedPackageNames) {
    const resolvedModule = modulesByName.get(packageName);
    if (!resolvedModule) {
      console.warn(
        `warning: Package '${packageName}' was integrated at pod install but is missing from the current resolution. Run pod install if it should still be linked.`
      );
      continue;
    }
    const revision = searchResults[packageName];
    if (
      !scanSucceeded &&
      !resolvedModule.modules?.length &&
      revision &&
      !revision.config?.declaresAppleModules() &&
      hasModuleAnnotations(revision.path)
    ) {
      packagesMissingModules.push(packageName);
    }
  }
  return packagesMissingModules;
}

export function parseSwiftModuleName(
  value: string,
  swiftModuleNamesByPod: Map<string, string> | undefined
): Map<string, string> {
  const separator = value.indexOf('=');
  const podName = value.slice(0, separator);
  const moduleName = value.slice(separator + 1);
  if (separator === -1 || !podName || !moduleName) {
    throw new InvalidOptionArgumentError(
      'Pass the pod name and the name of the SwiftPM target it builds as, in the form <podName>=<targetName>. For example: ProviderPod=PublicKit.'
    );
  }
  return new Map(swiftModuleNamesByPod).set(podName, moduleName);
}

export function generateModulesProviderCommand(cli: commander.CommanderStatic) {
  return registerAutolinkingArguments(cli.command('generate-modules-provider [searchPaths...]'))
    .option(
      '-t, --target <path>',
      'Path to the target file, where the package list should be written to.'
    )
    .option(
      '--target-name <name>',
      'Name of the user target the package list is generated for. Used to match against the inline modules targets.'
    )
    .option('--entitlement <path>', 'Path to the Apple code signing entitlements file.')
    .option(
      '-p, --packages <packages...>',
      'Names of the packages to include in the generated modules provider.'
    )
    .addOption(
      new Option(
        '--target-platform <platform>',
        'The concrete Apple platform the target builds for. Decides which conditionally compiled module classes are linked; without it every scanned class is linked.'
      ).choices(['ios', 'macos', 'tvos'])
    )
    .option('--app-root <path>', 'Path to the app root directory.')
    .option('--podfile-properties-file-path <path>', 'Path to the Podfile properties file.')
    .option(
      '--swift-module-name <podName=targetName>',
      'Name of the SwiftPM target a pod builds as, when it differs from the pod name. The Swift module name is derived from it as SwiftPM does. Repeat it for each pod. Takes precedence over `apple.swiftModuleName` in the module config.',
      parseSwiftModuleName
    )
    .option(
      '--strict-podfile-properties',
      'Stop with an error when the Podfile properties file cannot be read, instead of treating it as empty.',
      () => true,
      false
    )
    .action(
      async (searchPaths: string[] | null, commandArguments: GenerateModulesProviderArguments) => {
        const platform = commandArguments.platform ?? 'apple';
        const autolinkingOptionsLoader = createAutolinkingOptionsLoader({
          ...commandArguments,
          searchPaths,
        });
        const autolinkingOptions = await autolinkingOptionsLoader.getPlatformOptions(platform);

        const appRoot = commandArguments.appRoot ?? (await autolinkingOptionsLoader.getAppRoot());
        const expoModulesSearchResults = await findModulesAsync({
          autolinkingOptions: await autolinkingOptionsLoader.getPlatformOptions(platform),
          appRoot,
        });
        let scanSucceeded = false;
        const expoModulesResolveResults = await resolveModulesAsync(
          expoModulesSearchResults,
          { ...autolinkingOptions, platform },
          // Runs on every build, so a failed scan is retried by the next one.
          {
            scanNativeModules: true,
            scanPlatform: commandArguments.targetPlatform,
            onScanResult: (succeeded) => (scanSucceeded = succeeded),
            swiftModuleNamesByPod: commandArguments.swiftModuleName,
          }
        );

        const includeModules = new Set(commandArguments.packages ?? []);
        const filteredModules = expoModulesResolveResults.filter((module) =>
          includeModules.has(module.packageName)
        );

        const packagesMissingModules = findPackagesMissingScannedModules(
          commandArguments.packages ?? [],
          filteredModules,
          scanSucceeded,
          expoModulesSearchResults
        );

        const podfileProperties = readPodfileProperties(
          commandArguments.podfilePropertiesFilePath,
          { strict: commandArguments.strictPodfileProperties }
        ) as PartialPodfileProperties;

        const watchedDirectories = JSON.parse(
          podfileProperties['expo.inlineModules.watchedDirectories'] ?? '[]'
        );

        const inlineModulesTargets = JSON.parse(
          podfileProperties['expo.inlineModules.xcodeProjectTargets'] ?? '{"targets":[]}'
        );

        await generateModulesProviderAsync(filteredModules, {
          platform,
          targetPath: commandArguments.target,
          targetName: commandArguments.targetName,
          entitlementPath: commandArguments.entitlement ?? null,
          watchedDirectories,
          inlineModulesTargets,
          appRoot,
          corePath: expoModulesSearchResults['expo-modules-core']?.path ?? null,
          targetPlatform: commandArguments.targetPlatform,
        });

        // Otherwise the app would fail at runtime with a missing native module.
        if (packagesMissingModules.length > 0) {
          console.error(
            `error: Scanning for @ExpoModule classes didn't complete (see the warnings above), so the module classes of these packages are missing from the modules provider: ${packagesMissingModules.join(', ')}. Build again to retry the scan, or declare the classes in the package's expo-module.config.json.`
          );
          process.exitCode = 1;
        }
      }
    );
}
