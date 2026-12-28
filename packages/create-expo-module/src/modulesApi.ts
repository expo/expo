import chalk from 'chalk';
import fs from 'node:fs';
import path from 'node:path';

import { getModulesApiV2UnsupportedFeatures, type Feature } from './features';
import type { NativePlatform, Platform } from './prompts';
import { UserError } from './utils/errors';

export const MODULES_API_VERSIONS = ['v1', 'v2'] as const;
export type ModulesApi = (typeof MODULES_API_VERSIONS)[number];

/** The Expo Modules API version of the native code of each platform. */
export type ModulesApiByPlatform = Record<NativePlatform, ModulesApi>;

const NATIVE_PLATFORM_NAMES: Record<NativePlatform, string> = {
  apple: 'Apple platforms',
  android: 'Android',
};

/** The v2 templates use native views and SwiftUI modifier registration introduced in SDK 59. */
const MIN_MODULES_API_V2_SDK = 59;

/**
 * Gets the template directory with the Expo Modules API 2.0 files. Templates published before
 * these files were added don't have it.
 */
export function getModulesApiV2Dir(templatePath: string): string {
  return path.join(templatePath, 'snippets', 'v2');
}

/**
 * Resolves the Expo Modules API version of the generated native code. The default, Expo Modules
 * API 2.0, falls back to 1.0 when the template or the project's Expo SDK doesn't support it.
 */
export function resolveModulesApi(
  requested: ModulesApi | undefined,
  templatePath: string,
  sdkVersion: number | null,
  v2NextStep?: string
): ModulesApi {
  if (requested === 'v1') {
    return 'v1';
  }
  const reason = getModulesApiV2UnsupportedReason(templatePath, sdkVersion);
  if (!reason) {
    return 'v2';
  }
  if (requested === 'v2') {
    throw createModulesApiV2Error(reason, v2NextStep);
  }
  console.log(chalk.yellow(`⚠️  Using the Expo Modules API 1.0, because ${reason}.`));
  return 'v1';
}

/**
 * Throws when the Expo Modules API 2.0 is requested and the project's Expo SDK doesn't support it.
 * Run this before loading the template, once the target platforms are known.
 */
export function assertModulesApiSupportedBySdk(
  requested: ModulesApi | undefined,
  sdkVersion: number | null,
  v2NextStep?: string
): void {
  const reason = getSdkUnsupportedReason(sdkVersion);
  if (requested === 'v2' && reason) {
    throw createModulesApiV2Error(reason, v2NextStep);
  }
}

function createModulesApiV2Error(
  reason: string,
  nextStep = 'Re-run the command with --modules-api v1 to use the Expo Modules API 1.0.'
): UserError {
  return new UserError(
    `Cannot generate Expo Modules API 2.0 code, because ${reason}.\n\n${nextStep}`
  );
}

function getSdkUnsupportedReason(sdkVersion: number | null): string | null {
  if (sdkVersion != null && sdkVersion < MIN_MODULES_API_V2_SDK) {
    return `the project uses Expo SDK ${sdkVersion} and the v2 templates require Expo SDK ${MIN_MODULES_API_V2_SDK} or later`;
  }
  return null;
}

function getModulesApiV2UnsupportedReason(
  templatePath: string,
  sdkVersion: number | null
): string | null {
  const sdkReason = getSdkUnsupportedReason(sdkVersion);
  if (sdkReason) {
    return sdkReason;
  }
  if (!fs.existsSync(getModulesApiV2Dir(templatePath))) {
    return 'this version of the module template does not include it';
  }
  return null;
}

/**
 * Gets the Expo Modules API version of each platform's native code. A platform uses the Module DSL
 * when the Expo Modules API 2.0 doesn't support one of the features on it yet. Warns about this for
 * the platforms whose code is generated.
 */
export function resolveModulesApiByPlatform(
  modulesApi: ModulesApi,
  features: readonly Feature[],
  generatedPlatforms: readonly Platform[]
): ModulesApiByPlatform {
  const resolve = (platform: NativePlatform): ModulesApi => {
    const unsupported =
      modulesApi === 'v2' ? getModulesApiV2UnsupportedFeatures(features, platform) : [];
    if (unsupported.length === 0) {
      return modulesApi;
    }
    if (generatedPlatforms.includes(platform)) {
      const platformName = NATIVE_PLATFORM_NAMES[platform];
      console.log(
        chalk.yellow(
          `⚠️  The native code for ${platformName} uses the Expo Modules API 1.0, because the Expo Modules API 2.0 doesn't support ${unsupported.join(', ')} on ${platformName} yet.`
        )
      );
    }
    return 'v1';
  };
  return { apple: resolve('apple'), android: resolve('android') };
}
