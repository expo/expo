import * as Log from '../../../log';
import type { DeviceManager } from '../DeviceManager';
import { PlatformManager } from '../PlatformManager';
import { withDeviceLoginParamsAsync } from '../deviceLogin';

// NOTE(Bacon): An extremely self contained system for testing the majority of the complex 'open in device' logic.
jest.mock(`../../../log`);
jest.mock('../ExpoGoInstaller');
jest.mock('../deviceLogin', () => ({ withDeviceLoginParamsAsync: jest.fn() }));
jest.mock('@expo/config', () => ({
  getConfig: jest.fn(() => ({
    pkg: {},
    exp: {
      sdkVersion: '45.0.0',
      name: 'my-app',
      slug: 'my-app',
    },
  })),
}));

const originalEnv = process.env;

afterAll(() => {
  process.env = originalEnv;
});

describe('openAsync', () => {
  // Mock haven
  function createManager({
    customUrl = 'custom://path',
    isAppInstalled = true,
    hasAppId = true,
  }: { customUrl?: string | null; isAppInstalled?: boolean; hasAppId?: boolean } = {}) {
    const getRedirectUrl = jest.fn((): null | string => null);
    const getExpoGoUrl = jest.fn(() => 'exp://localhost:8081/');
    const getDevServerUrl = jest.fn(() => 'http://localhost:8081/');
    const getCustomRuntimeUrl = jest.fn(() => customUrl);
    const device = {
      name: 'iPhone 13',
      logOpeningUrl: jest.fn(),
      ensureExpoGoAsync: jest.fn(),
      activateWindowAsync: jest.fn(),
      openUrlAsync: jest.fn(),
      getExpoGoAppId: jest.fn(() => 'host.exp.exponent'),
      isAppInstalledAndIfSoReturnContainerPathForIOSAsync: jest.fn(async () => isAppInstalled),
    } as unknown as DeviceManager<unknown>;
    const resolveDeviceAsync = jest.fn(async () => device);

    const manager = new PlatformManager('/', {
      platform: 'ios',
      resolveDeviceAsync,
      getCustomRuntimeUrl,
      getDevServerUrl,
      getExpoGoUrl,
      getRedirectUrl,
    });

    // @ts-expect-error
    manager._getAppIdResolver = jest.fn(() => ({
      getAppIdAsync: jest.fn(() => {
        if (!hasAppId) {
          throw new Error('No application ID');
        }
        return 'dev.bacon.app';
      }),
    }));
    return {
      manager,
      device,
      resolveDeviceAsync,
      getCustomRuntimeUrl,
      getDevServerUrl,
      getExpoGoUrl,
      getRedirectUrl,
    };
  }

  it(`asserts invalid runtime`, async () => {
    const { manager } = createManager();
    await expect(manager.openAsync({ runtime: 'invalid' } as any)).rejects.toThrow(
      /Invalid runtime/
    );
  });

  it(`opens a project in Expo Go`, async () => {
    const { manager, getExpoGoUrl, device, resolveDeviceAsync } = createManager();

    const url = 'exp://localhost:8081/';
    expect(await manager.openAsync({ runtime: 'expo' })).toStrictEqual({
      url,
    });

    expect(resolveDeviceAsync).toHaveBeenCalledTimes(1);
    expect(getExpoGoUrl).toHaveBeenCalledTimes(1);

    // Ensure we don't make the expensive call to check if the app is installed.
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenCalledTimes(0);

    expect(device.activateWindowAsync).toHaveBeenCalledTimes(1);
    expect(device.ensureExpoGoAsync).toHaveBeenCalledTimes(1);
    expect(device.ensureExpoGoAsync).toHaveBeenNthCalledWith(1, '45.0.0');
    expect(device.openUrlAsync).toHaveBeenNthCalledWith(1, url, { appId: 'host.exp.exponent' });

    // Logging
    expect(device.logOpeningUrl).toHaveBeenNthCalledWith(1, url);
    expect(Log.warn).toHaveBeenCalledTimes(0);
    expect(Log.error).toHaveBeenCalledTimes(0);
  });

  it(`opens a project using the redirect page`, async () => {
    const { manager, getRedirectUrl, getExpoGoUrl, device, resolveDeviceAsync } = createManager({
      isAppInstalled: true,
    });

    const url = 'http://localhost:8081/_expo/loading';
    getRedirectUrl.mockImplementationOnce(() => url);

    expect(await manager.openAsync({ runtime: 'expo' })).toStrictEqual({
      url,
    });

    expect(resolveDeviceAsync).toHaveBeenCalledTimes(1);
    expect(getExpoGoUrl).toHaveBeenCalledTimes(0);

    // Ensure we check if the app is installed (once!).
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenCalledTimes(1);
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenNthCalledWith(
      1,
      'dev.bacon.app'
    );

    expect(device.activateWindowAsync).toHaveBeenCalledTimes(1);
    expect(device.ensureExpoGoAsync).toHaveBeenCalledTimes(1);
    expect(device.ensureExpoGoAsync).toHaveBeenNthCalledWith(1, '45.0.0');
    expect(device.openUrlAsync).toHaveBeenNthCalledWith(1, url, { appId: 'host.exp.exponent' });

    // Logging
    expect(device.logOpeningUrl).toHaveBeenNthCalledWith(1, url);
    expect(Log.warn).toHaveBeenCalledTimes(0);
    expect(Log.error).toHaveBeenCalledTimes(0);
  });

  it(`opens a project using Expo Go because no dev client could handle the redirect page`, async () => {
    const { manager, getRedirectUrl, getExpoGoUrl, device, resolveDeviceAsync } = createManager({
      isAppInstalled: false,
    });

    const url = 'exp://localhost:8081/';
    getRedirectUrl.mockImplementationOnce(() => 'http://localhost:8081/_expo/loading');

    expect(await manager.openAsync({ runtime: 'expo' })).toStrictEqual({
      url,
    });

    expect(resolveDeviceAsync).toHaveBeenCalledTimes(1);
    expect(getRedirectUrl).toHaveBeenCalledTimes(1);
    expect(getExpoGoUrl).toHaveBeenCalledTimes(1);

    // Ensure we check if the app is installed (once!).
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenCalledTimes(1);
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenNthCalledWith(
      1,
      'dev.bacon.app'
    );

    expect(device.activateWindowAsync).toHaveBeenCalledTimes(1);
    expect(device.ensureExpoGoAsync).toHaveBeenCalledTimes(1);
    expect(device.ensureExpoGoAsync).toHaveBeenNthCalledWith(1, '45.0.0');
    expect(device.openUrlAsync).toHaveBeenNthCalledWith(1, url, { appId: 'host.exp.exponent' });

    // Logging
    expect(device.logOpeningUrl).toHaveBeenNthCalledWith(1, url);
    expect(Log.warn).toHaveBeenCalledTimes(1);
    expect(Log.warn).toHaveBeenNthCalledWith(1, expect.stringMatching(/iPhone 13/gm));
    expect(Log.error).toHaveBeenCalledTimes(0);
  });

  it(`opens a project using Expo Go because dev client application ID couldn't be resolved`, async () => {
    const { manager, getRedirectUrl, getExpoGoUrl, device, resolveDeviceAsync } = createManager({
      hasAppId: false,
    });

    const url = 'exp://localhost:8081/';
    getRedirectUrl.mockImplementationOnce(() => 'http://localhost:8081/_expo/loading');

    expect(await manager.openAsync({ runtime: 'expo' })).toStrictEqual({
      url,
    });

    expect(resolveDeviceAsync).toHaveBeenCalledTimes(1);
    expect(getRedirectUrl).toHaveBeenCalledTimes(1);
    expect(getExpoGoUrl).toHaveBeenCalledTimes(1);

    expect(device.activateWindowAsync).toHaveBeenCalledTimes(1);
    expect(device.ensureExpoGoAsync).toHaveBeenCalledTimes(1);
    expect(device.ensureExpoGoAsync).toHaveBeenNthCalledWith(1, '45.0.0');
    expect(device.openUrlAsync).toHaveBeenNthCalledWith(1, url, { appId: 'host.exp.exponent' });

    // Logging
    expect(device.logOpeningUrl).toHaveBeenNthCalledWith(1, url);
    expect(Log.warn).toHaveBeenCalledTimes(1);
    expect(Log.warn).toHaveBeenNthCalledWith(1, expect.stringMatching(/ios.bundleIdentifier/gm));
    expect(Log.error).toHaveBeenCalledTimes(0);
  });

  it(`opens a project in a web browser`, async () => {
    const { manager, getDevServerUrl, device, resolveDeviceAsync } = createManager();

    const url = 'http://localhost:8081/';
    expect(await manager.openAsync({ runtime: 'web' })).toStrictEqual({
      url,
    });

    expect(resolveDeviceAsync).toHaveBeenCalledTimes(1);
    expect(getDevServerUrl).toHaveBeenCalledTimes(1);

    // Expo Go is not checked
    expect(device.ensureExpoGoAsync).toHaveBeenCalledTimes(0);

    expect(device.activateWindowAsync).toHaveBeenCalledTimes(1);
    expect(device.openUrlAsync).toHaveBeenNthCalledWith(1, url);

    // Logging
    expect(device.logOpeningUrl).toHaveBeenNthCalledWith(1, url);
    expect(Log.warn).toHaveBeenCalledTimes(0);
    expect(Log.error).toHaveBeenCalledTimes(0);
  });

  it(`opens a project in a custom development client`, async () => {
    const url = 'custom://path';
    const { manager, getCustomRuntimeUrl, device, resolveDeviceAsync } = createManager({
      customUrl: url,
      isAppInstalled: true,
    });

    expect(await manager.openAsync({ runtime: 'custom' })).toStrictEqual({
      url,
    });

    expect(resolveDeviceAsync).toHaveBeenCalledTimes(1);
    expect(getCustomRuntimeUrl).toHaveBeenCalledTimes(1);

    // Expo Go is not checked
    expect(device.ensureExpoGoAsync).toHaveBeenCalledTimes(0);

    // But does check the custom dev client
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenCalledTimes(1);
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenNthCalledWith(
      1,
      'dev.bacon.app'
    );

    expect(device.activateWindowAsync).toHaveBeenCalledTimes(1);
    expect(device.openUrlAsync).toHaveBeenNthCalledWith(1, url, { appId: 'dev.bacon.app' });

    // Logging
    expect(device.logOpeningUrl).toHaveBeenNthCalledWith(1, url);
    expect(Log.warn).toHaveBeenCalledTimes(0);
    expect(Log.error).toHaveBeenCalledTimes(0);
  });

  it(`rejects when a required custom development client is not installed`, async () => {
    const url = 'custom://path';
    const { manager, getCustomRuntimeUrl, device, resolveDeviceAsync } = createManager({
      customUrl: url,
      isAppInstalled: false,
    });

    await expect(manager.openAsync({ runtime: 'custom' })).rejects.toThrow(
      /No development build \(dev\.bacon\.app\) for this project is installed/
    );

    expect(resolveDeviceAsync).toHaveBeenCalledTimes(1);
    expect(getCustomRuntimeUrl).toHaveBeenCalledTimes(1);

    // Expo Go is not checked
    expect(device.ensureExpoGoAsync).toHaveBeenCalledTimes(0);

    // But does check the custom dev client
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenCalledTimes(1);
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenNthCalledWith(
      1,
      'dev.bacon.app'
    );

    expect(device.activateWindowAsync).toHaveBeenCalledTimes(0);
    expect(device.openUrlAsync).toHaveBeenCalledTimes(0);

    // Logging
    expect(device.logOpeningUrl).toHaveBeenCalledTimes(0);
    expect(Log.warn).toHaveBeenCalledTimes(0);
    expect(Log.error).toHaveBeenCalledTimes(0);
  });

  it(`removes the device login params from the error of a failed launch`, async () => {
    const url = 'custom://path?__expo_url=http%3A%2F%2Flocalhost%3A8081';
    const { manager, device } = createManager({ customUrl: url });
    jest.spyOn(manager, '_isVirtualDevice').mockReturnValue(true);
    jest
      .mocked(withDeviceLoginParamsAsync)
      .mockImplementationOnce(async (url) => `${url}&__expo_device_code=secret-code`);
    jest.mocked(device.openUrlAsync).mockImplementationOnce(async (launchUrl) => {
      throw new Error(`Device iPhone 13 has no app to handle the URI: ${launchUrl}`);
    });

    await expect(manager.openAsync({ runtime: 'custom' })).rejects.toThrow(
      new Error(`Device iPhone 13 has no app to handle the URI: ${url}`)
    );
    expect(device.openUrlAsync).toHaveBeenCalledWith(`${url}&__expo_device_code=secret-code`, {
      appId: 'dev.bacon.app',
    });
  });

  it(`opens a project in a custom development client using app identifier`, async () => {
    const url = 'dev.bacon.app';
    const { manager, getCustomRuntimeUrl, device, resolveDeviceAsync } = createManager({
      // Return no custom url -- this happens when a dev client is not installed or the scheme cannot be resolved (like during run commands).
      customUrl: null,
      isAppInstalled: true,
    });
    // Bundle identifier is used instead of URL...
    manager._resolveAlternativeLaunchUrl = jest.fn(() => url);

    expect(await manager.openAsync({ runtime: 'custom' })).toStrictEqual({
      url,
    });

    expect(resolveDeviceAsync).toHaveBeenCalledTimes(1);
    expect(getCustomRuntimeUrl).toHaveBeenCalledTimes(1);

    // Expo Go is not checked
    expect(device.ensureExpoGoAsync).toHaveBeenCalledTimes(0);

    // But does check the custom dev client
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenCalledTimes(1);
    expect(device.isAppInstalledAndIfSoReturnContainerPathForIOSAsync).toHaveBeenNthCalledWith(
      1,
      'dev.bacon.app'
    );

    expect(device.activateWindowAsync).toHaveBeenCalledTimes(1);
    expect(device.openUrlAsync).toHaveBeenNthCalledWith(1, url, { appId: 'dev.bacon.app' });

    expect(manager._resolveAlternativeLaunchUrl).toHaveBeenCalledTimes(1);

    // Logging
    expect(device.logOpeningUrl).toHaveBeenNthCalledWith(1, url);
    expect(Log.warn).toHaveBeenCalledTimes(0);
    expect(Log.error).toHaveBeenCalledTimes(0);
  });
});
