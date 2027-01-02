import { vol } from 'memfs';

import rnFixture from '../../../prebuild/__tests__/fixtures/react-native-project';
import { assembleAsync, installAsync } from '../../../start/platforms/android/gradle';
import type { DevServerManager } from '../../../start/server/DevServerManager';
import { isInteractive } from '../../../utils/interactive';
import { loadEnvFiles } from '../../../utils/nodeEnv';
import { resolveMetroPortAsync } from '../../../utils/port';
import { startBundlerAsync } from '../../startBundler';
import { waitForReusedDevServerAsync } from '../../waitForReusedDevServer';
import { runAndroidAsync } from '../runAndroidAsync';

jest.mock('../../../log');

jest.mock('../../../utils/interactive');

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
    { variant: 'freeDebug', mode: 'development' },
    { variant: 'freeDebugOptimized', mode: 'development' },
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

  it('reports build and install, and done after opening without a dev server', async () => {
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
    jest.mocked(startBundlerAsync).mockReturnValueOnce({
      stopAsync: jest.fn(),
      getDefaultDevServer: jest.fn(() => ({ openCustomRuntimeAsync: jest.fn() })),
    } as any);
    jest.mocked(isInteractive).mockReturnValue(true);
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);

    try {
      await runAndroidAsync('/', { bundler: false, variant: 'release' });

      expect(write.mock.calls.map(([data]) => String(data).replace(/:id=\d+/, ''))).toEqual([
        '\x1b]7501;state=working:app=expo:msg=QnVuZGxpbmcgSmF2YVNjcmlwdA==\x1b\\',
        '\x1b]7501;state=clear\x1b\\',
        '\x1b]7501;state=working:app=expo:msg=QnVpbGRpbmcgQW5kcm9pZCBhcHA=\x1b\\',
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
});
