import type { BuildCacheProvider } from '@expo/config';
import { getConfig } from '@expo/config';

import type { AndroidDeviceManager } from '../../start/platforms/android/AndroidDeviceManager';
import { resolveBuildCacheProvider } from '../../utils/build-cache-providers';
import type { BundlerProps } from '../resolveBundlerProps';
import { resolveBundlerPropsAsync } from '../resolveBundlerProps';
import { resolveDeviceAsync } from './resolveDevice';
import type { GradleProps } from './resolveGradlePropsAsync';
import { resolveGradlePropsAsync } from './resolveGradlePropsAsync';
import type { LaunchProps } from './resolveLaunchProps';
import { resolveLaunchPropsAsync } from './resolveLaunchProps';

export type Options = {
  variant?: string;
  device?: boolean | string;
  port?: number;
  bundler?: boolean;
  install?: boolean;
  buildCache?: boolean;
  allArch?: boolean;
  binary?: string;
  appId?: string;
};

export type ResolvedOptions = GradleProps &
  BundlerProps &
  LaunchProps & {
    variant: string;
    buildCache: boolean;
    device: AndroidDeviceManager;
    install: boolean;
    architectures?: string;
    appId?: string;
    buildCacheProvider?: BuildCacheProvider;
  };

export async function resolveOptionsAsync(
  projectRoot: string,
  options: Options,
  devices?: AndroidDeviceManager[]
): Promise<ResolvedOptions> {
  // Resolve the device before the gradle props because we need the device to be running to get the ABI.
  const device = devices?.[0] ?? (await resolveDeviceAsync(options.device));
  const gradleProps = await Promise.all(
    (devices ?? [device]).map((target) =>
      resolveGradlePropsAsync(projectRoot, options, target.device)
    )
  );
  const architectures = gradleProps.some((props) => !props.architectures)
    ? ''
    : [...new Set(gradleProps.flatMap((props) => props.architectures!.split(',')))].join(',');

  const projectConfig = getConfig(projectRoot);
  const buildCacheProvider = await resolveBuildCacheProvider(
    projectConfig.exp?.buildCacheProvider ?? projectConfig.exp.experiments?.buildCacheProvider,
    projectRoot
  );

  return {
    ...(await resolveBundlerPropsAsync(projectRoot, options)),
    ...gradleProps[0]!,
    ...(devices && devices.length > 1 ? { architectures } : {}),
    ...(await resolveLaunchPropsAsync(projectRoot, options)),
    variant: options.variant ?? 'debug',
    // Resolve the device based on the provided device id or prompt
    // from a list of devices (connected or simulated) that are filtered by the scheme.
    device,
    buildCache: !!options.buildCache,
    install: !!options.install,
    buildCacheProvider,
  };
}
