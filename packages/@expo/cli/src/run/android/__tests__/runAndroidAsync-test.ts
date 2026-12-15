import { vol } from 'memfs';

import rnFixture from '../../../prebuild/__tests__/fixtures/react-native-project';
import { DeviceABI, getDeviceABIsAsync } from '../../../start/platforms/android/adb';
import { assembleAsync, installAsync } from '../../../start/platforms/android/gradle';
import type { DevServerManager } from '../../../start/server/DevServerManager';
import { loadEnvFiles } from '../../../utils/nodeEnv';
import { resolveMetroPortAsync } from '../../../utils/port';
import { startBundlerAsync } from '../../startBundler';
import { waitForReusedDevServerAsync } from '../../waitForReusedDevServer';
import { runAndroidAsync } from '../runAndroidAsync';

jest.mock('../../../log');

jest.mock('../../../utils/port');
jest.mock('../../../utils/nodeEnv', () => ({
  loadEnvFiles: jest.fn(),
}));
jest.mock('../../../export/embed/exportEager', () => ({
  exportEagerAsync: jest.fn(async () => ({})),
}));

jest.mock('../../../start/platforms/android/gradle', () => ({
  assembleAsync: jest.fn(async () => {}),
  installAsync: jest.fn(async () => {}),
}));

jest.mock('../../../start/platforms/android/adb', () => {
  const actual = jest.requireActual('../../../start/platforms/android/adb');
  return { ...actual, getDeviceABIsAsync: jest.fn(actual.getDeviceABIsAsync) };
});

jest.mock('../resolveDevice', () => ({
  resolveDeviceAsync: jest.fn(async () => ({
    device: {
      name: 'mock',
      pid: '123',
    },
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
    getDefaultDevServer: jest.fn(() => ({
      openCustomRuntimeAsync: jest.fn(),
    })),
  })),
}));

jest.mock('../../waitForReusedDevServer', () => ({
  waitForReusedDevServerAsync: jest.fn(async () => {}),
}));

describe(runAndroidAsync, () => {
  afterEach(() => {
    vol.reset();
    jest.clearAllMocks();
  });

  function mockAndroidProject() {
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
  }

  it('waits for a reused dev server between installing and opening the app', async () => {
    mockAndroidProject();
    jest.mocked(resolveMetroPortAsync).mockResolvedValueOnce(null);
    const steps: string[] = [];
    jest.mocked(installAsync).mockImplementationOnce(async () => {
      steps.push('install');
      return {} as Awaited<ReturnType<typeof installAsync>>;
    });
    jest.mocked(waitForReusedDevServerAsync).mockImplementationOnce(async () => {
      steps.push('wait');
    });
    const openCustomRuntimeAsync = jest.fn(async () => steps.push('open'));
    jest.mocked(startBundlerAsync).mockResolvedValueOnce({
      stopAsync: jest.fn(),
      getDefaultDevServer: () => ({ openCustomRuntimeAsync }),
    } as unknown as DevServerManager);

    await runAndroidAsync('/', {});

    expect(waitForReusedDevServerAsync).toHaveBeenCalledWith(8081);
    expect(steps).toEqual(['install', 'wait', 'open']);
  });

  it.each([
    { options: { variant: 'release' }, isPortReused: true },
    { options: { bundler: false }, isPortReused: false },
    { options: {}, isPortReused: false },
  ])(
    'does not wait for a dev server ($options, reused: $isPortReused)',
    async ({ options, isPortReused }) => {
      mockAndroidProject();
      if (isPortReused) {
        jest.mocked(resolveMetroPortAsync).mockResolvedValueOnce(null);
      }

      await runAndroidAsync('/', options);

      expect(waitForReusedDevServerAsync).not.toHaveBeenCalled();
    }
  );

  it('builds but skips install when the device cannot run the --arch build', async () => {
    mockAndroidProject();
    jest.mocked(getDeviceABIsAsync).mockResolvedValueOnce([DeviceABI.arm64v8a]);

    await runAndroidAsync('/', { arch: 'x86_64' });

    expect(assembleAsync).toHaveBeenCalledWith(
      '/android',
      expect.objectContaining({ architectures: 'x86_64' })
    );
    expect(startBundlerAsync).not.toHaveBeenCalled();
    expect(installAsync).not.toHaveBeenCalled();
  });

  it('uses production mode for a release variant', async () => {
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

    await runAndroidAsync('/', { variant: 'demoRelease' });

    expect(loadEnvFiles).toHaveBeenCalledWith('/', { mode: 'production' });
    expect(startBundlerAsync).toHaveBeenCalledWith(
      '/',
      expect.objectContaining({ mode: 'production' })
    );
  });

  it.each([
    { variant: 'debug', mode: 'development' },
    { variant: 'debugOptimized', mode: 'development' },
    { variant: 'staging', mode: 'production' },
  ])('uses $mode mode for the $variant variant', async ({ variant, mode }) => {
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

    await runAndroidAsync('/', { variant });

    expect(loadEnvFiles).toHaveBeenCalledWith('/', { mode });
    expect(startBundlerAsync).toHaveBeenCalledWith('/', expect.objectContaining({ mode }));
  });

  it(`runs android`, async () => {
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

    await runAndroidAsync('/', {});

    expect(assembleAsync).toHaveBeenCalledWith('/android', {
      appName: 'app',
      buildCache: false,
      port: 8081,
      variant: 'debug',
      architectures: '',
    });

    expect(installAsync).toHaveBeenCalledWith('/android', {
      appName: 'app',
      port: 8081,
      variant: 'debug',
    });
  });
});
