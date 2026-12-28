import { events } from '2g';
import { vol } from 'memfs';

import { envIsWebcontainer } from '../../../utils/env';
import { openBrowserAsync } from '../../../utils/open';
import { AsyncNgrok } from '../AsyncNgrok';
import { AsyncWsTunnel } from '../AsyncWsTunnel';
import type { BundlerStartOptions, DevServerInstance } from '../BundlerDevServer';
import { BundlerDevServer } from '../BundlerDevServer';
import { getPlatformBundlers } from '../platformBundlers';

jest.mock(`../../../utils/env`, () => ({
  ...jest.requireActual('../../../utils/env'),
  envIsWebcontainer: jest.fn(() => false),
}));
jest.mock('../../../utils/open');
jest.mock('../../../utils/interactive', () => ({
  isInteractive: jest.fn(() => true),
}));
jest.mock(`../../../log`);
jest.mock('2g', () => {
  const actual = jest.requireActual('2g');
  const event = Object.assign(jest.fn(), actual.events('devserver'));
  return { ...actual, events: Object.assign(() => event, actual.events) };
});
jest.mock('../AsyncNgrok');
jest.mock('../AsyncWsTunnel');
jest.mock('../DevelopmentSession');
jest.mock('../Bonjour');
jest.mock('../../platforms/ios/ApplePlatformManager', () => {
  class ApplePlatformManager {
    openAsync = jest.fn(async () => ({ url: 'mock-apple-url' }));
  }
  return {
    ApplePlatformManager,
  };
});
jest.mock('../../platforms/android/AndroidPlatformManager', () => {
  class AndroidPlatformManager {
    openAsync = jest.fn(async () => ({ url: 'mock-android-url' }));
  }
  return {
    AndroidPlatformManager,
  };
});

const originalCwd = process.cwd();

beforeAll(() => {
  process.chdir('/');
});

const originalEnv = process.env;

beforeEach(() => {
  vol.reset();
  jest.mocked(envIsWebcontainer).mockReset();
  delete process.env.EXPO_NO_REDIRECT_PAGE;
  delete process.env.EXPO_NO_DEV_MENU;
  delete process.env.EXPO_UNSTABLE_TUNNEL_V2;
  delete process.env.EXPO_PACKAGER_PROXY_URL;
  delete process.env.REACT_NATIVE_PACKAGER_HOSTNAME;
});

afterAll(() => {
  process.chdir(originalCwd);
  process.env = { ...originalEnv };
});

class MockBundlerDevServer extends BundlerDevServer {
  get name(): string {
    return 'fake';
  }

  protected async startImplementationAsync(
    options: BundlerStartOptions
  ): Promise<DevServerInstance> {
    const port = options.port || 3000;
    await this.initUrlCreator({
      ...options,
      port,
      location: {
        scheme: options.https ? 'https' : 'http',
        ...options.location,
      },
    });

    const protocol = 'http';
    const host = 'localhost';
    this.setInstance({
      // Server instance
      server: { close: jest.fn((fn) => fn?.()), addListener() {} },
      // URL Info
      location: {
        url: `${protocol}://${host}:${this.getPort()}`,
        port: this.getPort(),
        protocol,
        host,
      },
      middleware: {},
      // Match the native protocol.
      messageSocket: {
        broadcast: jest.fn(),
      },
    });
    await this.postStartAsync(options);

    return this.getInstance()!;
  }

  getPublicUrlCreator() {
    return this.urlCreator;
  }
  getTunnel() {
    return this.tunnel;
  }
  getDevSession() {
    return this.devSession;
  }

  protected getConfigModuleIds(): string[] {
    return ['./fake.config.js'];
  }

  public startTypeScriptServices(): Promise<void> {
    throw new Error('Unimplemented');
  }
}

class MockMetroBundlerDevServer extends MockBundlerDevServer {
  get name(): string {
    return 'metro';
  }
}

async function getRunningServer() {
  const devServer = new MockBundlerDevServer(
    '/',
    getPlatformBundlers('/', { web: { bundler: 'metro' } })
  );
  await devServer.startAsync({ location: {} });
  return devServer;
}

