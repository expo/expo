import spawnAsync from '@expo/spawn-async';
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';

import { exportEagerAsync } from '../../export/embed/exportEager';
import * as Log from '../../log';
import { AppleAppIdResolver } from '../../start/platforms/ios/AppleAppIdResolver';
import { getContainerPathAsync, simctlAsync, isOSType } from '../../start/platforms/ios/simctl';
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
import { promptDevicesAsync } from '../promptDevices';
import { startBundlerAsync } from '../startBundler';
import * as XcodeBuild from './XcodeBuild';
import type { BuildProps, Options } from './XcodeBuild.types';
import { getLaunchInfoForBinaryAsync, launchAppAsync } from './launchApp';
import { formatDeviceChoice } from './options/promptDevice';
import { getDevicesAsync, resolveDeviceAsync, isSimulatorDevice } from './options/resolveDevice';
import { resolveNativeSchemePropsAsync } from './options/resolveNativeScheme';
import { resolveOptionsAsync } from './options/resolveOptions';
import { resolveXcodeProject } from './options/resolveXcodeProject';
import { getValidBinaryPathAsync } from './validateExternalBinary';

export async function runIosAsync(projectRoot: string, options: Options): Promise<void> {
  const mode = (options.configuration ?? 'Debug').includes('Debug') ? 'development' : 'production';
  loadEnvFiles(projectRoot, { mode });
  assertPlatform();
  const install = !!options.install;
  const bundlerDisabled = options.bundler === false;
  type ResolvedDevice = NonNullable<Awaited<ReturnType<typeof resolveDeviceAsync>>>;
  let selectedDevices: ResolvedDevice[] | undefined;
  let props: BuildProps | undefined;
  const hasNativeProject = await ensureNativeProjectAsync(
    projectRoot,
    { platform: 'ios', install },
    async () => {
      let resolvedOptions = options;
      if (options.device === true) {
        const xcodeProject = await resolveXcodeProject(projectRoot);
        const { name: scheme, osType } = await resolveNativeSchemePropsAsync(
          projectRoot,
          options,
          xcodeProject
        );
        const deviceOptions = {
          xcodeProject,
          scheme,
          osType: isOSType(osType) ? osType : ('iOS' as const),
          configuration: options.configuration ?? ('Debug' as const),
        };
        const devices = await getDevicesAsync(deviceOptions);
        const selected = await promptDevicesAsync(
          devices.map((device) => ({
            ...formatDeviceChoice(device),
            disabled: 'isAvailable' in device && !device.isAvailable,
          })),
          '--device: provide a device name or UDID in non-interactive mode.'
        );
        selectedDevices = await Promise.all(
          selected.map(async (id) => {
            const device = await resolveDeviceAsync(id, deviceOptions);
            if (!device)
              throw new CommandError(
                'BAD_ARGS',
                'Select a specific device to install and launch the app.'
              );
            return device;
          })
        );
        if (!selectedDevices.length)
          throw new CommandError(
            'BAD_ARGS',
            'No devices selected. Select at least one device and retry.'
          );
        resolvedOptions = { ...options, scheme };
      }
      props = await profile(resolveOptionsAsync)(
        projectRoot,
        resolvedOptions,
        selectedDevices?.[0]
      );
      for (const device of selectedDevices ?? (props.device ? [props.device] : [])) {
        event('device:selected', {
          platform: 'ios',
          name: device.name,
          id: device.udid,
          os: device.osType ?? null,
          type: (selectedDevices ? isSimulatorDevice(device as ResolvedDevice) : props.isSimulator)
            ? 'simulator'
            : 'device',
        });
      }
      if (install) debugEvent('ios:pods_sync', { status: 'started' });
    }
  );
  if (!props) throw new AbortCommandError();
  if (bundlerDisabled) {
    props.shouldStartBundler = false;
    props.shouldReuseDevServer = false;
  }
  if (hasNativeProject && install) await maybePromptToSyncPodsAsync(projectRoot);
  if (install) debugEvent('ios:pods_sync', { status: 'finished' });
  props.xcodeProject = await resolveXcodeProject(projectRoot);

  const groups = new Map<
    string,
    { props: BuildProps; devices: NonNullable<BuildProps['device']>[] }
  >();
  if (selectedDevices) {
    for (const device of selectedDevices) {
      const isSimulator = isSimulatorDevice(device);
      const osType = device.osType ?? props.osType;
      const variant = osType === 'macOS' && 'deviceType' in device ? `-${device.deviceType}` : '';
      const key = `${osType}-${isSimulator ? 'simulator' : 'device'}${variant}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          props: {
            ...props,
            device,
            osType,
            isSimulator,
            shouldSkipInitialBundling: props.configuration === 'Debug' && !isSimulator,
          },
          devices: [],
        };
        groups.set(key, group);
      }
      group.devices.push(device);
    }
  } else {
    groups.set('single', { props, devices: props.device ? [props.device] : [] });
  }
  if (groups.size > 1 && (options.binary || options.rebundle)) {
    throw new CommandError(
      'BAD_ARGS',
      'A supplied or re-bundled iOS binary cannot cover different platforms. Select devices from one platform, or omit --binary and --unstable-rebundle to build each platform.'
    );
  }
  let eagerBundleOptions: string | undefined;
  const getEagerBundleOptions = async () => {
    if (!eagerBundleOptions) {
      eagerBundleOptions = JSON.stringify(
        await withProgramStatus({ state: 'working', msg: 'Bundling JavaScript' }, () =>
          exportEagerAsync(projectRoot, { dev: false, platform: 'ios' })
        )
      );
    }
    return eagerBundleOptions;
  };
  const builds: {
    props: BuildProps;
    devices: NonNullable<BuildProps['device']>[];
    binaryPath: string;
    shouldUpdateBuildCache: boolean;
    options: Options;
  }[] = [];
  // Xcode shares its build database between destinations. Build SDK groups sequentially.
  for (const [key, group] of groups) {
    const groupProps =
      group.devices.length > 1
        ? { ...group.props, destinations: group.devices }
        : { ...group.props };
    // All SDK groups share DerivedData; do not clean away products built by an earlier group.
    if (builds.length > 0 && groupProps.buildCache === false) groupProps.buildCache = true;
    const groupOptions = {
      ...options,
      output: groups.size > 1 && options.output ? path.join(options.output, key) : options.output,
    };
    const result = await buildForDestinationAsync(
      projectRoot,
      groupOptions,
      groupProps,
      mode,
      getEagerBundleOptions,
      (selectedDevices?.length ?? 1) === 1
    );
    builds.push({ ...group, props: groupProps, ...result, options: groupOptions });
  }
  const first = builds[0]!;
  if (!props.device) {
    reportProgramResult({ state: 'done', msg: 'Build complete' });
    Log.log(chalk`\n{green \u2713} Build complete`);
    Log.log(chalk`{bold Binary:} ${first.binaryPath}`);
  } else {
    if (props.shouldStartBundler && !(await ensurePortAvailabilityAsync(projectRoot, props))) {
      props.shouldStartBundler = false;
      props.shouldReuseDevServer = true;
    }
    const artifacts = await Promise.all(
      builds.map(async (build) => ({
        ...build,
        launchInfo: await getLaunchInfoForBinaryAsync(build.binaryPath),
      }))
    );
    const manager = await startBundlerAsync(projectRoot, {
      port: props.port,
      mode,
      headless: !props.shouldStartBundler,
      scheme: options.binary
        ? artifacts[0]!.launchInfo.schemes[0]
        : (await getSchemesForIosAsync(projectRoot))?.[0],
    });
    const launches = await Promise.allSettled(
      artifacts.flatMap((artifact) =>
        artifact.devices.map(async (device) => {
          if (artifact.props.isSimulator) {
            try {
              await simctlAsync(['terminate', device.udid, artifact.launchInfo.bundleId]);
            } catch (error) {
              debugEvent('ios:terminate_failed', { error: debugEvent.error(error as Error) });
            }
          }
          await withProgramStatus({ state: 'working', msg: `Installing on ${device.name}` }, () =>
            launchAppAsync(
              artifact.binaryPath,
              manager,
              {
                device,
                isSimulator: artifact.props.isSimulator,
                shouldStartBundler: props!.shouldStartBundler,
                reusedDevServerPort:
                  props!.shouldReuseDevServer && mode === 'development' ? props!.port : undefined,
              },
              artifact.launchInfo.bundleId
            )
          );
        })
      )
    );
    const failure = launches.find((result) => result.status === 'rejected');
    if (failure?.status === 'rejected') {
      if (!props.shouldStartBundler) await manager.stopAsync();
      throw failure.reason;
    }
    if (props.shouldStartBundler) logProjectLogsLocation();
    else {
      reportProgramResult({
        state: 'done',
        msg: `Opened on ${builds.flatMap((build) => build.devices.map((device) => device.name)).join(', ')}`,
      });
      await manager.stopAsync();
    }
  }
  for (const build of builds) {
    if (build.shouldUpdateBuildCache && build.props.buildCacheProvider) {
      await uploadBuildCache({
        projectRoot,
        platform: 'ios',
        provider: build.props.buildCacheProvider,
        buildPath: build.binaryPath,
        runOptions: build.options,
      });
    }
  }
}

async function buildForDestinationAsync(
  projectRoot: string,
  options: Options,
  props: BuildProps,
  mode: 'development' | 'production',
  getEagerBundleOptions: () => Promise<string>,
  allowBuildCache: boolean
) {
  // We only support build cache for simulator builds for now.
  if (allowBuildCache && !options.binary && props.buildCacheProvider && props.isSimulator) {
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
      eagerBundleOptions = await getEagerBundleOptions();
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
      event('build:failed', {
        platform: 'ios',
        error: event.error(error as Error),
      });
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
    shouldUpdateBuildCache = allowBuildCache && props.isSimulator;
  }

  // Copy the binary to the output directory if specified.
  if (options.output) {
    binaryPath = await copyBinaryToOutputAsync(binaryPath, options.output);
  }

  debugEvent('ios:binary_path', { path: binaryPath });

  return { binaryPath, shouldUpdateBuildCache };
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
