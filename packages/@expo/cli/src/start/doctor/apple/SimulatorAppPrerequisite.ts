import { safeIdOfAppAsync } from '@expo/osascript';
import spawnAsync from '@expo/spawn-async';
import path from 'node:path';

import { Log } from '../../../log';
import { parsePlistAsync } from '../../../utils/plist';
import { Prerequisite, PrerequisiteCommandError } from '../Prerequisite';

const debug = require('debug')('expo:doctor:apple:simulatorApp') as typeof console.log;

// NOTE(cedric): Xcode 27 Beta moved the `<xcode>/Contents/Developer/Applications` to `<xcode>/Contents/Applications`
const XCODE_DEVICE_HUB_PATH = '../Applications/DeviceHub.app/Contents/Info.plist';
const XCODE_SIMULATOR_PATH = './Applications/Simulator.app/Contents/Info.plist';

export class SimulatorAppPrerequisite extends Prerequisite {
  static instance = new SimulatorAppPrerequisite();

  async assertImplementation(): Promise<void> {
    // Xcode 27 replaces Simulator with DeviceHub
    // See: https://developer.apple.com/documentation/xcode/device-hub
    // TODO(cedric): once Xcode 27 stable is released, resolve DeviceHub first
    let appId = await safeIdOfAppAsync('Simulator').then((appId) => {
      return appId || safeIdOfAppAsync('DeviceHub');
    });

    if (!appId) {
      const xcodePath = await getXcodeSelectPath();
      debug('Xcode select path: %s', xcodePath);
      if (xcodePath) {
        appId = await getXcodeInfoPlistBundleId(path.join(xcodePath, XCODE_SIMULATOR_PATH)).then(
          (appId) => {
            return appId || getXcodeInfoPlistBundleId(path.join(xcodePath, XCODE_DEVICE_HUB_PATH));
          }
        );
      }
    }

    if (!appId) {
      throw new PrerequisiteCommandError(
        'SIMULATOR_APP',
        "Can't determine id of Device Hub or Simulator app; the Device Hub or Simulator is most likely not installed on this machine. Run `sudo xcode-select -s /Applications/Xcode.app`"
      );
    }

    if (
      appId !== 'com.apple.dt.Devices' &&
      appId !== 'com.apple.iphonesimulator' &&
      appId !== 'com.apple.CoreSimulator.SimulatorTrampoline'
    ) {
      throw new PrerequisiteCommandError(
        'SIMULATOR_APP',
        `Device Hub or Simulator is installed but is identified as '${appId}'; don't know what that is.`
      );
    }

    debug('Xcode simulator app id: %s', appId);

    try {
      // make sure we can run simctl
      await spawnAsync('xcrun', ['simctl', 'help']);
    } catch (error: any) {
      Log.warn(`Unable to run simctl:\n${error.toString()}`);
      throw new PrerequisiteCommandError(
        'SIMCTL',
        'xcrun is not configured correctly. Ensure `sudo xcode-select --reset` works before running this command again.'
      );
    }
  }
}

async function getXcodeSelectPath() {
  try {
    const result = await spawnAsync('xcode-select', ['--print-path']);
    return result.stdout.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Read the Info.plist of an app within Xcode and return the bundle ID.
 */
async function getXcodeInfoPlistBundleId(infoPlistPath: string): Promise<string | null> {
  try {
    const plist = await parsePlistAsync(infoPlistPath);
    return typeof plist?.CFBundleIdentifier === 'string'
      ? plist.CFBundleIdentifier.trim() || null
      : null;
  } catch {
    return null;
  }
}