describe('broadcastMessage', () => {
  it(`sends a message`, async () => {
    const devServer = await getRunningServer();
    devServer.broadcastMessage('reload', { foo: true });
    expect(devServer.getInstance()!.messageSocket.broadcast).toHaveBeenCalledWith('reload', {
      foo: true,
    });
  });
});

describe('initUrlCreator', () => {
  function createDevServer() {
    return new MockBundlerDevServer('/', getPlatformBundlers('/', { web: { bundler: 'metro' } }));
  }

  it(`passes the hostname override from the environment`, async () => {
    process.env.REACT_NATIVE_PACKAGER_HOSTNAME = 'from-env.dev';
    const urlCreator = await createDevServer()['initUrlCreator']({ port: 3000, location: {} });
    expect(urlCreator.constructUrl({})).toBe('http://from-env.dev:3000');
  });

  it(`passes the proxy url from the environment`, async () => {
    process.env.EXPO_PACKAGER_PROXY_URL = 'http://proxy.dev';
    const urlCreator = await createDevServer()['initUrlCreator']({ port: 3000, location: {} });
    expect(urlCreator.constructUrl({})).toBe('http://proxy.dev');
  });

  it(`ignores a whitespace-only hostname override from the environment`, async () => {
    process.env.REACT_NATIVE_PACKAGER_HOSTNAME = '\t';
    const urlCreator = await createDevServer()['initUrlCreator']({ port: 3000, location: {} });
    expect(urlCreator.constructUrl({})).toBe('http://100.100.1.100:3000');
  });

  it(`keeps serving URLs from a creator that outlives the dev server`, async () => {
    const devServer = createDevServer();
    const urlCreator = await devServer['initUrlCreator']({ port: 3000, location: {} });
    // The manifest middleware holds this bound function for the life of the server.
    const constructUrl = urlCreator.constructUrl.bind(urlCreator);
    expect(constructUrl({})).toBe('http://100.100.1.100:3000');

    await devServer.stopAsync();

    expect(constructUrl({})).toBe('http://100.100.1.100:3000');
  });

  it(`throws when the port is read before the dev server starts`, () => {
    expect(() => createDevServer()['getPort']()).toThrow(/port is unresolved/);
  });
});

describe('startHeadlessAsync', () => {
  it(`reports the resolved port without a real server`, async () => {
    const devServer = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    const instance = await devServer.startAsync({ location: {}, port: 3000, headless: true });

    expect(instance.location).toEqual({
      url: 'http://localhost:3000',
      port: 3000,
      protocol: 'http',
      host: 'localhost',
    });
    expect(devServer.getUrlCreator().constructUrl({})).toBe('http://100.100.1.100:3000');
    await devServer.stopAsync();
    expect(events('devserver')).not.toHaveBeenCalledWith('stop', expect.anything());

    await devServer.startAsync({ location: {}, port: 3000 });
    await devServer.stopAsync();
    expect(events('devserver')).toHaveBeenCalledWith('stop', expect.anything());
  });

  it(`does not announce a headless server over Bonjour`, async () => {
    const devServer = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await devServer.startAsync({ location: {}, port: 3000, headless: true });

    expect(devServer['bonjour']).toBeNull();
  });
});

