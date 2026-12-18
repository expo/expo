import type { Android, ExpoConfig, IOS } from '@expo/config-types';
import { resolveFrom } from '@expo/require-utils';
import { getRuntimeVersionForSDKVersion } from '@expo/sdk-runtime-versions';
import fs from 'fs';
import path from 'path';
import semver from 'semver';

import * as AndroidVersion from '../android/Version';
import * as IOSVersion from '../ios/Version';
import { env } from './env';

export type ExpoConfigUpdates = Pick<
  ExpoConfig,
  'sdkVersion' | 'runtimeVersion' | 'updates' | 'slug'
>;

export const FINGERPRINT_RUNTIME_VERSION_SENTINEL = 'file:fingerprint';

export function getExpoUpdatesPackageVersion(projectRoot: string): string | null {
  const expoUpdatesPackageJsonPath = resolveFrom(projectRoot, 'expo-updates/package.json');
  if (!expoUpdatesPackageJsonPath) {
    return null;
  }
  const packageJson = JSON.parse(fs.readFileSync(expoUpdatesPackageJsonPath, 'utf8'));
  return packageJson.version;
}

export function getUpdateUrl(config: Pick<ExpoConfigUpdates, 'updates'>): string | null {
  return config.updates?.url ?? null;
}

export function getAppVersion(
  config: Pick<ExpoConfig, 'version'> & {
    android?: Pick<Android, 'version'>;
    ios?: Pick<IOS, 'version'>;
  },
  platform?: 'android' | 'ios'
): string {
  if (platform === 'ios' && config.ios?.version) {
    return config.ios.version;
  }
  if (platform === 'android' && config.android?.version) {
    return config.android.version;
  }
  return config.version ?? '1.0.0';
}

export function getNativeVersion(
  config: Pick<ExpoConfig, 'version'> & {
    android?: Pick<Android, 'version' | 'versionCode'>;
    ios?: Pick<IOS, 'version' | 'buildNumber'>;
  },
  platform: 'android' | 'ios'
): string {
  switch (platform) {
    case 'ios': {
      const version = IOSVersion.getVersion(config);
      const buildNumber = IOSVersion.getBuildNumber(config);
      return `${version}(${buildNumber})`;
    }
    case 'android': {
      const version = AndroidVersion.getVersionName(config) ?? '1.0.0';
      const versionCode = AndroidVersion.getVersionCode(config);
      return `${version}(${versionCode})`;
    }
    default: {
      throw new Error(
        `"${platform}" is not a supported platform. Choose either "ios" or "android".`
      );
    }
  }
}

export async function getRuntimeVersionNullableAsync(
  ...[projectRoot, config, platform]: Parameters<typeof getRuntimeVersionAsync>
): Promise<string | null> {
  try {
    return await getRuntimeVersionAsync(projectRoot, config, platform);
  } catch (e) {
    if (env.EXPO_DEBUG) {
      console.log(e);
    }
    return null;
  }
}

export async function getRuntimeVersionAsync(
  projectRoot: string,
  config: Pick<ExpoConfig, 'version' | 'runtimeVersion' | 'sdkVersion'> & {
    android?: Pick<Android, 'version' | 'versionCode' | 'runtimeVersion'>;
    ios?: Pick<IOS, 'version' | 'buildNumber' | 'runtimeVersion'>;
  },
  platform: 'android' | 'ios'
): Promise<string | null> {
  const runtimeVersion = config[platform]?.runtimeVersion ?? config.runtimeVersion;
  if (!runtimeVersion) {
    return null;
  }

  if (typeof runtimeVersion === 'string') {
    if (runtimeVersion === FINGERPRINT_RUNTIME_VERSION_SENTINEL) {
      throw new Error(
        `${FINGERPRINT_RUNTIME_VERSION_SENTINEL} is a reserved value for runtime version. To use a fingerprint runtime version, use the "fingerprint" runtime version policy.`
      );
    }
    return runtimeVersion;
  } else if (!runtimeVersion.policy) {
    throw new Error(
      `"${runtimeVersion}" is not a valid runtime version. Only a string or a runtime version policy is supported.`
    );
  } else if (runtimeVersion.policy === 'fingerprint') {
    return FINGERPRINT_RUNTIME_VERSION_SENTINEL;
  } else {
    return await resolveRuntimeVersionPolicyAsync(runtimeVersion.policy, config, platform);
  }
}

