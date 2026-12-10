import { getConfig } from '@expo/config';
import { vol } from 'memfs';
import { PassThrough } from 'stream';

import * as Log from '../../../../log';
import * as ProjectDevices from '../../../project/devices';
import { getPlatformBundlers } from '../../platformBundlers';
import { createTemplateHtmlFromExpoConfigAsync } from '../../webTemplate';
import type { ManifestRequestInfo } from '../ManifestMiddleware';
import { ManifestMiddleware } from '../ManifestMiddleware';
import { resolveManifestAssets } from '../resolveAssets';
import type { ServerRequest, ServerResponse } from '../server.types';

class MockServerResponse extends PassThrough {
  statusCode = 200;
  statusMessage = '';
  setHeaders = jest.fn();
  setHeader = jest.fn();
  toWeb(): ReadableStream {
    return PassThrough.toWeb(this).readable as any;
  }
}

jest.mock('../../webTemplate', () => ({
  createTemplateHtmlFromExpoConfigAsync: jest.fn(async () => '<html />'),
}));
jest.mock('../../platformBundlers', () => ({
  getPlatformBundlers: jest.fn(jest.requireActual('../../platformBundlers').getPlatformBundlers),
}));

jest.mock('../../../../log');
jest.mock('../resolveAssets', () => ({
  resolveManifestAssets: jest.fn(),
  resolveGoogleServicesFile: jest.fn(),
}));
jest.mock('@expo/config/paths', () => ({
  ...jest.requireActual('@expo/config/paths'),
  resolveRelativeEntryPoint: () => 'index',
}));
jest.mock('@expo/config', () => ({
  getNameFromConfig: jest.fn(jest.requireActual('@expo/config').getNameFromConfig),
  getProjectConfigDescriptionWithPaths: jest.fn(),
  getConfig: jest.fn(() => ({
    pkg: {},
    exp: {
      sdkVersion: '45.0.0',
      name: 'my-app',
      slug: 'my-app',
    },
  })),
}));
jest.mock('../../../project/devices', () => ({
  saveDevicesAsync: jest.fn(async () => ({})),
}));

class MockManifestMiddleware extends ManifestMiddleware<any> {
  public _getManifestResponseAsync(_options: ManifestRequestInfo): Promise<Response> {
    throw new Error('Method not implemented.');
  }

  public getParsedHeaders(_req: ServerRequest): ManifestRequestInfo {
    throw new Error('Method not implemented.');
  }
}

const asReq = (req: Partial<ServerRequest>) => req as ServerRequest;
const asRes = (res: MockServerResponse) => res as any as ServerResponse;