describe('openPlatformAsync', () => {
  it(`opens a project in the browser using ngrok tunnel with metro web`, async () => {
    const devServer = new MockMetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await devServer.startAsync({
      tunnelProvider: 'ngrok',
      location: {
        hostType: 'tunnel',
      },
    });
    const { url } = await devServer.openPlatformAsync('desktop');
    expect(url).toBe('http://exp.ngrok-tunnel.dev/foobar');
    expect(openBrowserAsync).toHaveBeenCalledWith('http://exp.ngrok-tunnel.dev/foobar');
  });

  it(`opens a project in the browser using ws tunnel with metro web`, async () => {
    // Enable the auto-ws tunnel
    jest.mocked(envIsWebcontainer).mockReturnValue(true);

    const devServer = new MockMetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await devServer.startAsync({
      location: {
        hostType: 'tunnel',
      },
    });
    const { url } = await devServer.openPlatformAsync('desktop');
    expect(url).toBe('http://exp.ws-tunnel.dev/');
    expect(openBrowserAsync).toHaveBeenCalledWith('http://exp.ws-tunnel.dev/');
  });

  it(`opens a project in the browser`, async () => {
    const devServer = await getRunningServer();
    const { url } = await devServer.openPlatformAsync('desktop');
    expect(url).toBe('http://localhost:3000');
    expect(openBrowserAsync).toHaveBeenCalledWith('http://localhost:3000');
  });

  for (const platform of ['ios', 'android']) {
    for (const isDevClient of [false, true]) {
      const runtime = platform === 'ios' ? 'simulator' : 'emulator';
      it(`opens an ${platform} project in a ${runtime} (dev client: ${isDevClient})`, async () => {
        const devServer = await getRunningServer();
        devServer.isDevClient = isDevClient;
        const { url } = await devServer.openPlatformAsync(runtime);

        expect(
          (await devServer['getPlatformManagerAsync'](runtime)).openAsync
        ).toHaveBeenNthCalledWith(1, { runtime: isDevClient ? 'custom' : 'expo' }, {});

        expect(url).toBe(platform === 'ios' ? 'mock-apple-url' : 'mock-android-url');
      });
    }

    it(`reports working while opening an ${platform} project`, async () => {
      const write = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
      const devServer = await getRunningServer();
      const runtime = platform === 'ios' ? 'simulator' : 'emulator';
      await devServer.openPlatformAsync(runtime);

      const label = platform === 'ios' ? 'iOS' : 'Android';
      expect(write.mock.calls.map(([data]) => String(data).replace(/:id=\d+/, ''))).toEqual([
        `\x1b]7501;state=working:app=expo:msg=${Buffer.from(`Opening on ${label}`).toString('base64')}\x1b\\`,
        `\x1b]7501;state=clear\x1b\\`,
      ]);
      write.mockRestore();
    });
  }
});

describe('stopAsync', () => {
  it(`stops a running dev server`, async () => {
    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    const instance = await server.startAsync({
      location: {
        hostType: 'tunnel',
      },
    });
    const tunnel = server.getTunnel();
    const devSession = server.getTunnel();
    expect(events('devserver')).not.toHaveBeenCalledWith('stop', expect.anything());

    // Ensure services were started.
    expect(tunnel?.startAsync).toHaveBeenCalled();
    expect(devSession?.startAsync).toHaveBeenCalled();

    // Invoke the stop function
    await server.stopAsync();

    // Ensure services were stopped.
    expect(instance.server.close).toHaveBeenCalled();
    expect(tunnel?.stopAsync).toHaveBeenCalled();
    expect(devSession?.stopAsync).toHaveBeenCalled();
    expect(server.getInstance()).toBeNull();
    expect(events('devserver')).toHaveBeenCalledWith('stop', {
      bundler: 'fake',
      ms: expect.any(Number),
    });
    jest.mocked(events('devserver')).mockClear();
    await server.stopAsync();
    expect(events('devserver')).not.toHaveBeenCalledWith('stop', expect.anything());
  });
});

describe('isRedirectPageEnabled', () => {
  beforeEach(() => {
    vol.reset();
    delete process.env.EXPO_NO_REDIRECT_PAGE;
  });

  function mockDevClientInstalled() {
    vol.fromJSON(
      {
        'node_modules/expo-dev-client/package.json': '',
      },
      '/'
    );
  }

  it(`is redirect enabled`, async () => {
    mockDevClientInstalled();

    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } }),
      {
        isDevClient: false,
      }
    );
    expect(server['isRedirectPageEnabled']()).toBe(true);
  });

  it(`redirect can be disabled with env var`, async () => {
    mockDevClientInstalled();

    process.env.EXPO_NO_REDIRECT_PAGE = '1';

    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } }),
      {
        isDevClient: false,
      }
    );
    expect(server['isRedirectPageEnabled']()).toBe(false);
  });

  it(`redirect is disabled when running in dev client mode`, async () => {
    mockDevClientInstalled();

    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } }),
      {
        isDevClient: true,
      }
    );
    expect(server['isRedirectPageEnabled']()).toBe(false);
  });

  it(`redirect is disabled when expo-dev-client is not installed in the project`, async () => {
    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } }),
      {
        isDevClient: false,
      }
    );
    expect(server['isRedirectPageEnabled']()).toBe(false);
  });
});

