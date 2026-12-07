import * as osascript from '@expo/osascript';
import spawnAsync from '@expo/spawn-async';

import { event } from '../events';
import type { Device } from './adb';

const LSOF_TIMEOUT_MS = 1000;
const LSAPPINFO_TIMEOUT_MS = 1000;

async function getUnixPIDAsync(port: number | string): Promise<string | undefined> {
  // Runs like `lsof -n -i:5554 -P -t -sTCP:LISTEN`
  const args = ['-n', `-i:${port}`, '-P', '-t', '-sTCP:LISTEN'];
  event('activate_window_lsof', { args: 'lsof ' + args.join(' ') });
  try {
    const { stdout } = await spawnAsync('lsof', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: LSOF_TIMEOUT_MS,
    });
    const pid = (stdout ?? '').split(/\r?\n/)[0]?.trim();
    return pid && /^\d+$/.test(pid) ? pid : undefined;
  } catch (error) {
    event('activate_window_lsof_error', { error: event.error(error as Error) });
    return undefined;
  }
}

async function hasLaunchServicesAppAsync(pid: string): Promise<boolean | null> {
  try {
    const { stdout, stderr } = await spawnAsync('lsappinfo', ['find', `pid=${pid}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: LSAPPINFO_TIMEOUT_MS,
    });
    if ((stdout ?? '').includes('ASN:')) {
      return true;
    }
    if (stderr?.trim() || (stdout ?? '').trim()) {
      event('activate_window_lsappinfo_error', {
        error: event.error(new Error(stderr?.trim() || stdout.trim())),
      });
      return null;
    }
    return false;
  } catch (error) {
    event('activate_window_lsappinfo_error', { error: event.error(error as Error) });
    return null;
  }
}

/** Activate the Emulator window on macOS. */
export async function activateWindowAsync(
  device: Pick<Device, 'type' | 'pid'>,
  { focus = true }: { focus?: boolean } = {}
): Promise<boolean> {
  if (
    !focus ||
    // only mac is supported for now.
    process.platform !== 'darwin' ||
    // can only focus emulators
    device.type !== 'emulator'
  ) {
    return false;
  }

  // Google Emulator ID: `emulator-5554` -> `5554`
  const androidPid = device.pid?.match(/-(\d+)/)?.[1];
  if (!androidPid) {
    return false;
  }

  // Unix PID
  const pid = await getUnixPIDAsync(androidPid);
  if (!pid) {
    return false;
  }

  // Skip AppleScript when LaunchServices confirms the listener is not a GUI app
  // (e.g. an SSH tunnel or headless emulator), avoiding unnecessary System Events prompts.
  if ((await hasLaunchServicesAppAsync(pid)) === false) {
    return false;
  }

  event('activate_window_pid', { pid });
  try {
    await osascript.spawnAsync(
      `tell application "System Events" to set frontmost of the first process whose unix id is ${pid} to true`,
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );
    return true;
  } catch (error) {
    event('activate_window_error', { error: event.error(error as Error) });
    return false;
  }
}