describe('checkBrowserRequestAsync', () => {
  const createConstructUrl = () =>
    jest.fn(({ scheme, hostname }) => `${scheme}://${hostname ?? 'localhost'}:8080`);

  it.each(['static', 'server'] as const)(
    'serves the browser template for non-Router apps with %s output',
    async (output) => {
      jest.mocked(getConfig).mockReturnValueOnce({
        pkg: {},
        exp: {
          name: 'test',
          slug: 'test',
          platforms: ['web'],
          web: { bundler: 'metro', output },
        },
      } as ReturnType<typeof getConfig>);
      const middleware = new MockManifestMiddleware('/', {
        constructUrl: createConstructUrl(),
        mode: 'development',
      });
      const res = new MockServerResponse();
      const body = new Response(res.toWeb());
      const next = jest.fn();

      await middleware.checkBrowserRequestAsync(asReq({ url: '/', headers: {} }), asRes(res), next);

      expect(next).not.toHaveBeenCalled();
      expect(await body.text()).toBe('<html />');
    }
  );

  it('handles browser requests when the web bundler is "metro" and no platform is specified', async () => {
    jest.mocked(getPlatformBundlers).mockReturnValueOnce({
      web: 'metro',
      ios: 'metro',
      android: 'metro',
      tvos: 'metro',
      macos: 'metro',
    });

    jest.mocked(getConfig).mockReturnValueOnce({
      pkg: {},
      exp: {
        sdkVersion: '45.0.0',
        name: 'my-app',
        slug: 'my-app',
        platforms: ['ios', 'android', 'web'],
      },
    } as any);

    const middleware = new MockManifestMiddleware('/', {
      constructUrl: createConstructUrl(),
      mode: 'development',
    });

    const req = asReq({ url: 'http://localhost:8080/', headers: {} });
    const res = new MockServerResponse();
    const body = new Response(res.toWeb());

    expect(await middleware.checkBrowserRequestAsync(req, asRes(res), () => {})).toBe(true);

    expect(createTemplateHtmlFromExpoConfigAsync).toHaveBeenCalledWith('/', {
      exp: {
        name: 'my-app',
        sdkVersion: '45.0.0',
        slug: 'my-app',
        platforms: ['ios', 'android', 'web'],
      },
      scripts: [
        // NOTE(EvanBacon): Browsers won't pass the `expo-platform` header so we need to
        // provide the `platform=web` query parameter in order for the multi-platform dev server
        // to return the correct bundle.
        '/index.bundle?platform=web&dev=true&hot=false&lazy=true&transform.engine=hermes&transform.routerRoot=app&unstable_transformProfile=hermes-stable',
      ],
    });

    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/html');
    expect(await body.text()).toBe('<html />');
  });

  it('skips handling browser requests when the web bundler is "webpack"', async () => {
    jest.mocked(getPlatformBundlers).mockReturnValueOnce({
      web: 'webpack',
      ios: 'metro',
      android: 'metro',
      tvos: 'metro',
      macos: 'metro',
    });

    const middleware = new MockManifestMiddleware('/', {
      constructUrl: createConstructUrl(),
      mode: 'development',
    });

    const req = asReq({ url: 'http://localhost:8080/', headers: {} });
    const res = new MockServerResponse();

    expect(await middleware.checkBrowserRequestAsync(req, asRes(res), () => {})).toBe(false);
  });
});

describe('getSingleHtmlTemplateAsync', () => {
  it('enables async routes in the web entry script for single output', async () => {
    const exp = {
      name: 'my-app',
      slug: 'my-app',
      extra: { router: { asyncRoutes: { web: true } } },
    };
    jest.mocked(getConfig).mockReturnValueOnce({
      exp,
      pkg: {},
      rootConfig: { expo: exp },
      staticConfigPath: null,
      dynamicConfigPath: null,
      dynamicConfigObjectType: null,
      hasUnusedStaticConfig: false,
    });
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: () => 'http://localhost:8080',
    });

    await middleware.getSingleHtmlTemplateAsync();

    expect(createTemplateHtmlFromExpoConfigAsync).toHaveBeenLastCalledWith('/', {
      exp,
      scripts: [expect.stringMatching(/[?&]transform\.asyncRoutes=true(?:&|$)/)],
    });
  });
});

describe('_getBundleUrl', () => {
  beforeEach(() => {
    vol.reset();
  });

  afterAll(() => {
    vol.reset();
  });

  const createConstructUrl = () =>
    jest.fn(({ scheme, hostname }) => `${scheme}://${hostname ?? 'localhost'}:8080`);
  it('returns the bundle url with the hostname', () => {
    const constructUrl = createConstructUrl();
    const middleware = new MockManifestMiddleware('/', { constructUrl, mode: 'development' });
    expect(
      middleware._getBundleUrl({
        hostname: 'evanbacon.dev',
        mainModuleName: 'index',
        platform: 'android',
      } as any)
    ).toEqual(
      'http://evanbacon.dev:8080/index.bundle?platform=android&dev=true&hot=false&lazy=true'
    );

    expect(constructUrl).toHaveBeenCalledWith({ hostname: 'evanbacon.dev', scheme: 'http' });
  });
  it('returns the bundle url in production', () => {
    const constructUrl = createConstructUrl();
    const middleware = new MockManifestMiddleware('/', {
      constructUrl,
      mode: 'production',
      minify: true,
    });
    expect(
      middleware._getBundleUrl({
        mainModuleName: 'node_modules/expo/AppEntry',
        platform: 'ios',
      } as any)
    ).toEqual(
      'http://localhost:8080/node_modules/expo/AppEntry.bundle?platform=ios&dev=false&hot=false&lazy=true&minify=true'
    );

    expect(constructUrl).toHaveBeenCalledWith({ hostname: undefined, scheme: 'http' });
  });

  it('returns the bundle url in production with lazy enabled', () => {
    vol.fromJSON(
      {
        'node_modules/@expo/metro-runtime/package.json': '',
      },
      '/'
    );
    const constructUrl = createConstructUrl();
    const middleware = new MockManifestMiddleware('/', {
      constructUrl,
      mode: 'production',
      minify: true,
    });
    expect(
      middleware._getBundleUrl({
        mainModuleName: 'node_modules/expo/AppEntry',
        platform: 'ios',
      } as any)
    ).toEqual(
      'http://localhost:8080/node_modules/expo/AppEntry.bundle?platform=ios&dev=false&hot=false&lazy=true&minify=true'
    );

    expect(constructUrl).toHaveBeenCalledWith({ hostname: undefined, scheme: 'http' });
  });
});