describe('getRedirectUrl', () => {
  it(`returns null when the redirect page functionality is disabled`, async () => {
    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } }),
      {
        isDevClient: false,
      }
    );
    server['isRedirectPageEnabled'] = () => false;
    expect(server['getRedirectUrl']()).toBe(null);
  });

  it(`gets the redirect page URL`, async () => {
    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    server['isRedirectPageEnabled'] = () => true;
    await server.startAsync({
      location: {},
    });

    const urlCreator = server.getPublicUrlCreator()!;
    urlCreator.constructLoadingUrl = jest.fn(urlCreator.constructLoadingUrl);

    expect(server.getRedirectUrl('emulator')).toBe(
      'http://100.100.1.100:3000/_expo/loading?platform=android'
    );
    expect(server.getRedirectUrl('simulator')).toBe(
      'http://100.100.1.100:3000/_expo/loading?platform=ios'
    );
    expect(server.getRedirectUrl(null)).toBe('http://100.100.1.100:3000/_expo/loading');
    expect(urlCreator.constructLoadingUrl).toHaveBeenCalledTimes(3);
  });
});

describe('getExpoGoUrl', () => {
  it(`asserts if the dev server has not been started yet`, () => {
    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    expect(() => server['getExpoGoUrl']()).toThrow('Dev server is uninitialized');
  });

  it(`gets the native Expo Go URL`, async () => {
    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await server.startAsync({
      location: {},
    });

    expect(await server['getExpoGoUrl']()).toBe('exp://100.100.1.100:3000');
  });
});

describe('getNativeRuntimeUrl', () => {
  it(`gets the native runtime URL`, async () => {
    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await server.startAsync({
      location: {},
    });
    expect(server.getNativeRuntimeUrl()).toBe('exp://100.100.1.100:3000');
    expect(server.getNativeRuntimeUrl({ hostname: 'localhost' })).toBe('exp://127.0.0.1:3000');
    expect(server.getNativeRuntimeUrl({ scheme: 'foobar' })).toBe('exp://100.100.1.100:3000');
  });
  it(`gets the native runtime URL for dev client`, async () => {
    const server = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } }),
      {
        isDevClient: true,
      }
    );
    await server.startAsync({
      location: {
        scheme: 'my-app',
      },
    });
    expect(server.getNativeRuntimeUrl()).toBe(
      'my-app://?__expo_url=http%3A%2F%2F100.100.1.100%3A3000'
    );
    expect(server.getNativeRuntimeUrl({ hostname: 'localhost' })).toBe(
      'my-app://?__expo_url=http%3A%2F%2F127.0.0.1%3A3000'
    );
    expect(server.getNativeRuntimeUrl({ scheme: 'foobar' })).toBe(
      'foobar://?__expo_url=http%3A%2F%2F100.100.1.100%3A3000'
    );
  });
  it(`appends the dev menu launch params when EXPO_NO_DEV_MENU is set`, async () => {
    process.env.EXPO_NO_DEV_MENU = '1';
    const query = '__expo_disable_fab=1&__expo_disable_auto_launch=1&__expo_disable_onboarding=1';

    const expoGo = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await expoGo.startAsync({ location: {} });
    expect(expoGo.getNativeRuntimeUrl()).toBe(`exp://100.100.1.100:3000?${query}`);

    const devClient = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } }),
      { isDevClient: true }
    );
    await devClient.startAsync({ location: { scheme: 'my-app' } });
    expect(devClient.getNativeRuntimeUrl()).toBe(
      `my-app://?__expo_url=http%3A%2F%2F100.100.1.100%3A3000&${query}`
    );
  });
});

describe('getManifestMiddlewareAsync', () => {
  const server = new MockBundlerDevServer(
    '/',
    getPlatformBundlers('/', { web: { bundler: 'metro' } })
  );
  it(`asserts server is not running`, async () => {
    await expect(server['getManifestMiddlewareAsync']()).rejects.toThrow(
      /Dev server is uninitialized/
    );
  });
});

