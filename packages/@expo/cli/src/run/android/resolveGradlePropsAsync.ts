import path from 'path';

import type { Device } from '../../start/platforms/android/adb';
import { getDeviceABIsAsync } from '../../start/platforms/android/adb';
import { CommandError } from '../../utils/errors';

// Supported ABIs for Android. see https://developer.android.com/ndk/guides/abis
const VALID_ARCHITECTURES = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'];

export type GradleProps = {
  /** Directory for the APK based on the `variant`. */
  apkVariantDirectory: string;
  /** Name of the app, used in the `apkVariantDirectory`. */
  appName: string;
  /** Last section of the provided `variant`, indicates the starting directory of the file name for the output APK. E.g. "debug" or "release" */
  buildType: string;
  /** Used to assemble the APK, also included in the output APK filename. */
  flavors?: string[];
  /** Architectures to build for. */
  architectures?: string;
  /** Set to `false` when the requested `--arch` values can't run on the selected device. */
  isDeviceArchitectureSupported?: boolean;
};

function assertVariant(variant?: string) {
  if (variant && typeof variant !== 'string') {
    throw new CommandError('BAD_ARGS', '--variant must be a string');
  }
  return variant ?? 'debug';
}

function assertArchitectures(arch: unknown): string[] {
  if (typeof arch !== 'string') {
    throw new CommandError('BAD_ARGS', '--arch must be a string');
  }
  const architectures = [
    ...new Set(
      arch
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    ),
  ];
  const invalid = architectures.filter((value) => !VALID_ARCHITECTURES.includes(value));
  if (!architectures.length || invalid.length) {
    throw new CommandError(
      'BAD_ARGS',
      `--arch must be a comma-separated list of: ${VALID_ARCHITECTURES.join(', ')}` +
        (invalid.length ? `. Received unsupported value: ${invalid.join(', ')}` : '')
    );
  }
  return architectures;
}

export async function resolveGradlePropsAsync(
  projectRoot: string,
  options: { variant?: string; allArch?: boolean; arch?: string },
  device: Device
): Promise<GradleProps> {
  const variant = assertVariant(options.variant);
  if (options.arch != null && options.allArch) {
    throw new CommandError('BAD_ARGS', '--arch and --all-arch cannot be used together');
  }
  const requestedArchitectures =
    options.arch != null ? assertArchitectures(options.arch) : undefined;
  // NOTE(EvanBacon): Why would this be different? Can we get the different name?
  const appName = 'app';

  const apkDirectory = path.join(projectRoot, 'android', appName, 'build', 'outputs', 'apk');

  // buildDeveloperTrust -> buildtype: trust, flavors: buildDeveloper
  // developmentDebug -> buildType: debug, flavors: development
  // productionRelease -> buildType: release, flavors: production
  // previewDebugOptimized -> buildType: debugOptimized, flavors: preview
  const parts = variant.split(/(?=[A-Z])/);

  // Special case: merge 'Optimized' suffix with preceding part, e.g. into 'debugOptimized'
  let buildType = parts.pop() ?? 'debug';
  if (parts.length > 0 && buildType === 'Optimized') {
    buildType = parts.pop()!.toLowerCase() + buildType;
  } else {
    buildType = buildType.toLowerCase();
  }

  let apkVariantDirectory: string;
  if (parts.length > 0) {
    const flavorPath = parts[0]!.toLowerCase() + parts.slice(1).join('');
    apkVariantDirectory = path.join(apkDirectory, flavorPath, buildType);
  } else {
    apkVariantDirectory = path.join(apkDirectory, buildType);
  }

  const gradleProps = {
    appName,
    buildType,
    flavors: parts.map((v) => v.toLowerCase()),
    apkVariantDirectory,
  };

  if (requestedArchitectures) {
    const deviceAbis: string[] = await getDeviceABIsAsync(device);
    return {
      ...gradleProps,
      architectures: requestedArchitectures.join(','),
      isDeviceArchitectureSupported: requestedArchitectures.some((arch) =>
        deviceAbis.includes(arch)
      ),
    };
  }

  return {
    ...gradleProps,
    architectures: await getConnectedDeviceABI(buildType, device, options.allArch),
  };
}

async function getConnectedDeviceABI(
  buildType: string,
  device: Device,
  allArch?: boolean
): Promise<string> {
  // Follow the same behavior as iOS, only enable this for debug builds
  // Support both 'debug' and 'debugOptimized' build types
  const isDebugBuild = buildType === 'debug' || buildType === 'debugOptimized';
  if (allArch || !isDebugBuild) {
    return '';
  }

  const abis = await getDeviceABIsAsync(device);

  return abis.find((abi) => VALID_ARCHITECTURES.includes(abi)) ?? '';
}
