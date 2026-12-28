import { safeIdOfAppAsync } from '@expo/osascript';
import plist from '@expo/plist';
import spawnAsync from '@expo/spawn-async';
import bplistCreator from 'bplist-creator';
import { vol } from 'memfs';
import path from 'node:path';

import { SimulatorAppPrerequisite } from '../SimulatorAppPrerequisite';

jest.mock(`../../../../log`);
jest.mock('@expo/spawn-async');

const XCODE_DEV_PATH = '/Applications/Xcode.app/Contents/Developer';

beforeEach(() => {
  vol.reset();
  jest.mocked(safeIdOfAppAsync).mockReset();
  jest.mocked(spawnAsync).mockReset();
});

afterEach(() => {
  vol.reset();
});

it('detects DeviceHub.app from Apple scripts', async () => {
  jest
    .mocked(safeIdOfAppAsync)
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce('com.apple.dt.Devices');
  jest.mocked(spawnAsync).mockResolvedValue({} as any);

  await SimulatorAppPrerequisite.instance.assertImplementation();

  expect(safeIdOfAppAsync).toHaveBeenCalledWith('Simulator');
  expect(safeIdOfAppAsync).toHaveBeenCalledWith('DeviceHub');
  expect(spawnAsync).toHaveBeenCalledWith('xcrun', ['simctl', 'help']);
});

it('detects DeviceHub.app from Xcode Info.plist', async () => {
  const deviceHubPlistPath = path.join(
    XCODE_DEV_PATH,
    '../Applications/DeviceHub.app/Contents/Info.plist'
  );
  vol.fromJSON({
    [deviceHubPlistPath]: plist.build({ CFBundleIdentifier: 'com.apple.dt.Devices' }),
  });

  jest.mocked(safeIdOfAppAsync).mockResolvedValue(null);
  jest
    .mocked(spawnAsync)
    // xcode-select --print-path
    .mockResolvedValueOnce({ stdout: `${XCODE_DEV_PATH}\n` } as any)
    // xcrun simctl help
    .mockResolvedValueOnce({} as any);

  await SimulatorAppPrerequisite.instance.assertImplementation();

  expect(safeIdOfAppAsync).toHaveBeenCalledWith('Simulator');
  expect(safeIdOfAppAsync).toHaveBeenCalledWith('DeviceHub');
  expect(spawnAsync).toHaveBeenCalledWith('xcode-select', ['--print-path']);
  expect(spawnAsync).not.toHaveBeenCalledWith('defaults', expect.anything());
  expect(spawnAsync).toHaveBeenCalledWith('xcrun', ['simctl', 'help']);
});

it(`detects Simulator.app from Apple scripts`, async () => {
  jest
    .mocked(safeIdOfAppAsync)
    .mockResolvedValueOnce('com.apple.CoreSimulator.SimulatorTrampoline');
  jest.mocked(spawnAsync).mockResolvedValue({} as any);

  await SimulatorAppPrerequisite.instance.assertImplementation();

  expect(safeIdOfAppAsync).toHaveBeenCalledWith('Simulator');
  expect(spawnAsync).toHaveBeenCalledWith('xcrun', ['simctl', 'help']);
});

it(`detects Simulator.app from Xcode Info.plist`, async () => {
  // Simulate LaunchServices not having Simulator.app registered (e.g. Xcode on external volume).
  const simulatorPlistPath = path.join(
    XCODE_DEV_PATH,
    './Applications/Simulator.app/Contents/Info.plist'
  );
  vol.fromJSON({
    [simulatorPlistPath]: plist.build({ CFBundleIdentifier: 'com.apple.iphonesimulator' }),
  });

  jest.mocked(safeIdOfAppAsync).mockResolvedValue(null);
  jest
    .mocked(spawnAsync)
    // xcode-select --print-path
    .mockResolvedValueOnce({ stdout: `${XCODE_DEV_PATH}\n` } as any)
    // xcrun simctl help
    .mockResolvedValueOnce({} as any);

  await SimulatorAppPrerequisite.instance.assertImplementation();

  expect(safeIdOfAppAsync).toHaveBeenCalledWith('Simulator');
  expect(spawnAsync).toHaveBeenCalledWith('xcode-select', ['--print-path']);
  expect(spawnAsync).not.toHaveBeenCalledWith('defaults', expect.anything());
  expect(spawnAsync).toHaveBeenCalledWith('xcrun', ['simctl', 'help']);
});

it(`detects Simulator.app from binary Xcode Info.plist`, async () => {
  const simulatorPlistPath = path.join(
    XCODE_DEV_PATH,
    './Applications/Simulator.app/Contents/Info.plist'
  );
  vol.mkdirSync(path.dirname(simulatorPlistPath), { recursive: true });
  vol.writeFileSync(
    simulatorPlistPath,
    bplistCreator({ CFBundleIdentifier: 'com.apple.iphonesimulator' })
  );

  jest.mocked(safeIdOfAppAsync).mockResolvedValue(null);
  jest
    .mocked(spawnAsync)
    // xcode-select --print-path
    .mockResolvedValueOnce({ stdout: `${XCODE_DEV_PATH}\n` } as any)
    // xcrun simctl help
    .mockResolvedValueOnce({} as any);

  await SimulatorAppPrerequisite.instance.assertImplementation();

  expect(spawnAsync).not.toHaveBeenCalledWith('defaults', expect.anything());
  expect(spawnAsync).toHaveBeenCalledWith('xcrun', ['simctl', 'help']);
});

it(`throws when no simulator app identifier was found`, async () => {
  // Both lookups fail — Simulator really isn't available.
  jest.mocked(safeIdOfAppAsync).mockResolvedValue(null);
  jest.mocked(spawnAsync).mockRejectedValueOnce(new Error('xcode-select not found'));

  await expect(SimulatorAppPrerequisite.instance.assertImplementation()).rejects.toThrow(
    /Device Hub or Simulator is most likely not installed/
  );

  expect(spawnAsync).not.toHaveBeenCalledWith('xcrun', ['simctl', 'help']);
});

it(`asserts that simulator is installed with invalid bundle identifier`, async () => {
  // Mock Simulator.app installed with invalid binary
  jest.mocked(safeIdOfAppAsync).mockResolvedValueOnce(`com.apple.CoreSimulator.custom`);

  await expect(SimulatorAppPrerequisite.instance.assertImplementation()).rejects.toThrow(
    /\.CoreSimulator\.custom/
  );

  expect(spawnAsync).not.toHaveBeenCalledWith('xcrun', ['simctl', 'help']);
});

it(`asserts that simulator is installed but simctl doesn't work`, async () => {
  // Mock Simulator.app installed for CI
  jest
    .mocked(safeIdOfAppAsync)
    .mockResolvedValueOnce(`com.apple.CoreSimulator.SimulatorTrampoline`);
  jest.mocked(spawnAsync).mockImplementationOnce(() => {
    throw new Error('foobar');
  });

  await expect(SimulatorAppPrerequisite.instance.assertImplementation()).rejects.toThrow(
    /xcrun is not configured correctly/
  );

  expect(spawnAsync).toHaveBeenCalledWith('xcrun', ['simctl', 'help']);
});
