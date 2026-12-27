import type { MiddlewareMatcher } from 'expo-server';
import { createRequestHandler } from 'expo-server/adapter/http';
import { ImmutableRequest } from 'expo-server/private';

import { CommandError } from '../../../../utils/errors';
import { DirectBundleCacheDisposedError } from '../DirectBundleCache';
import { createRouteHandlerMiddleware } from '../createServerRouteMiddleware';
import { runWithDevServerShutdownSignal } from '../devServerShutdown';
import { fetchManifest } from '../fetchRouterManifest';
import { getErrorOverlayHtmlAsync } from '../metroErrorInterface';
import { warnInvalidMiddlewareMatcherSettings, warnInvalidWebOutput } from '../router';

jest.mock('expo-server/adapter/http', () => ({ createRequestHandler: jest.fn() }));
jest.mock('resolve-from', () => ({ silent: jest.fn(() => '/expo-router') }));
jest.mock('../fetchRouterManifest', () => ({ fetchManifest: jest.fn() }));
jest.mock('../metroErrorInterface', () => ({
  getErrorOverlayHtmlAsync: jest.fn(async () => '<html>overlay</html>'),
}));
jest.mock('../router', () => ({
  ...jest.requireActual('../router'),
  warnInvalidWebOutput: jest.fn(),
}));

describe(createRouteHandlerMiddleware, () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([
    { output: 'static', expectedRequest: undefined },
    { output: 'server', expectedRequest: ImmutableRequest },
    { output: 'single', expectedRequest: undefined },
  ])(
    'passes the request to the renderer for $output output',
    async ({ output, expectedRequest }) => {
      const getStaticPageAsync = jest.fn(async () => ({ content: '<html />' }));
      createRouteHandlerMiddleware('/', {
        appDir: '/app',
        routerRoot: 'app',
        getStaticPageAsync,
        bundleApiRoute: jest.fn(),
        executeLoaderAsync: jest.fn(),
        config: {
          exp: {
            name: 'test',
            slug: 'test',
            web: { output },
          },
          pkg: {},
          rootConfig: {},
          staticConfigPath: null,
          dynamicConfigPath: null,
        },
        headers: {},
      } as unknown as Parameters<typeof createRouteHandlerMiddleware>[1]);

      const handlers = jest.mocked(createRequestHandler).mock.calls[0]![1]!;
      const request = new Request('http://localhost:8081/posts/123');
      await handlers.getHtml!(request, {
        file: 'posts/[postId].tsx',
        page: '/posts/[postId]',
        namedRegex: /^\/posts\/([^/]+?)\/?$/,
        routeKeys: { postId: 'postId' },
      });

      expect(getStaticPageAsync).toHaveBeenCalledWith(
        'http://localhost:8081/posts/123',
        expect.any(Object),
        expectedRequest ? expect.any(expectedRequest) : undefined
      );
    }
  );

  it('destroys the response without calling outer next on shutdown errors, with or without cause', async () => {
    const shutdownController = new AbortController();
    const requestEntered = Promise.withResolvers<void>();
    const releaseRequest = Promise.withResolvers<void>();

    jest.mocked(createRequestHandler).mockReturnValueOnce((async (
      _req: any,
      _res: any,
      next: (err?: unknown) => void
    ) => {
      requestEntered.resolve();
      await releaseRequest.promise;
      // Forward a plain error with NO cause to verify the AsyncLocalStorage shutdown signal path
      next(new Error('replaced without cause'));
    }) as any);

    const middleware = createRouteHandlerMiddleware('/', {
      appDir: '/app',
      routerRoot: 'app',
      getStaticPageAsync: jest.fn(),
      bundleApiRoute: jest.fn(),
      executeLoaderAsync: jest.fn(),
      config: {
        exp: {
          name: 'test',
          slug: 'test',
          web: { output: 'server' },
        },
        pkg: {},
        rootConfig: {},
        staticConfigPath: null,
        dynamicConfigPath: null,
      },
      headers: {},
    } as unknown as Parameters<typeof createRouteHandlerMiddleware>[1]);

    const openRes = {
      writableEnded: false,
      destroyed: false,
      destroy: jest.fn(),
    };
    const outerNext = jest.fn();
    const inFlight = runWithDevServerShutdownSignal(shutdownController.signal, () =>
      middleware({} as any, openRes as any, outerNext)
    );
    await requestEntered.promise;
    shutdownController.abort();
    releaseRequest.resolve();
    await inFlight;

    expect(openRes.destroy).toHaveBeenCalledTimes(1);
    expect(outerNext).not.toHaveBeenCalled();
    expect(getErrorOverlayHtmlAsync).not.toHaveBeenCalled();
  });

  it('intercepts cause-wrapped DirectBundleCacheDisposedError in next() without calling outer next', async () => {
    const wrappedError = new CommandError('API_ROUTE', 'failed', {
      cause: new DirectBundleCacheDisposedError(),
    });
    jest.mocked(createRequestHandler).mockReturnValueOnce(((_req: any, _res: any, next: any) => {
      next(wrappedError);
    }) as any);

    const middleware = createRouteHandlerMiddleware('/', {
      appDir: '/app',
      routerRoot: 'app',
      getStaticPageAsync: jest.fn(),
      bundleApiRoute: jest.fn(),
      executeLoaderAsync: jest.fn(),
      config: {
        exp: { name: 'test', slug: 'test', web: { output: 'server' } },
        pkg: {},
        rootConfig: {},
        staticConfigPath: null,
        dynamicConfigPath: null,
      },
      headers: {},
    } as unknown as Parameters<typeof createRouteHandlerMiddleware>[1]);

    const openRes = {
      writableEnded: false,
      destroyed: false,
      destroy: jest.fn(),
    };
    const outerNext = jest.fn();
    await middleware({} as any, openRes as any, outerNext);
    expect(openRes.destroy).toHaveBeenCalledTimes(1);
    expect(outerNext).not.toHaveBeenCalled();
    expect(getErrorOverlayHtmlAsync).not.toHaveBeenCalled();
  });
});