describe('_startTunnelAsync', () => {
  const server = new MockBundlerDevServer(
    '/',
    getPlatformBundlers('/', { web: { bundler: 'metro' } })
  );
  it(`returns null when the server isn't running`, async () => {
    expect(await server._startTunnelAsync()).toEqual(null);
  });

  it('uses an ngrok tunnel when explicitly requested', async () => {
    const devServer = await getRunningServer();
    const tunnel = await devServer._startTunnelAsync('ngrok');
    expect(tunnel).toBeInstanceOf(AsyncNgrok);
  });

  it('uses a webcontainer ws tunnel without a signed URL', async () => {
    jest.mocked(envIsWebcontainer).mockReturnValue(true);

    const devServer = await getRunningServer();
    const tunnel = (await devServer._startTunnelAsync()) as AsyncWsTunnel;
    expect(tunnel).toBeInstanceOf(AsyncWsTunnel);
    // Bolt/Stackblitz use the default service, not the signed Expo-account URL.
    expect((tunnel as any).options).toEqual({ useExpoAccount: false });
  });

  it.each([undefined, '0', '1'])(
    'uses a signed ws tunnel regardless of the deprecated flag (%s)',
    async (value) => {
      if (value !== undefined) process.env.EXPO_UNSTABLE_TUNNEL_V2 = value;

      const devServer = await getRunningServer();
      const tunnel = (await devServer._startTunnelAsync()) as AsyncWsTunnel;
      expect(tunnel).toBeInstanceOf(AsyncWsTunnel);
      expect((tunnel as any).options).toEqual({ useExpoAccount: true });
    }
  );
});

describe('getJsInspectorBaseUrl', () => {
  it('should return http based url', async () => {
    const devServer = new MockMetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await devServer.startAsync({ location: {} });
    expect(devServer.getJsInspectorBaseUrl()).toBe('http://100.100.1.100:3000');
  });

  it('should return ngrok tunnel url', async () => {
    const devServer = new MockMetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await devServer.startAsync({
      tunnelProvider: 'ngrok',
      location: { hostType: 'tunnel' },
    });
    expect(devServer.getJsInspectorBaseUrl()).toBe('http://exp.ngrok-tunnel.dev');
  });

  it('should return ws tunnel url', async () => {
    // Enable the auto-ws tunnel
    jest.mocked(envIsWebcontainer).mockReturnValue(true);

    const devServer = new MockMetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await devServer.startAsync({ location: { hostType: 'tunnel' } });
    expect(devServer.getJsInspectorBaseUrl()).toBe('http://exp.ws-tunnel.dev');
  });

  it('should throw error for unsupported bundler', async () => {
    const devServer = new MockBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await devServer.startAsync({ location: {} });
    expect(() => devServer.getJsInspectorBaseUrl()).toThrow();
  });
});

describe('getDevServerUrl', () => {
  // We disable external access in Metro for some reason,
  // because of that ngrok tunnels can't proxy web previews.
  it('returns localhost for ngrok tunnel', async () => {
    const devServer = new MockMetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    await devServer.startAsync({
      tunnelProvider: 'ngrok',
      location: { hostType: 'tunnel' },
    });
    expect(devServer.getDevServerUrl()).toBe('http://localhost:3000');
  });

  it('returns proxy url instead of the app scheme for ws tunnel', async () => {
    // Enable the auto-ws tunnel
    jest.mocked(envIsWebcontainer).mockReturnValue(true);

    const devServer = new MockMetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } }),
      { isDevClient: true }
    );
    await devServer.startAsync({ location: { hostType: 'tunnel', scheme: 'myapp' } });
    expect(devServer.getDevServerUrl()).toBe('http://exp.ws-tunnel.dev');
    // Also return the proxied URL for localhost types, as webcontainers can't connect through `http://localhost` URLs
    expect(devServer.getDevServerUrl({ hostType: 'localhost' })).toBe('http://exp.ws-tunnel.dev');
  });
});
