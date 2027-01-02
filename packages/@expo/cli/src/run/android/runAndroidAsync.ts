import chalk from 'chalk';
import fs from 'fs';
import path from 'path';

import { exportEagerAsync } from '../../export/embed/exportEager';
import { Log } from '../../log';
import { getDevicesAsync } from '../../start/platforms/android/getDevices';
import { assembleAsync, installAsync } from '../../start/platforms/android/gradle';
import { formatDeviceChoice } from '../../start/platforms/android/promptAndroidDevice';
import { resolveBuildCache, uploadBuildCache } from '../../utils/build-cache-providers';
import { CommandError } from '../../utils/errors';
import { loadEnvFiles } from '../../utils/nodeEnv';
import { ensurePortAvailabilityAsync } from '../../utils/port';
import { reportProgramResult, withProgramStatus } from '../../utils/programStatus';
import { getSchemesForAndroidAsync } from '../../utils/scheme';
import { ensureNativeProjectAsync } from '../ensureNativeProject';
import { event, debugEvent } from '../events';
import { logProjectLogsLocation } from '../hints';
import { promptDevicesAsync } from '../promptDevices';
import { startBundlerAsync } from '../startBundler';
import { waitForReusedDevServerAsync } from '../waitForReusedDevServer';
import { resolveDeviceAsync } from './resolveDevice';
import { resolveInstallApkNameAsync } from './resolveInstallApkName';
import type { Options, ResolvedOptions } from './resolveOptions';
import { resolveOptionsAsync } from './resolveOptions';

