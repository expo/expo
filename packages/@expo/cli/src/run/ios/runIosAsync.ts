import spawnAsync from '@expo/spawn-async';
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';

import { exportEagerAsync } from '../../export/embed/exportEager';
import * as Log from '../../log';
import { AppleAppIdResolver } from '../../start/platforms/ios/AppleAppIdResolver';
import { getContainerPathAsync, simctlAsync } from '../../start/platforms/ios/simctl';
import { resolveBuildCache, uploadBuildCache } from '../../utils/build-cache-providers';
import { maybePromptToSyncPodsAsync } from '../../utils/cocoapods';
import { AbortCommandError, CommandError } from '../../utils/errors';
import { loadEnvFiles } from '../../utils/nodeEnv';
import { ensurePortAvailabilityAsync } from '../../utils/port';
import { profile } from '../../utils/profile';
import { reportProgramResult, withProgramStatus } from '../../utils/programStatus';
import { getSchemesForIosAsync } from '../../utils/scheme';
import { ensureNativeProjectAsync } from '../ensureNativeProject';
import { event, debugEvent } from '../events';
import { logProjectLogsLocation } from '../hints';
import { startBundlerAsync } from '../startBundler';
import * as XcodeBuild from './XcodeBuild';
import type { BuildProps, Options } from './XcodeBuild.types';
import { getLaunchInfoForBinaryAsync, launchAppAsync } from './launchApp';
import { resolveOptionsAsync } from './options/resolveOptions';
import { resolveXcodeProject } from './options/resolveXcodeProject';
import { getValidBinaryPathAsync } from './validateExternalBinary';