export async function resolveRuntimeVersionPolicyAsync(
  policy: 'appVersion' | 'nativeVersion' | 'sdkVersion',
  config: Pick<ExpoConfig, 'version' | 'sdkVersion'> & {
    android?: Pick<Android, 'version' | 'versionCode'>;
    ios?: Pick<IOS, 'version' | 'buildNumber'>;
  },
  platform: 'android' | 'ios'
): Promise<string> {
  if (policy === 'appVersion') {
    return getAppVersion(config, platform);
  } else if (policy === 'nativeVersion') {
    return getNativeVersion(config, platform);
  } else if (policy === 'sdkVersion') {
    if (!config.sdkVersion) {
      throw new Error("An SDK version must be defined when using the 'sdkVersion' runtime policy.");
    }
    return getRuntimeVersionForSDKVersion(config.sdkVersion);
  } else {
    // fingerprint is resolvable only at build time (not in config plugin).
    throw new Error(`"${policy}" is not a valid runtime version policy type.`);
  }
}

export function getSDKVersion(config: Pick<ExpoConfigUpdates, 'sdkVersion'>): string | null {
  return typeof config.sdkVersion === 'string' ? config.sdkVersion : null;
}

export function getUpdatesEnabled(config: Pick<ExpoConfigUpdates, 'updates'>): boolean {
  // allow override of enabled property
  if (config.updates?.enabled !== undefined) {
    return config.updates.enabled;
  }

  return getUpdateUrl(config) !== null;
}

export function getUpdatesUseEmbeddedUpdate(config: Pick<ExpoConfigUpdates, 'updates'>): boolean {
  if (config.updates?.useEmbeddedUpdate !== undefined) {
    return config.updates.useEmbeddedUpdate;
  }

  return true;
}

export function getUpdatesBsdiffPatchSupportEnabled(
  config: Pick<ExpoConfigUpdates, 'updates'>
): boolean {
  if (config.updates?.enableBsdiffPatchSupport !== undefined) {
    return config.updates.enableBsdiffPatchSupport;
  }
  return true;
}

export function getUpdatesTimeout(config: Pick<ExpoConfigUpdates, 'updates'>): number {
  return config.updates?.fallbackToCacheTimeout ?? 0;
}

export function getUpdatesMaxUpdatesToKeep(
  config: Pick<ExpoConfigUpdates, 'updates'>
): number | undefined {
  const value = config.updates?.maxUpdatesToKeep;
  // Android manifest integer metadata is limited to signed 32-bit values.
  if (value !== undefined && (!Number.isInteger(value) || value < 2 || value > 2147483647)) {
    throw new Error('updates.maxUpdatesToKeep must be an integer between 2 and 2147483647.');
  }
  return value;
}

export function getUpdatesCheckOnLaunch(
  config: Pick<ExpoConfigUpdates, 'updates'>,
  expoUpdatesPackageVersion?: string | null
): 'NEVER' | 'ERROR_RECOVERY_ONLY' | 'ALWAYS' | 'WIFI_ONLY' {
  if (config.updates?.checkAutomatically === 'ON_ERROR_RECOVERY') {
    // native 'ERROR_RECOVERY_ONLY' option was only introduced in 0.11.x
    if (expoUpdatesPackageVersion && semver.gte(expoUpdatesPackageVersion, '0.11.0')) {
      return 'ERROR_RECOVERY_ONLY';
    }
    return 'NEVER';
  } else if (config.updates?.checkAutomatically === 'ON_LOAD') {
    return 'ALWAYS';
  } else if (config.updates?.checkAutomatically === 'WIFI_ONLY') {
    return 'WIFI_ONLY';
  } else if (config.updates?.checkAutomatically === 'NEVER') {
    return 'NEVER';
  }
  return 'ALWAYS';
}