export async function runAndroidAsync(
  projectRoot: string,
  { install, ...options }: Options
): Promise<void> {
  // Guess the mode from the selected native build variant.
  const isProduction = !['debug', 'debugoptimized'].includes(
    (options.variant ?? 'debug').toLowerCase()
  );
  const mode = isProduction ? 'production' : 'development';
  loadEnvFiles(projectRoot, {
    mode,
  });

  let selected: string[] | undefined;
  if (options.device === true) {
    const devices = await getDevicesAsync();
    selected = await promptDevicesAsync(
      devices.map((device) => ({
        ...formatDeviceChoice(device),
        value: device.pid ?? device.name,
        disabled: !device.isAuthorized,
      })),
      '--device: provide a device name or serial in non-interactive mode.'
    );
  }

  await ensureNativeProjectAsync(projectRoot, { platform: 'android', install });

  const devices = selected
    ? await Promise.all(selected.map((id) => resolveDeviceAsync(id)))
    : undefined;
  const props = await resolveOptionsAsync(projectRoot, options, devices);
  const targets = devices ?? [props.device];

  for (const target of targets) {
    event('device:selected', {
      platform: 'android',
      name: target.device.name,
      id: target.device.pid ?? target.device.name,
      os: null,
      type: target.device.type,
    });
  }

  // A build cache entry contains one binary, which may not cover different device ABI splits.
  if (targets.length === 1 && !options.binary && props.buildCacheProvider) {
    const localPath = await resolveBuildCache({
      projectRoot,
      platform: 'android',
      provider: props.buildCacheProvider,
      runOptions: options,
    });
    if (localPath) {
      options.binary = localPath;
    }
  }

  debugEvent('android:package_name', { name: props.packageName });
  Log.log('› Building app...');

  const androidProjectRoot = path.join(projectRoot, 'android');

  let shouldUpdateBuildCache = false;
  if (!options.binary) {
    let eagerBundleOptions: string | undefined;

    if (isProduction) {
      eagerBundleOptions = JSON.stringify(
        await withProgramStatus({ state: 'working', msg: 'Bundling JavaScript' }, () =>
          exportEagerAsync(projectRoot, {
            dev: false,
            platform: 'android',
          })
        )
      );
    }

    const done = event.span();
    try {
      await withProgramStatus({ state: 'working', msg: 'Building Android app' }, () =>
        assembleAsync(androidProjectRoot, {
          variant: props.variant,
          port: props.port,
          appName: props.appName,
          buildCache: props.buildCache,
          architectures: props.architectures,
          eagerBundleOptions,
        })
      );
    } catch (error) {
      event('build:failed', {
        platform: 'android',
        error: event.error(error as Error),
      });
      throw error;
    }
    done('build:done', {
      platform: 'android',
      scheme: props.variant,
      configuration: props.variant,
      deviceId: props.device.device.pid ?? null,
    });
    shouldUpdateBuildCache = true;

    // Ensure the port hasn't become busy during the build.
    if (props.shouldStartBundler && !(await ensurePortAvailabilityAsync(projectRoot, props))) {
      props.shouldStartBundler = false;
      props.shouldReuseDevServer = true;
    }
  }

  const binaries = await Promise.all(
    targets.map(async (target) => {
      if (options.binary) return options.binary;
      const apkFile = await resolveInstallApkNameAsync(target.device, props);
      if (apkFile) return path.join(props.apkVariantDirectory, apkFile);
      if (selected) {
        throw new CommandError(
          'ANDROID_APK_NOT_FOUND',
          `Could not locate an APK for ${target.device.name}. Check the variant build outputs or provide --binary with a compatible APK.`
        );
      }
      return undefined;
    })
  );

  const manager = await startBundlerAsync(projectRoot, {
    port: props.port,
    mode,
    // If a scheme is specified then use that instead of the package name.
    scheme: (await getSchemesForAndroidAsync(projectRoot))?.[0],
    headless: !props.shouldStartBundler,
  });

  let reusedServerReady: Promise<void> | undefined;
  const launches = await Promise.allSettled(
    targets.map(async (target, index) => {
      await withProgramStatus(
        { state: 'working', msg: `Installing on ${target.device.name}` },
        async () => {
          const doneInstall = event.span();
          const binaryPath = binaries[index];
          if (binaryPath) {
            if (!fs.existsSync(binaryPath)) {
              throw new CommandError(
                `The path to the custom Android binary does not exist: ${binaryPath}`
              );
            }
            Log.log(chalk.gray`\u203A Installing ${binaryPath}`);
            await target.installAppAsync(binaryPath);
          } else {
            await installAppAsync(androidProjectRoot, { ...props, device: target });
          }
          doneInstall('install', { platform: 'android', appId: props.packageName });
          if (props.shouldReuseDevServer && mode === 'development') {
            await (reusedServerReady ??= waitForReusedDevServerAsync(props.port));
          }
          await manager.getDefaultDevServer().openCustomRuntimeAsync(
            'emulator',
            {
              applicationId: props.packageName,
              customAppId: props.customAppId,
              launchActivity: props.launchActivity,
            },
            { device: target.device }
          );
          event('launch', { platform: 'android', appId: props.packageName });
        }
      );
    })
  );

  const failure = launches.find((result) => result.status === 'rejected');
  if (failure?.status === 'rejected') {
    if (!props.shouldStartBundler) await manager.stopAsync();
    throw failure.reason;
  }

  if (props.shouldStartBundler) {
    logProjectLogsLocation();
  } else {
    reportProgramResult({
      state: 'done',
      msg: `Opened on ${targets.map((target) => target.device.name).join(', ')}`,
    });
    await manager.stopAsync();
  }

  if (targets.length === 1 && binaries[0] && shouldUpdateBuildCache && props.buildCacheProvider) {
    await uploadBuildCache({
      projectRoot,
      platform: 'android',
      provider: props.buildCacheProvider,
      buildPath: binaries[0],
      runOptions: options,
    });
  }
}

async function installAppAsync(androidProjectRoot: string, props: ResolvedOptions) {
  // If we cannot resolve the APK file path then we can attempt to install using Gradle.
  // This offers more advanced resolution that we may not have first class support for.
  Log.log('› Failed to locate binary file, installing with Gradle...');
  await installAsync(androidProjectRoot, {
    variant: props.variant ?? 'debug',
    appName: props.appName ?? 'app',
    port: props.port,
  });
}