describe('_resolveProjectSettingsAsync', () => {
  it(`returns the project settings for Metro dev servers`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: jest.fn(() => 'http://fake.mock'),
      mode: 'development',
    });

    jest.mocked(getConfig).mockClear();
    jest.mocked(resolveManifestAssets).mockClear();

    middleware._getBundleUrl = jest.fn(() => 'http://fake.mock/index.bundle');

    const hostname = 'localhost';

    await expect(
      middleware._resolveProjectSettingsAsync({ hostname, platform: 'android' } as any)
    ).resolves.toEqual({
      bundleUrl: 'http://fake.mock/index.bundle',
      exp: { name: 'my-app', sdkVersion: '45.0.0', slug: 'my-app' },
      expoGoConfig: {
        debuggerHost: 'http://fake.mock',
        developer: { projectRoot: '/', tool: 'expo-cli' },
        mainModuleName: 'index',
        packagerOpts: { dev: true },
      },
      hostUri: 'http://fake.mock',
    });

    // Limit this to a single call since it can get expensive.
    expect(getConfig).toHaveBeenCalledTimes(1);
  });
  it(`returns relative bundle and asset URLs for forwarded requests`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: jest.fn(() => 'http://fake.mock'),
      mode: 'development',
    });

    jest.mocked(getConfig).mockClear();
    jest.mocked(resolveManifestAssets).mockClear();

    middleware._getBundleUrl = jest.fn(
      () => 'http://fake.mock/index.bundle?platform=android&dev=true&hot=false&lazy=true#debug'
    );

    const settings = await middleware._resolveProjectSettingsAsync({
      hostname: 'localhost',
      platform: 'android',
      forwarded: { authority: 'proxy.test:4443', protocol: 'https', viaForwardedHeader: true },
    } as any);

    expect(settings.bundleUrl).toBe(
      'index.bundle?platform=android&dev=true&hot=false&lazy=true#debug'
    );

    const resolver = jest.mocked(resolveManifestAssets).mock.calls?.[0]?.[1].resolver;
    await expect(resolver?.('./assets/icon.png')).resolves.toBe('assets/assets/icon.png');
  });
  it(`returns absolute bundle and asset URLs when only a proxy added forwarding headers`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: jest.fn(() => 'http://fake.mock'),
      mode: 'development',
    });

    jest.mocked(getConfig).mockClear();
    jest.mocked(resolveManifestAssets).mockClear();

    middleware._getBundleUrl = jest.fn(
      () => 'http://fake.mock/index.bundle?platform=android&dev=true'
    );

    const settings = await middleware._resolveProjectSettingsAsync({
      hostname: 'localhost',
      platform: 'android',
      forwarded: { authority: 'proxy.test:4443', protocol: 'https', viaForwardedHeader: false },
    } as any);

    // The client didn't report the authority itself, so it may not resolve relative URLs.
    expect(settings.bundleUrl).toBe('http://fake.mock/index.bundle?platform=android&dev=true');
    expect(settings.hostUri).toBe('proxy.test:4443');

    const resolver = jest.mocked(resolveManifestAssets).mock.calls?.[0]?.[1].resolver;
    await expect(resolver?.('./assets/icon.png')).resolves.toBe(
      'http://fake.mock/assets/assets/icon.png'
    );
  });
  it(`returns the forwarded authority as hostUri and debuggerHost`, async () => {
    const constructUrl = jest.fn(() => 'http://fake.mock');
    const middleware = new MockManifestMiddleware('/', { constructUrl, mode: 'development' });

    middleware._getBundleUrl = jest.fn(() => 'http://fake.mock/index.bundle');

    const settings = await middleware._resolveProjectSettingsAsync({
      hostname: 'localhost',
      platform: 'android',
      forwarded: { authority: 'proxy.test:4443', protocol: 'https' },
    } as any);

    expect(settings.hostUri).toBe('proxy.test:4443');
    expect(settings.expoGoConfig.debuggerHost).toBe('proxy.test:4443');
  });
  it(`falls back to the dev server address when only the protocol was forwarded`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: jest.fn(() => 'fake.mock:8081'),
      mode: 'development',
    });

    middleware._getBundleUrl = jest.fn(() => 'https://fake.mock:8081/index.bundle');

    const settings = await middleware._resolveProjectSettingsAsync({
      hostname: 'localhost',
      platform: 'android',
      protocol: 'https',
      forwarded: { authority: undefined, protocol: 'https', viaForwardedHeader: false },
    });

    expect(settings.hostUri).toBe('fake.mock:8081');
    expect(settings.expoGoConfig.debuggerHost).toBe('fake.mock:8081');
    // The bundle URL stays absolute, since no forwarded authority was reported.
    expect(settings.bundleUrl).toBe('https://fake.mock:8081/index.bundle');
  });
  it(`normalizes relative asset paths`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: jest.fn(() => 'http://fake.mock'),
      mode: 'development',
    });

    jest.mocked(resolveManifestAssets).mockClear();
    middleware._getBundleUrl = jest.fn(() => 'http://fake.mock/index.bundle');

    await middleware._resolveProjectSettingsAsync({
      hostname: 'localhost',
      platform: 'android',
      forwarded: { authority: 'proxy.test', viaForwardedHeader: true },
    } as any);

    const resolver = jest.mocked(resolveManifestAssets).mock.calls?.[0]?.[1].resolver;
    await expect(resolver?.('assets/icon.png')).resolves.toBe('assets/assets/icon.png');
    await expect(resolver?.('./assets/icon.png')).resolves.toBe('assets/assets/icon.png');
    await expect(resolver?.('assets\\icon.png')).resolves.toBe('assets/assets/icon.png');
    await expect(resolver?.('./nested/../assets/icon.png')).resolves.toBe('assets/assets/icon.png');
  });
  it(`normalizes absolute asset URLs the same way`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: jest.fn(() => 'http://fake.mock'),
      mode: 'development',
    });

    jest.mocked(resolveManifestAssets).mockClear();
    middleware._getBundleUrl = jest.fn(() => 'http://fake.mock/index.bundle');

    await middleware._resolveProjectSettingsAsync({
      hostname: 'localhost',
      platform: 'android',
    } as any);

    const resolver = jest.mocked(resolveManifestAssets).mock.calls?.[0]?.[1].resolver;
    await expect(resolver?.('./assets/icon.png')).resolves.toBe(
      'http://fake.mock/assets/assets/icon.png'
    );
  });
  it(`returns the project settings for Webpack dev servers`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      isNativeWebpack: true,
      constructUrl: jest.fn(() => 'http://fake.mock'),
      mode: 'production',
    });

    jest.mocked(getConfig).mockClear();

    middleware._getBundleUrl = jest.fn(() => 'http://fake.mock/index.bundle');

    const hostname = 'localhost';

    await expect(
      middleware._resolveProjectSettingsAsync({ hostname, platform: 'ios' } as any)
    ).resolves.toEqual({
      bundleUrl: 'http://fake.mock/index.bundle',
      exp: { name: 'my-app', sdkVersion: '45.0.0', slug: 'my-app' },
      expoGoConfig: {
        debuggerHost: 'http://fake.mock',
        developer: { projectRoot: '/', tool: 'expo-cli' },
        mainModuleName: 'index',
        packagerOpts: { dev: false },
      },
      hostUri: 'http://fake.mock',
    });

    // Limit this to a single call since it can get expensive.
    expect(getConfig).toHaveBeenCalledTimes(1);
  });
  it(`returns absolute asset URLs relative to the server root for Webpack dev servers`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      isNativeWebpack: true,
      constructUrl: jest.fn(() => 'http://fake.mock:8081'),
      mode: 'development',
    });

    jest.mocked(resolveManifestAssets).mockClear();
    middleware._getBundleUrl = jest.fn(
      () => 'http://fake.mock:8081/node_modules/expo/AppEntry.bundle?platform=ios&dev=true'
    );

    await middleware._resolveProjectSettingsAsync({
      hostname: 'localhost',
      platform: 'ios',
    } as any);

    const resolver = jest.mocked(resolveManifestAssets).mock.calls?.[0]?.[1].resolver;
    await expect(resolver?.('assets/icon.png')).resolves.toBe(
      'http://fake.mock:8081/assets/icon.png'
    );
    await expect(resolver?.('./assets/icon.png')).resolves.toBe(
      'http://fake.mock:8081/assets/icon.png'
    );
    await expect(resolver?.('assets\\icon.png')).resolves.toBe(
      'http://fake.mock:8081/assets/icon.png'
    );
    await expect(resolver?.('./nested/../assets/icon.png')).resolves.toBe(
      'http://fake.mock:8081/assets/icon.png'
    );
  });
});

