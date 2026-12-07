import spawnAsync from '@expo/spawn-async';

import * as Log from '../../../log';
import { waitForActionAsync } from '../../../utils/delay';
import { CommandError } from '../../../utils/errors';
import { event } from '../events';
import type { Device } from './simctl';

const SIMULATOR_BUNDLE_ID = 'com.apple.iphonesimulator';
const DEVICE_HUB_BUNDLE_ID = 'com.apple.dt.Devices';

type SimulatorAppKind = 'Simulator' | 'DeviceHub';

/** Open Simulator.app or DeviceHub.app and wait for it to start when LaunchServices inspection is available. */
export async function ensureSimulatorAppRunningAsync(
  device: Partial<Pick<Device, 'udid'>>,
  {
    maxWaitTime,
    focus,
  }: {
    maxWaitTime?: number;
    focus?: boolean;
  } = {}
): Promise<void> {
  const runningApp = await getRunningSimulatorAppAsync();
  if (runningApp) {
    if (focus && !(await openSimulatorAppAsync(device, { preferredApp: runningApp }))) {
      Log.warn(
        `Unable to focus the iOS Simulator or DeviceHub window. Switch to Simulator or DeviceHub manually if needed.`
      );
    }
    return;
  }

  Log.log(`\u203A Opening the iOS simulator, this might take a moment.`);

  // In theory this would ensure the correct simulator is booted as well.
  // This isn't theory though, this is Xcode.
  if (!(await openSimulatorAppAsync(device, { background: focus === false }))) {
    Log.warn(
      `Unable to open the iOS Simulator or DeviceHub. Open Simulator or DeviceHub manually if needed.`
    );
    return;
  }

  if (runningApp === false) {
    const waitResult = await waitForSimulatorAppToStart({ maxWaitTime });
    if (waitResult === false) {
      throw new CommandError(
        'SIMULATOR_TIMEOUT',
        `Simulator app did not open fast enough. Try opening Simulator first, then running your app.`
      );
    }
  }
}

async function waitForSimulatorAppToStart({ maxWaitTime }: { maxWaitTime?: number } = {}): Promise<
  SimulatorAppKind | 'indeterminate' | false
> {
  return waitForActionAsync<SimulatorAppKind | 'indeterminate' | false>({
    interval: 50,
    maxWaitTime,
    action: async () => {
      const runningApp = await getRunningSimulatorAppAsync();
      return runningApp === null ? 'indeterminate' : runningApp;
    },
  });
}

// I think the app can be open while no simulators are booted.
async function getRunningSimulatorAppAsync(): Promise<SimulatorAppKind | false | null> {
  try {
    const result = await spawnAsync('lsappinfo', [
      'find',
      `bundleid=${SIMULATOR_BUNDLE_ID}`,
      'find',
      `bundleid=${DEVICE_HUB_BUNDLE_ID}`,
    ]);
    const [simulatorLine = '', deviceHubLine = ''] = (result.stdout ?? '').split('\n');
    if (simulatorLine.includes('ASN:')) {
      return 'Simulator';
    } else if (deviceHubLine.includes('ASN:')) {
      return 'DeviceHub';
    } else if (result.stderr?.trim() || (result.stdout ?? '').trim()) {
      event('simulator_running_check_error', {
        error: event.error(new Error(result.stderr?.trim() || result.stdout.trim())),
      });
      return null;
    } else {
      return false;
    }
  } catch (error) {
    event('simulator_running_check_error', {
      error: event.error(error as Error),
    });
    return null;
  }
}

async function openSimulatorAppAsync(
  device: { udid?: string },
  {
    background = false,
    preferredApp = 'Simulator',
  }: {
    background?: boolean;
    preferredApp?: SimulatorAppKind;
  } = {}
): Promise<boolean> {
  const baseArgs = background ? ['-g'] : [];

  if (preferredApp === 'DeviceHub') {
    return (
      (await openDeviceHubAsync(device, baseArgs)) ||
      (await openSimulatorBundleAsync(device, baseArgs))
    );
  }

  return (
    (await openSimulatorBundleAsync(device, baseArgs)) ||
    (await openDeviceHubAsync(device, baseArgs))
  );
}

async function openSimulatorBundleAsync(
  device: { udid?: string },
  baseArgs: string[]
): Promise<boolean> {
  try {
    const args = [...baseArgs, '-a', 'Simulator'];
    if (device.udid) {
      // This has no effect if the app is already running.
      args.push('--args', '-CurrentDeviceUDID', device.udid);
    }
    await spawnAsync('open', args);
    return true;
  } catch (error) {
    event('simulator_open_error', {
      target: 'Simulator',
      error: event.error(error as Error),
    });
    return false;
  }
}

async function openDeviceHubAsync(device: { udid?: string }, baseArgs: string[]): Promise<boolean> {
  // Xcode 27+ replaces Simulator.app with DeviceHub, so `open -a Simulator` fails.
  // DeviceHub registers the `devices://` URL scheme, which lets us focus the right
  // device by its UDID — `open -a DeviceHub` can only bring the app forward.
  const deviceHubArgs = device.udid
    ? [...baseArgs, `devices://device/open?id=${device.udid}`]
    : [...baseArgs, '-a', 'DeviceHub'];
  try {
    await spawnAsync('open', deviceHubArgs);
    return true;
  } catch (error) {
    event('simulator_open_error', {
      target: device.udid ? 'DeviceHub-deeplink' : 'DeviceHub',
      error: event.error(error as Error),
    });
    return false;
  }
}
