import spawnAsync from '@expo/spawn-async';

import * as Log from '../../../../log';
import { ensureSimulatorAppRunningAsync } from '../ensureSimulatorAppRunning';

jest.mock(`../../../../log`);

const LSAPPINFO_ARGS = [
  'find',
  'bundleid=com.apple.iphonesimulator',
  'find',
  'bundleid=com.apple.dt.Devices',
];

const SIMULATOR_RUNNING_OUTPUT = { stdout: 'ASN:0x0-0x1234-"Simulator":\n\n' } as any;
const DEVICE_HUB_RUNNING_OUTPUT = { stdout: '\nASN:0x0-0x5678-"DeviceHub":\n' } as any;
const NOT_RUNNING_OUTPUT = { stdout: '\n\n' } as any;

beforeEach(() => {
  jest.mocked(spawnAsync).mockReset();
});

it('should do nothing when Simulator.app is running', async () => {
  jest.mocked(spawnAsync).mockResolvedValueOnce(SIMULATOR_RUNNING_OUTPUT);

  await ensureSimulatorAppRunningAsync({ udid: '123' });

  expect(spawnAsync).toHaveBeenCalledTimes(1);
  expect(spawnAsync).toHaveBeenCalledWith('lsappinfo', LSAPPINFO_ARGS);
  expect(Log.log).not.toHaveBeenCalled();
});

it('should do nothing when DeviceHub.app is running', async () => {
  jest.mocked(spawnAsync).mockResolvedValueOnce(DEVICE_HUB_RUNNING_OUTPUT);

  await ensureSimulatorAppRunningAsync({ udid: '123' });

  expect(spawnAsync).toHaveBeenCalledTimes(1);
  expect(Log.log).not.toHaveBeenCalled();
});

it('should focus an already running DeviceHub directly via deep link when focus is true', async () => {
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce(DEVICE_HUB_RUNNING_OUTPUT)
    .mockResolvedValueOnce({} as any);

  await ensureSimulatorAppRunningAsync({ udid: '123' }, { focus: true });

  expect(spawnAsync).toHaveBeenCalledTimes(2);
  expect(spawnAsync).toHaveBeenNthCalledWith(2, 'open', ['devices://device/open?id=123']);
  expect(Log.warn).not.toHaveBeenCalled();
});

it('should warn without throwing when focusing an already running app fails', async () => {
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce(SIMULATOR_RUNNING_OUTPUT)
    .mockRejectedValue(new Error('LSOpenURLsWithRole() failed'));

  await ensureSimulatorAppRunningAsync({ udid: '123' }, { focus: true });

  expect(Log.warn).toHaveBeenCalledWith(expect.stringMatching(/Unable to focus/));
});

it('should open Simulator.app when neither app is running', async () => {
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce(NOT_RUNNING_OUTPUT)
    .mockResolvedValueOnce({} as any)
    .mockResolvedValueOnce(SIMULATOR_RUNNING_OUTPUT);

  await ensureSimulatorAppRunningAsync({ udid: '123' });

  expect(Log.log).toHaveBeenCalledWith(expect.stringMatching(/Opening the iOS simulator/));
  expect(spawnAsync).toHaveBeenNthCalledWith(1, 'lsappinfo', LSAPPINFO_ARGS);
  expect(spawnAsync).toHaveBeenNthCalledWith(2, 'open', [
    '-a',
    'Simulator',
    '--args',
    '-CurrentDeviceUDID',
    '123',
  ]);
  expect(spawnAsync).toHaveBeenNthCalledWith(3, 'lsappinfo', LSAPPINFO_ARGS);
});

it('should pass -g to open when focus is false', async () => {
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce(NOT_RUNNING_OUTPUT)
    .mockResolvedValueOnce({} as any)
    .mockResolvedValueOnce(SIMULATOR_RUNNING_OUTPUT);

  await ensureSimulatorAppRunningAsync({ udid: '123' }, { focus: false });

  expect(spawnAsync).toHaveBeenNthCalledWith(2, 'open', [
    '-g',
    '-a',
    'Simulator',
    '--args',
    '-CurrentDeviceUDID',
    '123',
  ]);
});