describe('getHandler', () => {
  it(`resolves successfully`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: jest.fn(() => 'http://fake.mock'),
    });
    middleware.getParsedHeaders = jest.fn(() => ({ platform: 'ios' }));
    middleware._getManifestResponseAsync = jest.fn(
      async () =>
        new Response('body', {
          status: 201,
          statusText: 'Created',
          headers: { header: 'value' },
        })
    );

    const handleAsync = middleware.getHandler();

    const next = jest.fn();

    const req = asReq({
      url: '/',
      headers: {
        'expo-dev-client-id': 'client-id',
      },
    });
    const res = new MockServerResponse();
    const chunks: Buffer[] = [];
    res.on('data', (chunk) => chunks.push(chunk));
    await handleAsync(req, asRes(res), next);

    // Ensure that devices are stored successfully.
    expect(ProjectDevices.saveDevicesAsync).toHaveBeenCalledWith('/', 'client-id');

    // Internals are invoked.
    expect(middleware._getManifestResponseAsync).toHaveBeenCalled();

    // Generally tests that the server I/O works as expected so we don't need to test this in subclasses.
    expect(res.statusCode).toEqual(201);
    expect(res.statusMessage).toEqual('Created');
    expect(res.setHeader).toHaveBeenCalledWith('header', 'value');
    expect(Buffer.concat(chunks).toString()).toEqual('body');
    expect(next).not.toHaveBeenCalled();
  });

  it(`does not report an error when the response closes while the manifest resolves`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: jest.fn(() => 'http://fake.mock'),
    });
    middleware.getParsedHeaders = jest.fn(() => ({ platform: 'ios' }));
    const res = new MockServerResponse();
    middleware._getManifestResponseAsync = jest.fn(async () => {
      res.destroy();
      return new Response('body');
    });

    const handleAsync = middleware.getHandler();
    const next = jest.fn();
    const req = asReq({ url: '/', headers: {} });

    await handleAsync(req, asRes(res), next);

    expect(Log.exception).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it(`returns error info in the response`, async () => {
    const middleware = new MockManifestMiddleware('/', {
      constructUrl: jest.fn(() => 'http://fake.mock'),
    });
    middleware.getParsedHeaders = jest.fn(() => ({ platform: 'ios' }));
    middleware._getManifestResponseAsync = jest.fn(async () => {
      throw new Error('demo');
    });

    const handleAsync = middleware.getHandler();

    const next = jest.fn();

    const req = asReq({
      url: '/',
      headers: {
        'expo-dev-client-id': 'client-id',
      },
    });

    const res = new MockServerResponse();
    await handleAsync(req, asRes(res), next);

    // Ensure that devices are stored successfully.
    expect(ProjectDevices.saveDevicesAsync).toHaveBeenCalledWith('/', 'client-id');

    // Internals are invoked.
    expect(middleware._getManifestResponseAsync).toHaveBeenCalled();

    // Generally tests that the server I/O works as expected so we don't need to test this in subclasses.
    expect(res.statusCode).toEqual(500);

    expect(next).not.toHaveBeenCalled();
    // Ensure the user sees the error in the terminal.
    expect(Log.exception).toHaveBeenCalled();
  });
});
