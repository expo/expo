import chalk from 'chalk';
import path from 'path';

import { Log } from '../../log';
import { AppleDeviceManager } from '../../start/platforms/ios/AppleDeviceManager';
import { launchBinaryOnMacAsync } from '../../start/platforms/ios/devicectl';
import { SimulatorLogStreamer } from '../../start/platforms/ios/simctlLogging';
import type { DevServerManager } from '../../start/server/DevServerManager';
import { parsePlistAsync } from '../../utils/plist';
import { profile } from '../../utils/profile';
import { event } from '../events';
import { waitForReusedDevServerAsync } from '../waitForReusedDevServer';
import * as XcodeBuild from './XcodeBuild';
import type { BuildProps } from './XcodeBuild.types';
import { getAppDeltaDirectory, installOnDeviceAsync } from './appleDevice/installOnDeviceAsync';

type BinaryLaunchInfo = {
  bundleId: string;
  schemes: string[];
};

/** Install and launch the app binary on a device. Requires a device to be specified. */
export async function launchAppAsync(
  binaryPath: string,
  manager: DevServerManager,
  props: {
    isSimulator: boolean;
    device: NonNullable<BuildProps['device']>;
    shouldStartBundler: boolean;
    reusedDevServerPort?: number;
  },
  appId?: string
) {
  appId ??= (await profile(getLaunchInfoForBinaryAsync)(binaryPath)).bundleId;

  Log.log(chalk.gray`\u203A Installing ${binaryPath}`);
  if (!props.isSimulator) {
    const done = event.span();
    if (props.device.osType === 'macOS') {
      await launchBinaryOnMacAsync(appId, binaryPath);
    } else {
      await profile(installOnDeviceAsync)({
        bundleIdentifier: appId,
        bundle: binaryPath,
        appDeltaDirectory: getAppDeltaDirectory(appId),
        udid: props.device.udid,
        deviceName: props.device.name,
      });
    }
    done('install', { platform: 'ios', appId });
    event('launch', { platform: 'ios', appId });

    return;
  }

  XcodeBuild.logPrettyItem(chalk`{bold Installing} on ${props.device.name}`);

  const device = await AppleDeviceManager.resolveAsync({ device: props.device });
  const doneInstall = event.span();
  await device.installAppAsync(binaryPath);
  doneInstall('install', { platform: 'ios', appId });

  XcodeBuild.logPrettyItem(chalk`{bold Opening} on ${device.name} {dim (${appId})}`);

  if (props.shouldStartBundler) {
    await SimulatorLogStreamer.getStreamer(device.device, {
      appId,
    }).attachAsync();
  }

  if (props.reusedDevServerPort != null) {
    await waitForReusedDevServerAsync(props.reusedDevServerPort);
  }

  await manager.getDefaultDevServer().openCustomRuntimeAsync(
    'simulator',
    {
      applicationId: appId,
    },
    { device: device.device }
  );

  event('launch', { platform: 'ios', appId });
}

export async function getLaunchInfoForBinaryAsync(binaryPath: string): Promise<BinaryLaunchInfo> {
  const builtInfoPlistPath = path.join(binaryPath, 'Info.plist');
  const { CFBundleIdentifier, CFBundleURLTypes } = await parsePlistAsync(builtInfoPlistPath);

  let schemes: string[] = [];

  if (Array.isArray(CFBundleURLTypes)) {
    schemes =
      CFBundleURLTypes.reduce<string[]>((acc, urlType: unknown) => {
        if (
          urlType &&
          typeof urlType === 'object' &&
          'CFBundleURLSchemes' in urlType &&
          Array.isArray(urlType.CFBundleURLSchemes)
        ) {
          return [...acc, ...urlType.CFBundleURLSchemes];
        }
        return acc;
      }, []) ?? [];
  }

  return { bundleId: CFBundleIdentifier, schemes };
}
