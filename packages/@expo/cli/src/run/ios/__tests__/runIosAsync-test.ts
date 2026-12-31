import fs from 'fs';
import { vol } from 'memfs';

import { Log } from '../../../log';
import rnFixture from '../../../prebuild/__tests__/fixtures/react-native-project';
import { isInteractive } from '../../../utils/interactive';
import { loadEnvFiles } from '../../../utils/nodeEnv';
import { resolveMetroPortAsync } from '../../../utils/port';
import { logProjectLogsLocation } from '../../hints';
import { promptDevicesAsync } from '../../promptDevices';
import { startBundlerAsync } from '../../startBundler';
import { buildAsync, getAppBinaryPath } from '../XcodeBuild';
import type { XcodeConfiguration } from '../XcodeBuild.types';
import { launchAppAsync } from '../launchApp';
import { getDevicesAsync, isSimulatorDevice, resolveDeviceAsync } from '../options/resolveDevice';
import { runIosAsync } from '../runIosAsync';

jest.mock('../../hints', () => ({
  logProjectLogsLocation: jest.fn(),
  logDeviceArgument: jest.fn(),
}));

jest.mock(
  '../../promptDevices',
  () => ({ promptDevicesAsync: jest.fn(async () => ['phone', 'booted']) }),
  { virtual: true }
);

jest.mock('../../../log');

jest.mock('../../../utils/interactive');

jest.mock('../../../utils/port');

const mockInstallPodsAsync = jest.fn(async () => {
  vol.fromJSON({ '/ios/ReactNativeProject.xcworkspace/contents.xcworkspacedata': '' });
});
jest.mock('@expo/package-manager', () => ({
  CocoaPodsPackageManager: jest.fn(() => ({
    isCLIInstalledAsync: jest.fn(async () => true),
    installAsync: mockInstallPodsAsync,
  })),
}));
jest.mock('../../../prebuild/ensureConfigAsync', () => ({
  ensureConfigAsync: jest.fn(async () => ({
    exp: { name: 'ReactNativeProject', slug: 'app' },
    pkg: {},
  })),
}));
jest.mock('../../../prebuild/updateFromTemplate', () => ({
  updateFromTemplateAsync: jest.fn(async () => {
    vol.fromJSON({ ...rnFixture, 'ios/Podfile': '' }, '/');
    return { needsPodInstall: true, changedDependencies: [], hasNewProjectFiles: true };
  }),
}));
jest.mock('../../../prebuild/configureProjectAsync', () => ({
  configureProjectAsync: jest.fn(),
}));
jest.mock('../../../utils/cocoapods.js', () => jest.requireActual('../../../utils/cocoapods'), {
  virtual: true,
});
jest.mock('../../../utils/nodeEnv', () => ({
  loadEnvFiles: jest.fn(),
}));
jest.mock('../../../export/embed/exportEager', () => ({
  exportEagerAsync: jest.fn(async () => ({})),
}));

jest.mock('../options/resolveDevice', () => ({
  isSimulatorDevice: jest.fn(
    (device) => !('deviceType' in device) || device.deviceType !== 'device'
  ),
  getDevicesAsync: jest.fn(async () => [
    { name: 'Simulator', udid: 'test-device', osType: 'iOS', isAvailable: true },
  ]),
  resolveDeviceAsync: jest.fn(async () => ({
    name: 'mock',
    udid: '123',
  })),
}));

jest.mock('../../../utils/env', () => ({
  env: {
    CI: false,
  },
  envIsHeadless: () => false,
}));

jest.mock('../../startBundler', () => ({
  startBundlerAsync: jest.fn(() => ({
    startAsync: jest.fn(),
    stopAsync: jest.fn(),
  })),
}));

jest.mock('../../../start/platforms/ios/AppleDeviceManager', () => ({
  AppleDeviceManager: {
    resolveAsync: async () => ({
      device: {},
    }),
  },
}));

jest.mock('../XcodeBuild', () => ({
  logPrettyItem: jest.fn(),
  buildAsync: jest.fn(async () => '...'),
  getAppBinaryPath: jest.fn(() => '/mock_binary'),
}));