describe(warnInvalidMiddlewareMatcherSettings, () => {
  const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

  afterEach(async () => {
    jest.clearAllMocks();
  });

  describe('methods', () => {
    it('logs if methods is not an array', () => {
      const matcher = {
        methods: {},
      } as unknown as MiddlewareMatcher;
      warnInvalidMiddlewareMatcherSettings(matcher);

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Middleware matcher methods must be an array of valid HTTP methods.'
        )
      );
    });

    it('logs for invalid methods', () => {
      const matcher = {
        methods: ['GET', 'INVALID', 'POST'],
      };
      warnInvalidMiddlewareMatcherSettings(matcher);

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Invalid middleware HTTP method: INVALID.')
      );
    });
  });

  describe('patterns', () => {
    it('logs if patterns are not a string or regex', () => {
      const matcher = {
        patterns: [1, null, undefined, {}, []],
      } as unknown as MiddlewareMatcher;
      warnInvalidMiddlewareMatcherSettings(matcher);

      expect(consoleErrorSpy).toHaveBeenCalledTimes(5);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Middleware matcher patterns must be strings or regular expressions.'
        )
      );
    });

    it('logs if string pattern do not begin with /', () => {
      const matcher = {
        patterns: ['api'],
      };
      warnInvalidMiddlewareMatcherSettings(matcher);

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining(`String patterns in middleware matcher must start with '/'`)
      );
    });
  });
});