export function getUpdatesCodeSigningCertificate(
  projectRoot: string,
  config: Pick<ExpoConfigUpdates, 'updates'>
): string | undefined {
  const codeSigningCertificatePath = config.updates?.codeSigningCertificate;
  if (!codeSigningCertificatePath) {
    // Without the certificate, the app does not verify updates and the metadata has no effect.
    // Building here would produce an app without code signing for a developer who believes that
    // it is on, for example when the path is only set in some environments.
    if (config.updates?.codeSigningMetadata) {
      throw new Error(
        '`updates.codeSigningMetadata` is set in the app config, but `updates.codeSigningCertificate` is not, so the app would be built without code signing and would run updates that are not signed. The certificate path was probably removed or is not set for this environment. To use code signing, set `updates.codeSigningCertificate` to the path of the certificate. To build without code signing, remove `updates.codeSigningMetadata`.'
      );
    }
    return undefined;
  }

  const finalPath = path.join(projectRoot, codeSigningCertificatePath);
  if (!fs.existsSync(finalPath)) {
    throw new Error(`File not found at \`updates.codeSigningCertificate\` path: ${finalPath}`);
  }

  const certificate = fs.readFileSync(finalPath, 'utf8');
  if (!certificate.trim()) {
    throw new Error(
      `The code signing certificate at ${finalPath} is empty. Supply a valid certificate before building the app.`
    );
  }

  const { alg, keyid } = config.updates?.codeSigningMetadata ?? {};
  if (alg !== 'rsa-v1_5-sha256' && alg !== 'ml-dsa-87') {
    throw new Error(
      'Set `updates.codeSigningMetadata.alg` to the algorithm of the certificate: rsa-v1_5-sha256 or ml-dsa-87.'
    );
  }
  if (
    typeof keyid !== 'string' ||
    !keyid.trim() ||
    /[^\x20-\x7E]/.test(keyid) ||
    keyid === 'expo-root' ||
    keyid === 'expo-go'
  ) {
    throw new Error(
      'Invalid updates.codeSigningMetadata.keyid. Use a nonblank printable ASCII string such as "main". The IDs "expo-root" and "expo-go" are reserved for Expo Go.'
    );
  }
  return certificate;
}

export function getUpdatesCodeSigningMetadata(
  config: Pick<ExpoConfigUpdates, 'updates'>
): NonNullable<ExpoConfigUpdates['updates']>['codeSigningMetadata'] {
  return config.updates?.codeSigningMetadata;
}

export function getUpdatesCodeSigningMetadataStringified(
  config: Pick<ExpoConfigUpdates, 'updates'>
): string | undefined {
  const metadata = getUpdatesCodeSigningMetadata(config);
  if (!metadata) {
    return undefined;
  }

  return JSON.stringify(metadata);
}

export function getUpdatesRequestHeaders(
  config: Pick<ExpoConfigUpdates, 'updates'>
): NonNullable<ExpoConfigUpdates['updates']>['requestHeaders'] {
  return config.updates?.requestHeaders;
}

export function getUpdatesRequestHeadersStringified(
  config: Pick<ExpoConfigUpdates, 'updates'>
): string | undefined {
  const metadata = getUpdatesRequestHeaders(config);
  if (!metadata) {
    return undefined;
  }

  return JSON.stringify(metadata);
}

export function getDisableAntiBrickingMeasures(
  config: Pick<ExpoConfigUpdates, 'updates'>
): boolean | undefined {
  return config.updates?.disableAntiBrickingMeasures;
}

export function getUpdatesExcludeFromBackup(config: Pick<ExpoConfigUpdates, 'updates'>): boolean {
  return config.updates?.excludeFromBackup ?? false;
}
