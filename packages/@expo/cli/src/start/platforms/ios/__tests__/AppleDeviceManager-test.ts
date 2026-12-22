import spawnAsync from '@expo/spawn-async';

import * as Log from '../../../../log';
import { CommandError } from '../../../../utils/errors';
import { isInteractive } from '../../../../utils/interactive';
import { AppleDeviceManager } from '../AppleDeviceManager';
import type { Device } from '../simctl';
import { getInfoPlistValueAsync, openAppIdAsync, openUrlAsync } from '../simctl';

jest.mock('../../../../log');
jest.mock('../../../../utils/interactive', () => ({
  isInteractive: jest.fn(() => false),
}));
jest.mock('../simctl', () => ({
  openAppIdAsync: jest.fn(),
  openUrlAsync: jest.fn(),
  getInfoPlistValueAsync: jest.fn(),
}));

const asDevice = (device: Partial<Device>): Device => device as Device;

function createDevice() {
  return new AppleDeviceManager(asDevice({ name: 'iPhone 13', udid: '123' }));
}

describe('getAppVersionAsync', () => {
  it(`gets the version from an installed app`, async () => {
    const device = createDevice();
    jest.mocked(getInfoPlistValueAsync).mockResolvedValueOnce('2.23.2');
    await expect(device.getAppVersionAsync('host.exp.Exponent')).resolves.toBe('2.23.2');
    expect(getInfoPlistValueAsync).toHaveBeenCalledWith(expect.anything(), {
      appId: 'host.exp.Exponent',
      key: 'CFBundleShortVersionString',
    });
  });
  it(`returns null when the app is not installed`, async () => {
    const device = createDevice();
    jest.mocked(getInfoPlistValueAsync).mockResolvedValueOnce(null);
    await expect(device.getAppVersionAsync('host.exp.Exponent')).resolves.toBe(null);
  });
});

describe('launchApplicationIdAsync', () => {
  it(`asserts that the app is not installed`, async () => {
    const device = createDevice();
    jest.mocked(openAppIdAsync).mockImplementationOnce(() => {
      throw new CommandError('APP_NOT_INSTALLED', '...');
    });
    await expect(device.launchApplicationIdAsync('host.exp.foobar')).rejects.toThrow(/run:ios/);
  });
  it(`asserts that the Expo Go app is not installed`, async () => {
    const device = createDevice();
    jest.mocked(openAppIdAsync).mockImplementationOnce(() => {
      throw new CommandError('APP_NOT_INSTALLED', '...');
    });
    await expect(device.launchApplicationIdAsync('host.exp.Exponent')).rejects.toThrow(
      /Couldn't open Expo Go app on device/
    );
  });
  it(`asserts unknown error`, async () => {
    const device = createDevice();
    jest.mocked(openAppIdAsync).mockResolvedValueOnce({ status: 1 } as any);
    await expect(device.launchApplicationIdAsync('host.exp.Exponent')).rejects.toThrow(
      /Couldn't open iOS app with ID/
    );
  });
  it(`opens the app by ID and activates the window.`, async () => {
    const device = createDevice();
    device.activateWindowAsync = jest.fn();
    jest.mocked(openAppIdAsync).mockResolvedValueOnce({ status: 0 } as any);
    await device.launchApplicationIdAsync('host.exp.Exponent');
    expect(device.activateWindowAsync).toHaveBeenCalled();
  });
  it(`asserts that an unexpected error occurred`, async () => {
    const device = createDevice();
    jest.mocked(openAppIdAsync).mockImplementationOnce(() => {
      throw new Error('...');
    });
    await expect(device.launchApplicationIdAsync('host.exp.Exponent')).rejects.toThrow(/\.\.\./);
  });
});

describe('ensureExpoGoAsync', () => {
  it(`throws when device is an Apple Watch`, async () => {
    const device = new AppleDeviceManager(
      asDevice({ name: 'Apple Watch Series 7 - 41mm', udid: '123', osType: 'watchOS' })
    );
    await expect(device.ensureExpoGoAsync('51.0.0')).rejects.toThrow(
      /Expo Go is not supported on Apple Watch/
    );
  });
});

describe('openUrlAsync', () => {
  it('launches into Expo Go', async () => {
    const device = createDevice();
    await device.openUrlAsync('exp://foobar');
    expect(openUrlAsync).toHaveBeenCalledWith(
      { name: 'iPhone 13', udid: '123' },
      { url: 'exp://foobar' }
    );
  });
  it('opens a URL on a device', async () => {
    const device = createDevice();
    await device.openUrlAsync('http://foobar');
    expect(openAppIdAsync).not.toHaveBeenCalled();
    expect(openUrlAsync).toHaveBeenCalledWith(
      { name: 'iPhone 13', udid: '123' },
      { url: 'http://foobar' }
    );
  });
  it('launches nonstandard URL', async () => {
    const device = createDevice();
    device.launchApplicationIdAsync = jest.fn(async () => {});
    await device.openUrlAsync('@foobar');
    expect(device.launchApplicationIdAsync).toHaveBeenCalledWith('@foobar');
  });
});

describe('activateWindowAsync', () => {
  beforeEach(() => {
    jest.mocked(spawnAsync).mockReset();
    jest.mocked(isInteractive).mockReturnValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('focuses an already running Simulator in interactive mode', async () => {
    const device = createDevice();
    jest
      .mocked(spawnAsync)
      .mockResolvedValueOnce({ stdout: 'ASN:0x0-0x1234-"Simulator":\n\n' } as any)
      .mockResolvedValueOnce({} as any);

    await device.activateWindowAsync();

    expect(spawnAsync).toHaveBeenNthCalledWith(2, 'open', [
      '-a',
      'Simulator',
      '--args',
      '-CurrentDeviceUDID',
      '123',
    ]);
  });

  it('does not focus an already running Simulator in non-interactive mode', async () => {
    jest.mocked(isInteractive).mockReturnValue(false);
    const device = createDevice();
    jest
      .mocked(spawnAsync)
      .mockResolvedValueOnce({ stdout: 'ASN:0x0-0x1234-"Simulator":\n\n' } as any);

    await device.activateWindowAsync();

    expect(spawnAsync).toHaveBeenCalledTimes(1);
  });

  it('warns without throwing on simulator open timeout only in interactive mode', async () => {
    jest.useFakeTimers();
    const device = createDevice();
    jest.mocked(spawnAsync).mockImplementation((async (cmd: string) => {
      return cmd === 'lsappinfo' ? { stdout: '\n\n' } : {};
    }) as any);

    const interactivePromise = device.activateWindowAsync();
    await jest.advanceTimersByTimeAsync(25000);
    await expect(interactivePromise).resolves.toBeUndefined();
    expect(Log.warn).toHaveBeenCalledTimes(1);

    jest.mocked(Log.warn).mockClear();
    jest.mocked(isInteractive).mockReturnValue(false);

    const nonInteractivePromise = device.activateWindowAsync();
    await jest.advanceTimersByTimeAsync(25000);
    await expect(nonInteractivePromise).resolves.toBeUndefined();
    expect(Log.warn).not.toHaveBeenCalled();
  });
});