describe(createRouteHandlerMiddleware, () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['static', '_expo/loaders/index.js'],
    ['server', '_expo/loaders/index.js'],
    ['single', undefined],
    [undefined, undefined],
  ] as const)(
    'only exposes data loaders for static and server output (output: %s)',
    async (output, expectedLoader) => {
      jest.mocked(fetchManifest).mockResolvedValue({
        htmlRoutes: [{ file: 'index.tsx', page: '/index', namedRegex: /^\/$/, routeKeys: {} }],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
      });

      createRouteHandlerMiddleware('/', {
        appDir: '/app',
        routerRoot: 'app',
        config: {
          exp: { name: 'test', slug: 'test', web: { output } },
          pkg: {},
          rootConfig: { expo: { name: 'test', slug: 'test' } },
          staticConfigPath: null,
          dynamicConfigPath: null,
          dynamicConfigObjectType: null,
          hasUnusedStaticConfig: false,
        },
        headers: {},
        getStaticPageAsync: async () => ({ content: '' }),
        bundleApiRoute: async () => null,
        executeLoaderAsync: async () => undefined,
        // RSC installs the route middleware even for single-page output.
        rsc: {
          path: '/_flight',
          handler: {
            GET: async () => new Response(),
            POST: async () => new Response(),
          },
        },
      });

      const hooks = jest.mocked(createRequestHandler).mock.calls[0]![1]!;
      const manifest = await hooks.getRoutesManifest!();
      expect(manifest?.htmlRoutes[0]?.loader).toBe(expectedLoader);
    }
  );

  it.each([
    { apiRoutes: undefined, hasRoutes: true, shouldWarn: true },
    { apiRoutes: false, hasRoutes: true, shouldWarn: true },
    { apiRoutes: true, hasRoutes: true, shouldWarn: false },
    { apiRoutes: false, hasRoutes: false, shouldWarn: false },
  ])('warns about disabled static API routes: %j', async ({ apiRoutes, hasRoutes, shouldWarn }) => {
    jest.mocked(fetchManifest).mockResolvedValue({
      htmlRoutes: [],
      apiRoutes: hasRoutes
        ? [{ file: 'hello+api.ts', page: '/hello', namedRegex: /^\/hello$/, routeKeys: {} }]
        : [],
      notFoundRoutes: [],
      redirects: [],
      rewrites: [],
    });
    createRouteHandlerMiddleware('/', {
      appDir: '/app',
      routerRoot: 'app',
      config: {
        exp: {
          name: 'test',
          slug: 'test',
          web: { output: 'static' },
          extra: { router: { apiRoutes } },
        },
        pkg: {},
        rootConfig: { expo: { name: 'test', slug: 'test' } },
        staticConfigPath: null,
        dynamicConfigPath: null,
        dynamicConfigObjectType: null,
        hasUnusedStaticConfig: false,
      },
      headers: {},
      getStaticPageAsync: async () => ({ content: '' }),
      bundleApiRoute: async () => null,
      executeLoaderAsync: async () => undefined,
    });

    const hooks = jest.mocked(createRequestHandler).mock.calls[0]![1]!;
    const manifest = await hooks.getRoutesManifest!();
    expect(warnInvalidWebOutput).toHaveBeenCalledTimes(shouldWarn ? 1 : 0);
    expect(manifest?.apiRoutes).toHaveLength(apiRoutes && hasRoutes ? 1 : 0);
  });

  it('keeps the RSC endpoint when API routes are disabled', async () => {
    jest.mocked(fetchManifest).mockResolvedValue({
      htmlRoutes: [],
      apiRoutes: [{ file: 'hello+api.ts', page: '/hello', namedRegex: /^\/hello$/, routeKeys: {} }],
      notFoundRoutes: [],
      redirects: [],
      rewrites: [],
    });
    const rscHandler = { GET: async () => new Response(), POST: async () => new Response() };
    createRouteHandlerMiddleware('/', {
      appDir: '/app',
      routerRoot: 'app',
      config: {
        exp: {
          name: 'test',
          slug: 'test',
          web: { output: 'server' },
          extra: { router: { apiRoutes: false } },
          experiments: { reactServerFunctions: true },
        },
        pkg: {},
        rootConfig: { expo: { name: 'test', slug: 'test' } },
        staticConfigPath: null,
        dynamicConfigPath: null,
        dynamicConfigObjectType: null,
        hasUnusedStaticConfig: false,
      },
      headers: {},
      getStaticPageAsync: async () => ({ content: '' }),
      bundleApiRoute: async () => null,
      executeLoaderAsync: async () => undefined,
      rsc: { path: '/_flight', handler: rscHandler },
    });

    const hooks = jest.mocked(createRequestHandler).mock.calls[0]![1]!;
    const manifest = await hooks.getRoutesManifest!();
    expect(manifest?.apiRoutes.map((route) => route.page)).toEqual(['/_flight/[...rsc]']);
    expect(await hooks.getApiRoute!(manifest!.apiRoutes[0]!)).toBe(rscHandler);
  });
});
