import { vol } from 'memfs';

import * as Log from '../../log';
import { startInterfaceAsync } from '../../start/interface/startInterface';
import { waitForActionAsync } from '../../utils/delay';
import { isPortListeningAsync } from '../../utils/freeport';
import { startBundlerAsync } from '../startBundler';

jest.mock('../../log');

jest.mock('../../utils/freeport', () => ({
  isPortListeningAsync: jest.fn(async () => true),
}));

jest.mock('../../utils/delay', () => {
  const actual = jest.requireActual('../../utils/delay');
  return {
    ...actual,
    waitForActionAsync: jest.fn(actual.waitForActionAsync),
  };
});

jest.mock('../../start/server/DevServerManager', () => {
  const DevServerManager = jest.fn(() => ({
    startAsync: jest.fn(),
    getDefaultDevServer: jest.fn(),
    bootstrapTypeScriptAsync: jest.fn(),
    watchEnvironmentVariables: jest.fn(),
  }));

  // @ts-expect-error
  DevServerManager.startMetroAsync = async (projectRoot, startOptions) => {
    // @ts-expect-error
    const devServerManager = new DevServerManager(projectRoot, startOptions);

    await devServerManager.startAsync([
      {
        type: 'metro',
        options: startOptions,
      },
    ]);

    return devServerManager;
  };

  return {
    DevServerManager,
  };
});

jest.mock('../../utils/interactive', () => ({
  isInteractive: jest.fn(() => true),
}));

jest.mock('@expo/config', () => ({
  getConfig: jest.fn(() => ({
    exp: {
      platforms: ['ios', 'android'],
    },
  })),
}));

jest.mock('../../start/interface/startInterface', () => ({
  startInterfaceAsync: jest.fn(),
}));

describe(startBundlerAsync, () => {
  afterEach(() => {
    vol.reset();
    jest.clearAllMocks();
  });

  it(`starts in headless mode`, async () => {
    const manager = await startBundlerAsync('/', {
      headless: true,
      mode: 'production',
      port: 3000,
    });

    expect(manager.startAsync).toHaveBeenCalledWith([
      {
        options: {
          devClient: true,
          headless: true,
          location: {},
          minify: false,
          mode: 'production',
          port: 3000,
        },
        type: 'metro',
      },
    ]);
    expect(manager.getDefaultDevServer).toHaveBeenCalled();
    expect(isPortListeningAsync).not.toHaveBeenCalled();
  });

  it(`waits for the dev server running in another process before returning`, async () => {
    jest
      .mocked(isPortListeningAsync)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await startBundlerAsync('/', {
      headless: true,
      mode: 'development',
      port: 3000,
    });

    expect(isPortListeningAsync).toHaveBeenCalledTimes(3);
    expect(isPortListeningAsync).toHaveBeenCalledWith(3000);
    expect(Log.log).toHaveBeenCalledWith(
      expect.stringContaining('Waiting for the dev server on port 3000')
    );
    expect(Log.warn).not.toHaveBeenCalled();
  });

  it(`does not wait when the dev server running in another process is reachable`, async () => {
    await startBundlerAsync('/', {
      headless: true,
      mode: 'development',
      port: 3000,
    });

    expect(isPortListeningAsync).toHaveBeenCalledTimes(1);
    expect(waitForActionAsync).not.toHaveBeenCalled();
    expect(Log.log).not.toHaveBeenCalledWith(expect.stringContaining('Waiting for the dev server'));
  });

  it(`warns and continues when the dev server running in another process never starts`, async () => {
    jest.mocked(isPortListeningAsync).mockResolvedValueOnce(false);
    jest.mocked(waitForActionAsync).mockResolvedValueOnce(false);

    await startBundlerAsync('/', {
      headless: true,
      mode: 'development',
      port: 3000,
    });

    expect(Log.warn).toHaveBeenCalledWith(expect.stringContaining('port 3000'));
  });

  it(`starts a server`, async () => {
    const manager = await startBundlerAsync('/', {
      headless: false,
      mode: 'development',
      port: 3000,
    });

    expect(manager.startAsync).toHaveBeenCalledWith([
      {
        options: {
          devClient: true,
          headless: false,
          location: {},
          minify: false,
          mode: 'development',
          port: 3000,
        },
        type: 'metro',
      },
    ]);
    expect(startInterfaceAsync).toHaveBeenCalled();
    expect(manager.getDefaultDevServer).not.toHaveBeenCalled();
    expect(isPortListeningAsync).not.toHaveBeenCalled();
  });
});