jest.mock('../launchApp', () => ({
  launchAppAsync: jest.fn(async () => {}),
  getLaunchInfoForBinaryAsync: jest.fn(async () => ({})),
}));

const mockPlatform = (value: typeof process.platform) =>
  Object.defineProperty(process, 'platform', {
    value,
  });

const platform = process.platform;

afterEach(() => {
  mockPlatform(platform);
});

describe(runIosAsync, () => {
  afterEach(() => vol.reset());

  it('runs only on the selected devices and shares Metro', async () => {
    mockPlatform('darwin');
    mockIosProject();
    jest.mocked(getDevicesAsync).mockResolvedValueOnce([
      { udid: 'phone', name: 'Phone', osType: 'iOS', deviceType: 'device' },
      { udid: 'booted', name: 'Simulator', osType: 'iOS', isAvailable: true },
      { udid: 'shutdown', name: 'Other simulator', osType: 'iOS', isAvailable: true },
    ] as Awaited<ReturnType<typeof getDevicesAsync>>);
    jest.mocked(resolveDeviceAsync).mockResolvedValueOnce({
      name: 'Phone simulator',
      udid: 'phone',
      osType: 'iOS',
    } as NonNullable<Awaited<ReturnType<typeof resolveDeviceAsync>>>);
    jest.mocked(resolveDeviceAsync).mockResolvedValueOnce({
      name: 'Tablet simulator',
      udid: 'booted',
      osType: 'iOS',
    } as NonNullable<Awaited<ReturnType<typeof resolveDeviceAsync>>>);
    await runIosAsync('/', { device: true, configuration: 'Debug' });
    expect(buildAsync).toHaveBeenCalledTimes(1);
    expect(startBundlerAsync).toHaveBeenCalledTimes(1);
    expect(resolveDeviceAsync).toHaveBeenNthCalledWith(1, 'phone', expect.any(Object));
    expect(resolveDeviceAsync).toHaveBeenNthCalledWith(2, 'booted', expect.any(Object));
    expect(launchAppAsync).toHaveBeenCalledTimes(2);
    expect(startBundlerAsync).toHaveBeenNthCalledWith(
      1,
      '/',
      expect.objectContaining({ headless: false })
    );
  });

  it('builds physical devices and simulators separately and launches with one Metro server', async () => {
    mockPlatform('darwin');
    mockIosProject();
    const devices = [
      { name: 'Phone', udid: 'P', osType: 'iOS', deviceType: 'device' },
      { name: 'Tablet', udid: 'T', osType: 'iOS', deviceType: 'device' },
      { name: 'Simulator', udid: 'S', osType: 'iOS', isAvailable: true },
    ] as Awaited<ReturnType<typeof getDevicesAsync>>;
    jest.mocked(getDevicesAsync).mockResolvedValueOnce(devices);
    jest.mocked(promptDevicesAsync).mockResolvedValueOnce(['P', 'T', 'S']);
    for (const device of devices) jest.mocked(resolveDeviceAsync).mockResolvedValueOnce(device);
    jest
      .mocked(getAppBinaryPath)
      .mockReturnValueOnce('/build/iphoneos/App.app')
      .mockReturnValueOnce('/build/iphonesimulator/App.app');
    const originalCopy = fs.promises.cp;
    const copy = jest.fn(async () => {});
    fs.promises.cp = copy;
    try {
      await runIosAsync('/', { device: true, install: true, buildCache: false, output: '/output' });
      expect(buildAsync).toHaveBeenCalledTimes(2);
      expect(buildAsync).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ isSimulator: false, destinations: [devices[0], devices[1]] })
      );
      expect(buildAsync).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ isSimulator: true, buildCache: true })
      );
      expect(mockInstallPodsAsync).toHaveBeenCalledTimes(1);
      expect(startBundlerAsync).toHaveBeenCalledTimes(1);
      expect(launchAppAsync).toHaveBeenCalledTimes(3);
      expect(launchAppAsync).toHaveBeenNthCalledWith(
        1,
        '/output/iOS-device/App.app',
        expect.anything(),
        expect.objectContaining({ device: devices[0], isSimulator: false }),
        undefined
      );
      expect(launchAppAsync).toHaveBeenNthCalledWith(
        3,
        '/output/iOS-simulator/App.app',
        expect.anything(),
        expect.objectContaining({ device: devices[2], isSimulator: true }),
        undefined
      );
      const calls = jest.mocked(launchAppAsync).mock.calls;
      expect(calls.every((call) => call[1] === calls[0]![1])).toBe(true);
      expect(copy).toHaveBeenCalledWith('/build/iphoneos/App.app', '/output/iOS-device/App.app', {
        recursive: true,
      });
      expect(copy).toHaveBeenCalledWith(
        '/build/iphonesimulator/App.app',
        '/output/iOS-simulator/App.app',
        { recursive: true }
      );
    } finally {
      fs.promises.cp = originalCopy;
    }
  });

  it('rejects a supplied binary for mixed simulator and physical platforms before building', async () => {
    mockPlatform('darwin');
    mockIosProject();
    const devices = [
      { name: 'Phone', udid: 'P', osType: 'iOS', deviceType: 'device' },
      { name: 'Simulator', udid: 'S', osType: 'iOS', isAvailable: true },
    ] as Awaited<ReturnType<typeof getDevicesAsync>>;
    jest.mocked(getDevicesAsync).mockResolvedValueOnce(devices);
    jest.mocked(promptDevicesAsync).mockResolvedValueOnce(['P', 'S']);
    for (const device of devices) jest.mocked(resolveDeviceAsync).mockResolvedValueOnce(device);
    await expect(runIosAsync('/', { device: true, binary: '/App.app' })).rejects.toThrow(
      'different platforms'
    );
    expect(buildAsync).not.toHaveBeenCalled();
    expect(startBundlerAsync).not.toHaveBeenCalled();
    expect(launchAppAsync).not.toHaveBeenCalled();
  });

  function mockIosProject(prebuild = false) {
    vol.fromJSON(
      {
        ...(prebuild ? {} : { ...rnFixture, '/ios/Podfile': '' }),
        '/package.json': '{}',
        '/app.json': JSON.stringify({ expo: { ios: { useCocoaPods: true } } }),
        '/node_modules/expo/package.json': JSON.stringify({ version: '53.0.0' }),
      },
      '/'
    );
  }

  it.each([
    { prebuild: false, scheme: undefined },
    { prebuild: true, scheme: undefined },
    { prebuild: false, scheme: 'CustomSharedScheme' },
  ])('selects the device before pods (%j)', async ({ prebuild, scheme }) => {
    mockPlatform('darwin');
    mockIosProject(prebuild);

    jest.mocked(promptDevicesAsync).mockResolvedValueOnce(['test-device']);
    await runIosAsync('/', { install: true, device: true, scheme });

    expect(resolveDeviceAsync).toHaveBeenCalledTimes(1);
    expect(mockInstallPodsAsync).toHaveBeenCalledTimes(1);
    expect(jest.mocked(promptDevicesAsync).mock.invocationCallOrder[0]).toBeLessThan(
      mockInstallPodsAsync.mock.invocationCallOrder[0]!
    );
    expect(buildAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        scheme: scheme ?? 'ReactNativeProject',
        xcodeProject: { isWorkspace: true, name: '/ios/ReactNativeProject.xcworkspace' },
      })
    );
  });

  it('does not install pods when device selection is cancelled', async () => {
    mockPlatform('darwin');
    mockIosProject();
    jest.mocked(promptDevicesAsync).mockRejectedValueOnce(new Error('cancelled'));

    await expect(runIosAsync('/', { install: true, device: true })).rejects.toThrow('cancelled');

    expect(mockInstallPodsAsync).not.toHaveBeenCalled();
    expect(buildAsync).not.toHaveBeenCalled();
  });

  it('uses production mode for a release configuration', async () => {
    mockPlatform('darwin');
    vol.fromJSON(
      {
        ...rnFixture,
        '/package.json': JSON.stringify({}),
        'node_modules/expo/package.json': JSON.stringify({
          version: '53.0.0',
        }),
      },
      '/'
    );

    await runIosAsync('/', { configuration: 'Release' });

    expect(loadEnvFiles).toHaveBeenCalledWith('/', { mode: 'production' });
    expect(startBundlerAsync).toHaveBeenCalledWith(
      '/',
      expect.objectContaining({ mode: 'production' })
    );
  });

  it.each([
    { configuration: 'Debug', mode: 'development' },
    { configuration: 'Staging', mode: 'production' },
  ])('uses $mode mode for the $configuration configuration', async ({ configuration, mode }) => {
    mockPlatform('darwin');
    vol.fromJSON(
      {
        ...rnFixture,
        '/package.json': JSON.stringify({}),
        'node_modules/expo/package.json': JSON.stringify({
          version: '53.0.0',
        }),
      },
      '/'
    );

    await runIosAsync('/', { configuration: configuration as XcodeConfiguration });

    expect(loadEnvFiles).toHaveBeenCalledWith('/', { mode });
    expect(startBundlerAsync).toHaveBeenCalledWith('/', expect.objectContaining({ mode }));
  });

  it.each([
    { options: {}, isPortReused: true, reusedDevServerPort: 8081 },
    { options: { configuration: 'Release' as const }, isPortReused: true },
    { options: { bundler: false }, isPortReused: false },
    { options: {}, isPortReused: false },
  ])(
    'waits for a dev server only when reusing one in development ($options, reused: $isPortReused)',
    async ({ options, isPortReused, reusedDevServerPort }) => {
      mockPlatform('darwin');
      mockIosProject();
      if (isPortReused) {
        jest.mocked(resolveMetroPortAsync).mockResolvedValueOnce(null);
      }

      await runIosAsync('/', options);

      expect(jest.mocked(launchAppAsync).mock.lastCall?.[2].reusedDevServerPort).toBe(
        reusedDevServerPort
      );
    }
  );

  it(`asserts that the function only runs on darwin machines`, async () => {
    mockPlatform('win32');
    await expect(runIosAsync('/', {})).rejects.toThrow(/EXIT_CALLED/);
    expect(Log.exit).toHaveBeenCalledWith(expect.stringMatching(/eas build -p ios/));
  });

  it(`runs ios on simulator`, async () => {
    mockPlatform('darwin');
    vol.fromJSON(
      {
        ...rnFixture,
        '/package.json': JSON.stringify({}),
        'node_modules/expo/package.json': JSON.stringify({
          version: '53.0.0',
        }),
      },
      '/'
    );

    await runIosAsync('/', {});

    expect(buildAsync).toHaveBeenCalledWith({
      buildCache: true,
      buildCacheProvider: undefined,
      configuration: 'Debug',
      device: { name: 'mock', udid: '123' },
      eagerBundleOptions: undefined,
      isSimulator: true,
      osType: 'iOS',
      port: 8081,
      projectRoot: '/',
      scheme: 'ReactNativeProject',
      shouldReuseDevServer: false,
      shouldSkipInitialBundling: false,
      shouldStartBundler: true,
      xcodeProject: { isWorkspace: false, name: '/ios/ReactNativeProject.xcodeproj' },
    });

    expect(launchAppAsync).toHaveBeenCalledWith(
      '/mock_binary',
      expect.anything(),
      {
        device: { name: 'mock', udid: '123' },
        isSimulator: true,
        shouldStartBundler: true,
      },
      undefined
    );

    expect(logProjectLogsLocation).toHaveBeenCalled();
  });

  it(`runs ios on device`, async () => {
    jest.mocked(resolveDeviceAsync).mockResolvedValueOnce({
      name: "Evan's phone",
      model: 'iPhone13,4',
      osVersion: '15.4.1',
      deviceType: 'device',
      udid: '00008101-001964A22629003A',
      connectionType: 'USB',
      osType: 'iOS',
    });
    jest.mocked(isSimulatorDevice).mockReturnValueOnce(false);
    mockPlatform('darwin');
    vol.fromJSON(
      {
        ...rnFixture,
        '/package.json': JSON.stringify({}),
        'node_modules/expo/package.json': JSON.stringify({
          version: '53.0.0',
        }),
      },
      '/'
    );

    await runIosAsync('/', { device: '00008101-001964A22629003A' });

    expect(buildAsync).toHaveBeenCalledWith({
      buildCache: true,
      buildCacheProvider: undefined,
      configuration: 'Debug',
      device: {
        deviceType: 'device',
        model: 'iPhone13,4',
        name: "Evan's phone",
        osVersion: '15.4.1',
        udid: '00008101-001964A22629003A',
        connectionType: 'USB',
        osType: 'iOS',
      },
      eagerBundleOptions: undefined,
      isSimulator: false,
      osType: 'iOS',
      port: 8081,
      projectRoot: '/',
      scheme: 'ReactNativeProject',
      shouldReuseDevServer: false,
      shouldSkipInitialBundling: true,
      shouldStartBundler: true,
      xcodeProject: { isWorkspace: false, name: '/ios/ReactNativeProject.xcodeproj' },
    });

    expect(launchAppAsync).toHaveBeenCalledWith(
      '/mock_binary',
      expect.anything(),
      {
        device: {
          deviceType: 'device',
          model: 'iPhone13,4',
          name: "Evan's phone",
          osVersion: '15.4.1',
          udid: '00008101-001964A22629003A',
          connectionType: 'USB',
          osType: 'iOS',
        },
        isSimulator: false,
        shouldStartBundler: true,
      },
      undefined
    );

    expect(logProjectLogsLocation).toHaveBeenCalled();
  });

  it('reports prebuild, build and install, and done after opening without a dev server', async () => {
    mockPlatform('darwin');
    mockIosProject(true);
    jest.mocked(startBundlerAsync).mockReturnValueOnce({ stopAsync: jest.fn() } as any);
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);

    try {
      await runIosAsync('/', { bundler: false });

      expect(write.mock.calls.map(([data]) => String(data).replace(/:id=\d+/, ''))).toEqual([
        '\x1b]7501;state=working:app=expo:msg=UnVubmluZyBwcmVidWlsZA==\x1b\\',
        '\x1b]7501;state=clear\x1b\\',
        '\x1b]7501;state=working:app=expo:msg=QnVpbGRpbmcgaU9TIGFwcA==\x1b\\',
        '\x1b]7501;state=clear\x1b\\',
        '\x1b]7501;state=working:app=expo:msg=SW5zdGFsbGluZyBvbiBtb2Nr\x1b\\',
        '\x1b]7501;state=clear\x1b\\',
        '\x1b]7501;state=done:app=expo:msg=T3BlbmVkIG9uIG1vY2s=\x1b\\',
      ]);
    } finally {
      write.mockRestore();
      jest.mocked(isInteractive).mockReturnValue(false);
    }
  });

  it('reports done after a generic build', async () => {
    mockPlatform('darwin');
    mockIosProject();
    jest.mocked(resolveDeviceAsync).mockResolvedValueOnce(null as any);
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);

    try {
      await runIosAsync('/', { device: 'generic', configuration: 'Release' });

      expect(write.mock.calls.map(([data]) => String(data).replace(/:id=\d+/, ''))).toEqual([
        '\x1b]7501;state=working:app=expo:msg=QnVuZGxpbmcgSmF2YVNjcmlwdA==\x1b\\',
        '\x1b]7501;state=clear\x1b\\',
        '\x1b]7501;state=working:app=expo:msg=QnVpbGRpbmcgaU9TIGFwcA==\x1b\\',
        '\x1b]7501;state=clear\x1b\\',
        '\x1b]7501;state=done:app=expo:msg=QnVpbGQgY29tcGxldGU=\x1b\\',
      ]);
    } finally {
      write.mockRestore();
      jest.mocked(isInteractive).mockReturnValue(false);
    }
  });
});