export async function runIosAsync(projectRoot: string, options: Options) {
  const mode = (options.configuration ?? 'Debug').includes('Debug') ? 'development' : 'production';
  loadEnvFiles(projectRoot, { mode });

  assertPlatform();

  const install = !!options.install;

  let props: BuildProps | undefined;
  const hasNativeProject = await ensureNativeProjectAsync(
    projectRoot,
    { platform: 'ios', install },
    async () => {
      props = await profile(resolveOptionsAsync)(projectRoot, options);
      if (props.device) {
        event('device:selected', {
          platform: 'ios',
          name: props.device.name,
          id: props.device.udid,
          os: props.device.osType ?? null,
          type: props.isSimulator ? 'simulator' : 'device',
        });
      }
      if (install) {
        debugEvent('ios:pods_sync', { status: 'started' });
      }
    }
  );

  if (!props) {
    throw new AbortCommandError();
  }
  if (hasNativeProject && install) {
    await maybePromptToSyncPodsAsync(projectRoot);
  }
  if (install) {
    debugEvent('ios:pods_sync', { status: 'finished' });
  }

  // NOTE(@kitten): Pod installation may have created a workspace after options were resolved.
  props.xcodeProject = await resolveXcodeProject(projectRoot);

  // We only support build cache for simulator builds for now.
  if (!options.binary && props.buildCacheProvider && props.isSimulator) {
    const localPath = await resolveBuildCache({
      projectRoot,
      platform: 'ios',
      runOptions: options,
      provider: props.buildCacheProvider,
    });
    if (localPath) {
      options.binary = localPath;
    }
  }

  if (options.rebundle) {
    Log.warn(`The --unstable-rebundle flag is experimental and may not work as expected.`);
    // Get the existing binary path to re-bundle the app.

    // Rebundling requires a specific device to get the container path from.
    if (!props.device) {
      throw new CommandError(
        'Re-bundling requires a specific device. Cannot use --device generic.'
      );
    }

    let binaryPath: string;
    if (!options.binary) {
      if (!props.isSimulator) {
        throw new Error('Re-bundling on physical devices requires the --binary flag.');
      }
      const appId = await new AppleAppIdResolver(projectRoot).getAppIdAsync();
      const possibleBinaryPath = await getContainerPathAsync(props.device, {
        appId,
      });
      if (!possibleBinaryPath) {
        throw new CommandError(
          `Cannot rebundle because no --binary was provided and no existing binary was found on the device for ID: ${appId}.`
        );
      }
      binaryPath = possibleBinaryPath;
      Log.log('Re-using existing binary path:', binaryPath);
      // Set the binary path to the existing binary path.
      options.binary = binaryPath;
    }

    Log.log('Rebundling the Expo config file');
    // Re-bundle the config file the same way the app was originally bundled.
    await spawnAsync('node', [
      // TODO(@kitten): This isn't correct. The template installs expo-constants, but expo also depends on it
      // This however means that the top-level module doesn't have to exist. With isolated dependencies this will then fail
      // But we can't resolve via `expo` because that then may do something differently than autolinking if the root has a different version
      path.join(require.resolve('expo-constants/package.json'), '../scripts/getAppConfig.js'),
      projectRoot,
      path.join(options.binary, 'EXConstants.bundle'),
    ]);
    // Re-bundle the app.

    const possibleBundleOutput = path.join(options.binary, 'main.jsbundle');

    if (fs.existsSync(possibleBundleOutput)) {
      Log.log('Rebundling the app...');
      await exportEagerAsync(projectRoot, {
        resetCache: false,
        dev: false,
        platform: 'ios',
        assetsDest: path.join(options.binary, 'assets'),
        bundleOutput: possibleBundleOutput,
      });
    } else {
      Log.warn('Bundle output not found at expected location:', possibleBundleOutput);
    }
  }

  let binaryPath: string;
  let shouldUpdateBuildCache = false;
  if (options.binary) {
    binaryPath = await getValidBinaryPathAsync(options.binary, props);
    Log.log('Using custom binary path:', binaryPath);
  } else {
    let eagerBundleOptions: string | undefined;

    if (mode === 'production') {
      eagerBundleOptions = JSON.stringify(
        await withProgramStatus({ state: 'working', msg: 'Bundling JavaScript' }, () =>
          exportEagerAsync(projectRoot, {
            dev: false,
            platform: 'ios',
          })
        )
      );
    }

    // Spawn the `xcodebuild` process to create the app binary.
    const done = event.span();
    let buildOutput: string;
    try {
      const buildProps = { ...props, eagerBundleOptions };
      buildOutput = await withProgramStatus({ state: 'working', msg: 'Building iOS app' }, () =>
        XcodeBuild.buildAsync(buildProps)
      );
    } catch (error) {
      event('build:failed', { platform: 'ios', error: event.error(error as Error) });
      throw error;
    }
    done('build:done', {
      platform: 'ios',
      scheme: props.scheme,
      configuration: props.configuration,
      deviceId: props.device?.udid ?? null,
    });

    // Find the path to the built app binary, this will be used to install the binary
    // on a device.
    binaryPath = await profile(XcodeBuild.getAppBinaryPath)(buildOutput);
    // We only support build cache for simulator builds for now.
    shouldUpdateBuildCache = props.isSimulator;
  }

  // Copy the binary to the output directory if specified.
  if (options.output) {
    binaryPath = await copyBinaryToOutputAsync(binaryPath, options.output);
  }

  debugEvent('ios:binary_path', { path: binaryPath });

  // Generic build (--device generic) - skip install/launch, just output the binary path.
  if (!props.device) {
    reportProgramResult({ state: 'done', msg: 'Build complete' });
    Log.log(chalk`\n{green ✓} Build complete`);
    Log.log(chalk`{bold Binary:} ${binaryPath}`);

    if (shouldUpdateBuildCache && props.buildCacheProvider) {
      await uploadBuildCache({
        projectRoot,
        platform: 'ios',
        provider: props.buildCacheProvider,
        buildPath: binaryPath,
        runOptions: options,
      });
    }
    return;
  }

  // Ensure the port hasn't become busy during the build.
  if (props.shouldStartBundler && !(await ensurePortAvailabilityAsync(projectRoot, props))) {
    props.shouldStartBundler = false;
    props.shouldReuseDevServer = true;
  }

  const launchInfo = await getLaunchInfoForBinaryAsync(binaryPath);
  const isCustomBinary = !!options.binary;

  // Always close the app before launching on a simulator. Otherwise certain cached resources like the splashscreen will not be available.
  if (props.isSimulator) {
    try {
      await simctlAsync(['terminate', props.device.udid, launchInfo.bundleId]);
    } catch (error) {
      // If we failed it's likely that the app was not running to begin with and we will get an `invalid device` error
      debugEvent('ios:terminate_failed', { error: debugEvent.error(error as Error) });
    }
  }

  // Start the dev server which creates all of the required info for
  // launching the app on a simulator.
  const manager = await startBundlerAsync(projectRoot, {
    port: props.port,
    mode,
    headless: !props.shouldStartBundler,
    // If a scheme is specified then use that instead of the package name.

    scheme: isCustomBinary
      ? // If launching a custom binary, use the schemes in the Info.plist.
        launchInfo.schemes[0]
      : // If a scheme is specified then use that instead of the package name.
        (await getSchemesForIosAsync(projectRoot))?.[0],
  });

  // Install and launch the app binary on a device.
  const launchProps = {
    isSimulator: props.isSimulator,
    device: props.device,
    shouldStartBundler: props.shouldStartBundler,
    reusedDevServerPort:
      props.shouldReuseDevServer && mode === 'development' ? props.port : undefined,
  };
  await withProgramStatus({ state: 'working', msg: `Installing on ${props.device.name}` }, () =>
    launchAppAsync(binaryPath, manager, launchProps, launchInfo.bundleId)
  );

  // Log the location of the JS logs for the device.
  if (props.shouldStartBundler) {
    logProjectLogsLocation();
  } else {
    reportProgramResult({ state: 'done', msg: `Opened on ${props.device.name}` });
    await manager.stopAsync();
  }

  if (shouldUpdateBuildCache && props.buildCacheProvider) {
    await uploadBuildCache({
      projectRoot,
      platform: 'ios',
      provider: props.buildCacheProvider,
      buildPath: binaryPath,
      runOptions: options,
    });
  }
}

function assertPlatform() {
  if (process.platform !== 'darwin') {
    Log.exit(
      chalk`iOS apps can only be built on macOS devices. Use {cyan eas build -p ios} to build in the cloud.`
    );
  }
}

/** Copy the built binary to the specified output directory. */
async function copyBinaryToOutputAsync(binaryPath: string, outputDir: string): Promise<string> {
  const absoluteOutputDir = path.resolve(outputDir);
  const appName = path.basename(binaryPath);
  const outputPath = path.join(absoluteOutputDir, appName);

  debugEvent('ios:binary_copy', { path: outputPath });

  // Create the output directory if it doesn't exist.
  await fs.promises.mkdir(absoluteOutputDir, { recursive: true });

  // Copy the .app bundle to the output directory.
  await fs.promises.cp(binaryPath, outputPath, { recursive: true });

  Log.log(chalk`{dim Copied to} ${outputPath}`);

  return outputPath;
}
