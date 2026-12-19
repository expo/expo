import chalk from 'chalk';
import fs from 'fs';
import path from 'path';

import { exportEagerAsync } from '../../export/embed/exportEager';
import { Log } from '../../log';
import { assembleAsync, installAsync } from '../../start/platforms/android/gradle';
import { resolveBuildCache, uploadBuildCache } from '../../utils/build-cache-providers';
import { CommandError } from '../../utils/errors';
import { loadEnvFiles } from '../../utils/nodeEnv';
import { ensurePortAvailabilityAsync } from '../../utils/port';
import { reportProgramResult, withProgramStatus } from '../../utils/programStatus';
import { getSchemesForAndroidAsync } from '../../utils/scheme';
import { ensureNativeProjectAsync } from '../ensureNativeProject';
import { event, debugEvent } from '../events';
import { logProjectLogsLocation } from '../hints';
import { startBundlerAsync } from '../startBundler';
import { waitForReusedDevServerAsync } from '../waitForReusedDevServer';
import { resolveInstallApkNameAsync } from './resolveInstallApkName';
import type { Options, ResolvedOptions } from './resolveOptions';
import { resolveOptionsAsync } from './resolveOptions';

export async function runAndroidAsync(projectRoot: string, { install, ...options }: Options) {
  // Guess the mode from the build type of the selected native build variant.
  // A flavored variant is `<flavor><BuildType>`, such as `freeDebug` or `freeDebugOptimized`.
  const variant = options.variant ?? 'debug';
  const isProduction = !(
    ['debug', 'debugoptimized'].includes(variant.toLowerCase()) ||
    /Debug(Optimized)?$/.test(variant)
  );
  const mode = isProduction ? 'production' : 'development';
  loadEnvFiles(projectRoot, {
    mode,
  });

  await ensureNativeProjectAsync(projectRoot, { platform: 'android', install });

  const props = await resolveOptionsAsync(projectRoot, options);

  event('device:selected', {
    platform: 'android',
    name: props.device.device.name,
    id: props.device.device.pid ?? props.device.device.name,
    os: null,
    type: props.device.device.type,
  });

  if (!options.binary && props.buildCacheProvider) {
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
      event('build:failed', { platform: 'android', error: event.error(error as Error) });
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

  const manager = await startBundlerAsync(projectRoot, {
    port: props.port,
    mode,
    // If a scheme is specified then use that instead of the package name.
    scheme: (await getSchemesForAndroidAsync(projectRoot))?.[0],
    headless: !props.shouldStartBundler,
  });

  if (!options.binary) {
    // Find the APK file path
    const apkFile = await resolveInstallApkNameAsync(props.device.device, props);
    if (apkFile) {
      // Attempt to install the APK from the file path
      options.binary = path.join(props.apkVariantDirectory, apkFile);
    }
  }

  await withProgramStatus(
    { state: 'working', msg: `Installing on ${props.device.device.name}` },
    async () => {
      const doneInstall = event.span();
      if (options.binary) {
        // Attempt to install the APK from the file path
        const binaryPath = path.join(options.binary);

        if (!fs.existsSync(binaryPath)) {
          throw new CommandError(
            `The path to the custom Android binary does not exist: ${binaryPath}`
          );
        }
        Log.log(chalk.gray`\u203A Installing ${binaryPath}`);
        await props.device.installAppAsync(binaryPath);
      } else {
        await installAppAsync(androidProjectRoot, props);
      }
      doneInstall('install', { platform: 'android', appId: props.packageName });

      if (props.shouldReuseDevServer && mode === 'development') {
        await waitForReusedDevServerAsync(props.port);
      }

      await manager.getDefaultDevServer().openCustomRuntimeAsync(
        'emulator',
        {
          applicationId: props.packageName,
          customAppId: props.customAppId,
          launchActivity: props.launchActivity,
        },
        { device: props.device.device }
      );
    }
  );

  event('launch', { platform: 'android', appId: props.packageName });

  if (props.shouldStartBundler) {
    logProjectLogsLocation();
  } else {
    reportProgramResult({ state: 'done', msg: `Opened on ${props.device.device.name}` });
    await manager.stopAsync();
  }

  if (options.binary && shouldUpdateBuildCache && props.buildCacheProvider) {
    await uploadBuildCache({
      projectRoot,
      platform: 'android',
      provider: props.buildCacheProvider,
      buildPath: options.binary,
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