it('should open DeviceHub focused on the device via deep link when Simulator.app is unavailable', async () => {
  // Xcode 27+ ships DeviceHub instead of Simulator.app, so `open -a Simulator` fails.
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce(NOT_RUNNING_OUTPUT)
    .mockRejectedValueOnce(new Error("Unable to find application named 'Simulator'"))
    .mockResolvedValueOnce({} as any)
    .mockResolvedValueOnce(DEVICE_HUB_RUNNING_OUTPUT);

  await ensureSimulatorAppRunningAsync({ udid: '123' });

  expect(spawnAsync).toHaveBeenNthCalledWith(2, 'open', [
    '-a',
    'Simulator',
    '--args',
    '-CurrentDeviceUDID',
    '123',
  ]);
  expect(spawnAsync).toHaveBeenNthCalledWith(3, 'open', ['devices://device/open?id=123']);
});

it('should fall back to opening DeviceHub without a device when no udid is provided', async () => {
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce(NOT_RUNNING_OUTPUT)
    .mockRejectedValueOnce(new Error("Unable to find application named 'Simulator'"))
    .mockResolvedValueOnce({} as any)
    .mockResolvedValueOnce(DEVICE_HUB_RUNNING_OUTPUT);

  await ensureSimulatorAppRunningAsync({});

  expect(spawnAsync).toHaveBeenNthCalledWith(2, 'open', ['-a', 'Simulator']);
  expect(spawnAsync).toHaveBeenNthCalledWith(3, 'open', ['-a', 'DeviceHub']);
});

it('should throw a timeout warning when Simulator.app takes too long to start', async () => {
  jest.mocked(spawnAsync).mockImplementation((async (cmd: string) => {
    if (cmd === 'lsappinfo') {
      return NOT_RUNNING_OUTPUT;
    }
    return {};
  }) as any);

  await expect(
    ensureSimulatorAppRunningAsync({ udid: '123' }, { maxWaitTime: 100 })
  ).rejects.toThrow(/Simulator app did not open fast enough/);

  const lsappinfoCalls = jest.mocked(spawnAsync).mock.calls.filter(([cmd]) => cmd === 'lsappinfo');
  const openCalls = jest.mocked(spawnAsync).mock.calls.filter(([cmd]) => cmd === 'open');
  // initial call (1) + interval / timeout (>= 2)
  expect(lsappinfoCalls.length).toBeGreaterThanOrEqual(3);
  expect(openCalls).toHaveLength(1);
});

it('should open without polling when lsappinfo fails or prints unexpected output', async () => {
  jest
    .mocked(spawnAsync)
    .mockRejectedValueOnce(new Error('lsappinfo failed'))
    .mockResolvedValueOnce({} as any);

  await ensureSimulatorAppRunningAsync({ udid: '123' });

  expect(spawnAsync).toHaveBeenCalledTimes(2);
  expect(spawnAsync).toHaveBeenNthCalledWith(2, 'open', [
    '-a',
    'Simulator',
    '--args',
    '-CurrentDeviceUDID',
    '123',
  ]);

  jest.mocked(spawnAsync).mockReset();
  jest
    .mocked(spawnAsync)
    .mockResolvedValueOnce({ stdout: 'Unrecognized command\n', stderr: '' } as any)
    .mockResolvedValueOnce({} as any);

  await ensureSimulatorAppRunningAsync({ udid: '123' });

  expect(spawnAsync).toHaveBeenCalledTimes(2);
});

it('should warn and return without polling when all open attempts fail', async () => {
  jest.mocked(spawnAsync).mockImplementation((async (cmd: string) => {
    if (cmd === 'lsappinfo') {
      return NOT_RUNNING_OUTPUT;
    }
    throw new Error('LSOpenURLsWithRole() failed');
  }) as any);

  await ensureSimulatorAppRunningAsync({ udid: '123' }, { maxWaitTime: 100 });

  const lsappinfoCalls = jest.mocked(spawnAsync).mock.calls.filter(([cmd]) => cmd === 'lsappinfo');
  expect(lsappinfoCalls).toHaveLength(1);
  expect(Log.warn).toHaveBeenCalledWith(expect.stringMatching(/Unable to open/));
});
