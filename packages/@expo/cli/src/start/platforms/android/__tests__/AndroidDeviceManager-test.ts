import { spawnAsync as spawnAppleScriptAsync } from '@expo/osascript';
import spawnAsync from '@expo/spawn-async';

import { shellDumpsysPackage } from './fixtures/adb-output';
import { CommandError } from '../../../../utils/errors';
import { isInteractive } from '../../../../utils/interactive';
import { AndroidDeviceManager } from '../AndroidDeviceManager';
import type { Device } from '../adb';
import { getPackageInfoAsync, launchActivityAsync, openUrlAsync } from '../adb';

jest.mock('../../../../utils/interactive', () => ({
  isInteractive: jest.fn(() => false),
}));
jest.mock('../adbReverse', () => ({
  startAdbReverseAsync: jest.fn(),
}));
jest.mock('../adb', () => ({
  getPackageInfoAsync: jest.fn(),
  launchActivityAsync: jest.fn(),
  openAppIdAsync: jest.fn(),
  openUrlAsync: jest.fn(),
}));

const asDevice = (device: Partial<Device>): Device => device as Device;

function createDevice() {
  return new AndroidDeviceManager(asDevice({ name: 'Pixel 5', pid: '123' }));
}

describe('getAppVersionAsync', () => {
  it(`gets the version from an installed app`, async () => {
    const device = createDevice();
    jest.mocked(getPackageInfoAsync).mockResolvedValueOnce(shellDumpsysPackage);
    await expect(device.getAppVersionAsync('foobar')).resolves.toBe('2.23.2');
  });
  it(`returns null when the app is not installed`, async () => {
    const device = createDevice();
    jest.mocked(getPackageInfoAsync).mockResolvedValueOnce('');
    await expect(device.getAppVersionAsync('foobar')).resolves.toBe(null);
  });
});

describe('launchActivityAsync', () => {
  it(`asserts that the app is not installed`, async () => {
    const device = createDevice();
    jest.mocked(launchActivityAsync).mockImplementationOnce(() => {
      throw new CommandError('APP_NOT_INSTALLED', '...');
    });
    await expect(device.launchActivityAsync).rejects.toThrow(/run:android/);
  });
  it(`asserts that an unexpected error occurred`, async () => {
    const device = createDevice();
    jest.mocked(launchActivityAsync).mockImplementationOnce(() => {
      throw new Error('...');
    });
    await expect(device.launchActivityAsync).rejects.toThrow(/\.\.\./);
  });
  it(`launches activity with provided props`, async () => {
    const device = createDevice();
    await expect(
      device.launchActivityAsync(
        'dev.expo.test/.MainActivity',
        'exp+expo-test://expo-development-client/?url=http%3A%2F%2F192.168.86.186%3A8081'
      )
    ).resolves.toBeUndefined();
    expect(launchActivityAsync).toHaveBeenCalledWith(
      expect.anything(), // Device context
      expect.objectContaining({
        launchActivity: 'dev.expo.test/.MainActivity',
        url: 'exp+expo-test://expo-development-client/?url=http%3A%2F%2F192.168.86.186%3A8081',
      })
    );
  });
});

describe('openUrlAsync', () => {
  it('opens Expo Go before launching into Expo Go', async () => {
    const device = createDevice();
    await device.openUrlAsync('exp://foobar');
    expect(launchActivityAsync).toHaveBeenCalledWith(
      { pid: '123' },
      { launchActivity: 'host.exp.exponent/.experience.HomeActivity' }
    );
    expect(openUrlAsync).toHaveBeenCalledWith({ pid: '123' }, { url: 'exp://foobar' });
  });
  it('opens a URL on a device', async () => {
    const device = createDevice();
    await device.openUrlAsync('http://foobar');
    expect(launchActivityAsync).not.toHaveBeenCalled();
    expect(openUrlAsync).toHaveBeenCalledWith({ pid: '123' }, { url: 'http://foobar' });
  });
  it('launches nonstandard URL', async () => {
    const device = createDevice();
    // @ts-expect-error
    device.launchActivityAsync = jest.fn(async () => {});
    await device.openUrlAsync('@foobar');
    expect(device.launchActivityAsync).toHaveBeenCalledWith('@foobar');
  });
});

describe('activateWindowAsync', () => {
  const originalPlatform = process.platform;

  beforeEach(() => {
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    jest.mocked(spawnAsync).mockReset();
    jest.mocked(spawnAppleScriptAsync).mockReset();
    jest.mocked(isInteractive).mockReturnValue(true);
  });

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: originalPlatform });
  });

  it('focuses an emulator in interactive mode', async () => {
    const manager = new AndroidDeviceManager(
      asDevice({ name: 'Pixel_API_35', pid: 'emulator-5554', type: 'emulator' })
    );
    jest
      .mocked(spawnAsync)
      .mockResolvedValueOnce({ stdout: '36420\n', stderr: '' } as any)
      .mockResolvedValueOnce({
        stdout: 'ASN:0x0-0x1234-"qemu-system-aarch64":\n',
        stderr: '',
      } as any);
    jest.mocked(spawnAppleScriptAsync).mockResolvedValueOnce({} as any);

    await manager.activateWindowAsync();

    expect(spawnAsync).toHaveBeenCalledTimes(2);
    expect(spawnAppleScriptAsync).toHaveBeenCalledTimes(1);
  });

  it('does not query lsof or focus an emulator in non-interactive mode', async () => {
    jest.mocked(isInteractive).mockReturnValue(false);
    const manager = new AndroidDeviceManager(
      asDevice({ name: 'Pixel_API_35', pid: 'emulator-5554', type: 'emulator' })
    );

    await manager.activateWindowAsync();

    expect(spawnAsync).not.toHaveBeenCalled();
    expect(spawnAppleScriptAsync).not.toHaveBeenCalled();
  });
});
