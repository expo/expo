import type { Manifest } from '../../manifest';
import { createEnvironment } from '../environment/common';
import { createRequestHandler, type RequestHandlerInput } from '../abstract';

describe(createRequestHandler, () => {
  it('checks origins before loading application code and supports the checkOrigin modes', async () => {
    const input: RequestHandlerInput = {
      getRoutesManifest: jest.fn(async () => ({
        htmlRoutes: [], apiRoutes: [], notFoundRoutes: [], redirects: [], rewrites: [],
      })),
      getHtml: jest.fn(),
      getApiRoute: jest.fn(),
      getMiddleware: jest.fn(),
      getLoaderData: jest.fn(),
    };
    const request = new Request('https://app.example/login', {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'content-type': 'text/plain' },
    });

    const onError = jest.fn();
    const onResponse = jest.fn();
    const response = await createRequestHandler({
      ...input,
      beforeErrorResponse(init, route) {
        onError(route);
        return init;
      },
      beforeResponse(init, route) {
        onResponse(route);
        return init;
      },
    })(request);
    expect(response.status).toBe(403);
    expect(response.headers.get('content-type')).toBe('text/plain');
    expect(await response.text()).toBe(
      'This request was blocked because it came from a different origin.'
    );
    expect(onError).toHaveBeenCalledWith({ type: null });
    expect(onResponse).toHaveBeenCalledWith({ type: null });
    expect(input.getRoutesManifest).toHaveBeenCalledTimes(1);
    expect(input.getMiddleware).not.toHaveBeenCalled();
    expect(input.getApiRoute).not.toHaveBeenCalled();
    expect((await createRequestHandler({ ...input, checkOrigin: false })(request)).status).toBe(404);
    expect((await createRequestHandler({ ...input, checkOrigin: 'sec-only' })(request)).status).toBe(404);

    const crossSite = new Request(request, { headers: { 'sec-fetch-site': 'cross-site' } });
    expect((await createRequestHandler({ ...input, checkOrigin: 'sec-only' })(crossSite)).status).toBe(403);
  });

  it('uses Fetch Metadata only in development environments', async () => {
    const environment = createEnvironment({
      isDevelopment: true,
      readText: jest.fn(),
      readJson: async () => ({ htmlRoutes: [], apiRoutes: [], notFoundRoutes: [] }),
      loadModule: jest.fn(),
    });
    const request = new Request('http://localhost/login', {
      method: 'POST', headers: { origin: 'https://proxy.example', 'content-type': 'text/plain' },
    });
    const handler = createRequestHandler(environment);
    expect((await handler(request)).status).toBe(404);
    const crossSite = new Request(request, { headers: { 'sec-fetch-site': 'cross-site' } });
    expect((await handler(crossSite)).status).toBe(403);
    expect((await createRequestHandler({ ...environment, checkOrigin: false })(crossSite)).status).toBe(404);
  });

  it('uses the manifest origin for requests behind a proxy', async () => {
    const handler = createRequestHandler({
      getRoutesManifest: async () => ({
        origin: 'https://app.example',
        htmlRoutes: [], apiRoutes: [], notFoundRoutes: [], redirects: [], rewrites: [],
      }),
      getHtml: jest.fn(), getApiRoute: jest.fn(), getMiddleware: jest.fn(), getLoaderData: jest.fn(),
    });
    const response = await handler(new Request('http://app.example/login', {
      method: 'POST',
      headers: { origin: 'https://app.example', 'content-type': 'text/plain' },
    }));
    expect(response.status).toBe(404);
  });

  it('returns streamed HTML responses for matched routes', async () => {
    const manifest: Manifest = {
      htmlRoutes: [
        {
          file: 'index',
          page: '/',
          namedRegex: /^\/$/,
          routeKeys: {},
        },
      ],
      apiRoutes: [],
      notFoundRoutes: [],
      redirects: [],
      rewrites: [],
    };

    const handler = createRequestHandler({
      getRoutesManifest: jest.fn(async () => manifest),
      getHtml: jest.fn(async () => createHtmlStream('<html>streamed</html>')),
      getApiRoute: jest.fn(),
      getMiddleware: jest.fn(),
      getLoaderData: jest.fn(),
    });

    const response = await handler(new Request('http://localhost/'));

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html');
    expect(await response.text()).toBe('<html>streamed</html>');
  });

  it('returns streamed 404 HTML responses for matched not-found routes', async () => {
    const manifest: Manifest = {
      htmlRoutes: [],
      apiRoutes: [],
      notFoundRoutes: [
        {
          file: 'not-found',
          page: '/404',
          namedRegex: /^\/.*$/,
          routeKeys: {},
        },
      ],
      redirects: [],
      rewrites: [],
    };

    const handler = createRequestHandler({
      getRoutesManifest: jest.fn(async () => manifest),
      getHtml: jest.fn(async () => createHtmlStream('<html>missing</html>')),
      getApiRoute: jest.fn(),
      getMiddleware: jest.fn(),
      getLoaderData: jest.fn(),
    });

    const response = await handler(new Request('http://localhost/missing'));

    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Type')).toBe('text/html');
    expect(await response.text()).toBe('<html>missing</html>');
  });

  it('applies custom headers from manifest', async () => {
    const manifest: Manifest = {
      htmlRoutes: [
        {
          file: 'index',
          page: '/',
          namedRegex: /^\/$/,
          routeKeys: {},
        },
      ],
      apiRoutes: [],
      notFoundRoutes: [],
      redirects: [],
      rewrites: [],
      headers: {
        'X-Powered-By': 'expo-server',
        'Set-Cookie': ['hello=world', 'foo=bar'],
        'Content-Type': 'application/pdf',
      },
    };

    const handler = createRequestHandler({
      getRoutesManifest: jest.fn(async () => manifest),
      getHtml: jest.fn(async () => '<html></html>'),
      getApiRoute: jest.fn(),
      getMiddleware: jest.fn(),
      getLoaderData: jest.fn(),
    });

    const request = new Request('http://localhost/');
    const response = await handler(request);

    // Check that existing Content-Type header is not overridden (HTML routes set text/html)
    expect(response.headers.get('Content-Type')).toBe('text/html');

    // Check single-value custom header
    expect(response.headers.get('X-Powered-By')).toBe('expo-server');

    // Check array-value custom headers
    expect(response.headers.get('Set-Cookie')).toBe('hello=world, foo=bar');
  });

  it('does not mutate the API route response when applying headers', async () => {
    const manifest: Manifest = {
      htmlRoutes: [],
      apiRoutes: [{ file: 'api.js', page: '/api', namedRegex: /^\/api\/?$/, routeKeys: {} }],
      notFoundRoutes: [],
      redirects: [],
      rewrites: [],
      headers: { 'X-Global': 'global' },
    };
    const apiResponse = new Response('{}', {
      headers: { 'Content-Type': 'application/json' },
    });

    const handler = createRequestHandler({
      getRoutesManifest: jest.fn(async () => manifest),
      getHtml: jest.fn(),
      getApiRoute: jest.fn(async () => ({ GET: async () => apiResponse })),
      getMiddleware: jest.fn(),
      getLoaderData: jest.fn(),
    });

    const response = await handler(new Request('http://localhost/api'));

    expect(response.headers.get('X-Global')).toBe('global');
    expect(apiResponse.headers.get('X-Global')).toBeNull();
  });

  it.each([
    ['GET', ['/[...missing]'], '/hello', '/hello', '/hello'],
    ['HEAD', ['/[...missing]'], '/hello', '/hello', '/hello'],
    ['GET', ['/[slug]'], '/hello', '/hello', '/hello'],
    ['GET', ['/(app)/[...missing]'], '/(api)/hello', '/hello', '/(api)/hello'],
    ['GET', ['/blog/[...rest]'], '/blog/[id]', '/blog/1', '/blog/[id]'],
    ['GET', ['/[a]/[b]'], '/foo/[...rest]', '/foo/bar', '/foo/[...rest]'],
    ['GET', ['/[a]/[b]', '/foo/[b]'], '/foo/[c]', '/foo/bar', '/foo/[b].html'],
    ['GET', ['/hello'], '/hello', '/hello', '/hello.html'],
    ['GET', ['/[id]'], '/[slug]', '/hello', '/[id].html'],
    ['GET', ['/hello'], '/[slug]', '/hello', '/hello.html'],
    ['GET', ['/[slug]'], '/[...rest]', '/hello', '/[slug].html'],
    ['GET', ['/blog/[id]'], '/[...rest]', '/blog/1', '/blog/[id].html'],
    ['GET', ['/api/[...rest]'], '/api', '/api', '/api'],
    ['GET', ['/api'], '/api/[...rest]', '/api', '/api.html'],
    ['GET', ['/api/[...rest]'], '/api/index', '/api', '/api/index'],
    ['GET', ['/[...missing]'], '/index', '/', '/index'],
    ['GET', ['/index'], '/[...rest]', '/', '/index.html'],
    ['GET', ['/api/index'], '/api', '/api', '/api/index.html'],
  ])('%s %j vs API route %s on %s serves %s', async (method, pages, api, path, served) => {
    const route = (page: string, file: string) => {
      const pattern = page
        .replace(/\/index$/, '')
        .split('/')
        .filter((segment) => segment && !/^\(.*\)$/.test(segment))
        .map((segment) =>
          segment.startsWith('[...')
            ? '(?:/.+?)?'
            : segment.startsWith('[')
              ? '/[^/]+?'
              : `/${segment}`
        )
        .join('');
      return { file, page, namedRegex: new RegExp(`^${pattern}/?$`), routeKeys: {} };
    };
    const handler = createRequestHandler({
      getRoutesManifest: jest.fn(async () => ({
        htmlRoutes: pages.map((page) => route(page, `${page}.html`)),
        apiRoutes: [route(api, api)],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
      })),
      getHtml: jest.fn(async (_request, { file }) => file),
      getApiRoute: jest.fn(async ({ file }) => ({
        GET: async () => new Response(file),
        HEAD: async () => new Response(null, { headers: { 'X-Route': file } }),
      })),
      getMiddleware: jest.fn(),
      getLoaderData: jest.fn(),
    });

    const response = await handler(new Request(`http://localhost${path}`, { method }));

    expect(response.status).toBe(200);
    const body = method === 'HEAD' ? response.headers.get('X-Route') : await response.text();
    expect(body).toBe(served);
  });

  describe('loader requests', () => {
    it('returns loader data as JSON for a route with loader', async () => {
      const manifest: Manifest = {
        htmlRoutes: [
          {
            file: 'index.js',
            page: '/',
            namedRegex: /^\/(?:index)?\/?$/,
            routeKeys: {},
          },
          {
            file: 'second.js',
            page: '/second',
            namedRegex: /^\/second\/?$/,
            routeKeys: {},
            loader: '_expo/loaders/second.js',
          },
        ],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
      };

      const loaderData = { message: 'Hello from loader', count: 42 };
      const getLoaderData = jest.fn(async (request: Request) => Response.json(loaderData));

      const handler = createRequestHandler({
        getRoutesManifest: jest.fn(async () => manifest),
        getHtml: jest.fn(async () => '<html></html>'),
        getApiRoute: jest.fn(),
        getMiddleware: jest.fn(),
        getLoaderData,
      });

      const request = new Request('http://localhost/_expo/loaders/second');
      const response = await handler(request);

      const [loaderRequest] = getLoaderData.mock.calls[0]!;
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('application/json');
      expect(await response.json()).toEqual(loaderData);
      expect(new URL(loaderRequest.url).pathname).toBe('/second');
    });

    it('skips API route matching for a loader request', async () => {
      const apiRegex = /^\/second\/?$/;
      const testApiRoute = jest.spyOn(apiRegex, 'test');
      const handler = createRequestHandler({
        getRoutesManifest: jest.fn(async () => ({
          htmlRoutes: [
            {
              file: 'second.js',
              page: '/second',
              namedRegex: /^\/second\/?$/,
              routeKeys: {},
              loader: '_expo/loaders/second.js',
            },
          ],
          apiRoutes: [{ file: 'second+api.js', page: '/second', namedRegex: apiRegex, routeKeys: {} }],
          notFoundRoutes: [],
          redirects: [],
          rewrites: [],
        })),
        getHtml: jest.fn(),
        getApiRoute: jest.fn(),
        getMiddleware: jest.fn(),
        getLoaderData: jest.fn(async () => Response.json({})),
      });

      const response = await handler(new Request('http://localhost/_expo/loaders/second'));

      expect(response.status).toBe(200);
      expect(testApiRoute).not.toHaveBeenCalled();
    });

    describe('Cache-Control resolution', () => {
      const secondRoute = {
        file: 'second.js',
        page: '/second',
        namedRegex: /^\/second\/?$/,
        routeKeys: {},
        loader: '_expo/loaders/second.js',
      };

      function createLoaderHandler(
        manifest: Partial<Manifest>,
        getLoaderData: () => Promise<Response>
      ) {
        return createRequestHandler({
          getRoutesManifest: jest.fn(async () => ({
            htmlRoutes: [secondRoute],
            apiRoutes: [],
            notFoundRoutes: [],
            redirects: [],
            rewrites: [],
            ...manifest,
          })),
          getHtml: jest.fn(),
          getApiRoute: jest.fn(),
          getMiddleware: jest.fn(),
          getLoaderData: jest.fn(getLoaderData),
        });
      }

      it('applies global Cache-Control headers to a headerless loader response', async () => {
        const handler = createLoaderHandler(
          { headers: { 'Cache-Control': 'public, max-age=30' } },
          async () => Response.json({})
        );

        const response = await handler(new Request('http://localhost/_expo/loaders/second'));

        expect(response.headers.get('Cache-Control')).toBe('public, max-age=30');
      });

      it('prefers a loader-path rule over global headers', async () => {
        const handler = createLoaderHandler(
          {
            headers: { 'Cache-Control': 'public, max-age=30' },
            pageHeaders: [
              { namedRegex: /^\/_expo\/loaders\/.+$/, headers: { 'Cache-Control': 'no-store' } },
            ],
          },
          async () => Response.json({})
        );

        const response = await handler(new Request('http://localhost/_expo/loaders/second'));

        expect(response.headers.get('Cache-Control')).toBe('no-store');
      });

      it('prefers a loader-declared header over a loader-path rule', async () => {
        const handler = createLoaderHandler(
          {
            pageHeaders: [
              { namedRegex: /^\/_expo\/loaders\/.+$/, headers: { 'Cache-Control': 'no-store' } },
            ],
          },
          async () => Response.json({}, { headers: { 'Cache-Control': 'no-cache, private' } })
        );

        const response = await handler(new Request('http://localhost/_expo/loaders/second'));

        expect(response.headers.get('Cache-Control')).toBe('no-cache, private');
      });

      it('does not apply page-path rules to the loader endpoint', async () => {
        const handler = createLoaderHandler(
          {
            pageHeaders: [
              { namedRegex: /^\/second\/?$/, headers: { 'Cache-Control': 'public, max-age=99' } },
            ],
          },
          async () => Response.json({})
        );

        const response = await handler(new Request('http://localhost/_expo/loaders/second'));

        expect(response.headers.get('Cache-Control')).toBeNull();
      });
    });

    it('passes the correctly modified request to `getLoaderData()`', async () => {
      const manifest: Manifest = {
        htmlRoutes: [
          {
            file: 'about.js',
            page: '/about',
            namedRegex: /^\/about\/?$/,
            routeKeys: {},
            loader: '_expo/loaders/about.js',
          },
        ],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
      };

      const getLoaderData = jest.fn(async (request: Request) => Response.json({}));

      const handler = createRequestHandler({
        getRoutesManifest: jest.fn(async () => manifest),
        getHtml: jest.fn(async () => '<html></html>'),
        getApiRoute: jest.fn(),
        getMiddleware: jest.fn(),
        getLoaderData,
      });

      const request = new Request('http://localhost/_expo/loaders/about?foo=bar');
      await handler(request);

      const [loaderRequest] = getLoaderData.mock.calls[0]!;
      expect(new URL(loaderRequest.url).pathname).toBe('/about');
      expect(new URL(loaderRequest.url).search).toBe('?foo=bar');
    });

    it('handles dynamic route params correctly', async () => {
      const manifest: Manifest = {
        htmlRoutes: [
          {
            file: 'posts/[postId].js',
            page: '/posts/[postId]',
            namedRegex: /^\/posts\/(?<postId>[^/]+?)\/?$/,
            routeKeys: { postId: 'postId' },
            loader: '_expo/loaders/posts/[postId].js',
          },
          {
            file: 'users/[userId]/posts/[postId].js',
            page: '/users/[userId]/posts/[postId]',
            namedRegex: /^\/users\/(?<userId>[^/]+?)\/posts\/(?<postId>[^/]+?)\/?$/,
            routeKeys: { userId: 'userId', postId: 'postId' },
            loader: '_expo/loaders/users/[userId]/posts/[postId].js',
          },
          {
            file: 'docs/[...slug].js',
            page: '/docs/[...slug]',
            namedRegex: /^\/docs\/(?<slug>.+?)\/?$/,
            routeKeys: { slug: 'slug' },
            loader: '_expo/loaders/docs/[...slug].js',
          },
        ],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
      };

      const getLoaderData = jest.fn(async (request: Request) => Response.json('loaded'));

      const handler = createRequestHandler({
        getRoutesManifest: jest.fn(async () => manifest),
        getHtml: jest.fn(async () => '<html></html>'),
        getApiRoute: jest.fn(),
        getMiddleware: jest.fn(),
        getLoaderData,
      });

      let request = new Request('http://localhost/_expo/loaders/posts/123');
      let response = await handler(request);
      const [singleParamRequest] = getLoaderData.mock.calls[0]!;
      expect(response.status).toBe(200);
      expect(new URL(singleParamRequest.url).pathname).toBe('/posts/123');

      request = new Request('http://localhost/_expo/loaders/users/123/posts/456');
      response = await handler(request);
      const [nestedParamsRequest] = getLoaderData.mock.calls[1]!;
      expect(response.status).toBe(200);
      expect(new URL(nestedParamsRequest.url).pathname).toBe('/users/123/posts/456');

      request = new Request('http://localhost/_expo/loaders/docs/foo/bar/baz/quud');
      response = await handler(request);
      const [catchAllRequest] = getLoaderData.mock.calls[2]!;
      expect(response.status).toBe(200);
      expect(new URL(catchAllRequest.url).pathname).toBe('/docs/foo/bar/baz/quud');
    });

    it('returns 404 for loader requests to a route without loader', async () => {
      const manifest: Manifest = {
        htmlRoutes: [
          {
            file: 'index.js',
            page: '/',
            namedRegex: /^\/(?:index)?\/?$/,
            routeKeys: {},
          },
        ],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
      };

      const handler = createRequestHandler({
        getRoutesManifest: jest.fn(async () => manifest),
        getHtml: jest.fn(async () => '<html></html>'),
        getApiRoute: jest.fn(),
        getMiddleware: jest.fn(),
        getLoaderData: jest.fn(),
      });

      const request = new Request('http://localhost/_expo/loaders/');
      const response = await handler(request);

      expect(response.status).toBe(404);
    });

    it('does not treat regular HTML requests as loader requests', async () => {
      const manifest: Manifest = {
        htmlRoutes: [
          {
            file: 'second.js',
            page: '/second',
            namedRegex: /^\/second\/?$/,
            routeKeys: {},
            loader: '_expo/loaders/second.js',
          },
        ],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
      };

      const getHtml = jest.fn(async () => '<html>Second Page</html>');
      const getLoaderData = jest.fn(async (request: Request) => Response.json('loader'));

      const handler = createRequestHandler({
        getRoutesManifest: jest.fn(async () => manifest),
        getHtml,
        getApiRoute: jest.fn(),
        getMiddleware: jest.fn(),
        getLoaderData,
      });

      const request = new Request('http://localhost/second');
      const response = await handler(request);

      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('text/html');
      expect(await response.text()).toBe('<html>Second Page</html>');
      expect(getHtml).toHaveBeenCalledTimes(1);
      expect(getLoaderData).not.toHaveBeenCalled();
    });

    it('normalizes `/_expo/loaders/index` to match the index route', async () => {
      const manifest: Manifest = {
        htmlRoutes: [
          {
            file: 'index.js',
            page: '/',
            namedRegex: /^\/(?:index)?\/?$/,
            routeKeys: {},
            loader: '_expo/loaders/index.js',
          },
        ],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
      };

      const loaderData = { message: 'Index loader data' };
      const getLoaderData = jest.fn(async (request: Request) => Response.json(loaderData));

      const handler = createRequestHandler({
        getRoutesManifest: jest.fn(async () => manifest),
        getHtml: jest.fn(async () => '<html></html>'),
        getApiRoute: jest.fn(),
        getMiddleware: jest.fn(),
        getLoaderData,
      });

      const request = new Request('http://localhost/_expo/loaders/index');
      const response = await handler(request);

      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe('application/json');
      expect(await response.json()).toEqual(loaderData);

      const [loaderRequest] = getLoaderData.mock.calls[0]!;
      expect(new URL(loaderRequest.url).pathname).toBe('/');
    });

    it('normalizes nested routes ending with `/index` for loader requests', async () => {
      const manifest: Manifest = {
        htmlRoutes: [
          {
            file: 'nested/index.js',
            page: '/nested',
            namedRegex: /^\/nested\/?$/,
            routeKeys: {},
            loader: '_expo/loaders/nested/index.js',
          },
        ],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
      };

      const loaderData = { page: 'nested' };
      const getLoaderData = jest.fn(async (request: Request) => Response.json(loaderData));

      const handler = createRequestHandler({
        getRoutesManifest: jest.fn(async () => manifest),
        getHtml: jest.fn(async () => '<html></html>'),
        getApiRoute: jest.fn(),
        getMiddleware: jest.fn(),
        getLoaderData,
      });

      const request = new Request('http://localhost/_expo/loaders/nested/index');
      const response = await handler(request);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(loaderData);

      const [loaderRequest] = getLoaderData.mock.calls[0]!;
      expect(new URL(loaderRequest.url).pathname).toBe('/nested/');
    });
  });

  describe('pageHeaders', () => {
    function createHandler(manifest: Manifest, overrides: Partial<RequestHandlerInput> = {}) {
      return createRequestHandler({
        getRoutesManifest: jest.fn(async () => manifest),
        getHtml: jest.fn(async () => '<html></html>'),
        getApiRoute: jest.fn(),
        getMiddleware: jest.fn(),
        getLoaderData: jest.fn(),
        ...overrides,
      });
    }

    const indexRoute = {
      file: 'index',
      page: '/',
      namedRegex: /^\/$/,
      routeKeys: {},
    };

    it('applies matching `pageHeaders` to response', async () => {
      const handler = createHandler({
        htmlRoutes: [indexRoute],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
        pageHeaders: [
          { namedRegex: /^\/$/, headers: { 'X-Frame-Options': 'DENY' } },
          { namedRegex: /^\/other$/, headers: { 'X-Frame-Options': 'SAMEORIGIN' } },
        ],
      });

      const response = await handler(new Request('http://localhost/'));

      expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    });

    it('leaves response untouched when no rule matches', async () => {
      const handler = createHandler({
        htmlRoutes: [indexRoute],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
        pageHeaders: [{ namedRegex: /^\/other$/, headers: { 'X-Test': 'no' } }],
      });

      const response = await handler(new Request('http://localhost/'));

      expect(response.headers.get('X-Test')).toBeNull();
    });

    it('applies scalar precedence: route-authored, later rules, earlier rules, globals', async () => {
      const handler = createHandler({
        htmlRoutes: [indexRoute],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
        headers: { 'X-Powered-By': 'expo-server', 'X-Global': 'global' },
        pageHeaders: [
          {
            namedRegex: /^\/$/,
            headers: {
              'X-Rule': 'first',
              'X-Powered-By': 'page-override',
              'Content-Type': 'text/plain',
            },
          },
          { namedRegex: /^\/$/, headers: { 'X-Rule': 'second' } },
        ],
      });

      const response = await handler(new Request('http://localhost/'));

      expect(response.headers.get('Content-Type')).toBe('text/html');
      expect(response.headers.get('X-Rule')).toBe('second');
      expect(response.headers.get('X-Powered-By')).toBe('page-override');
      expect(response.headers.get('X-Global')).toBe('global');
    });

    it('appends array headers in global, page-rule order', async () => {
      const handler = createHandler({
        htmlRoutes: [indexRoute],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
        headers: { 'Set-Cookie': ['global=1'] },
        pageHeaders: [
          { namedRegex: /^\/$/, headers: { 'Set-Cookie': ['page1=1'] } },
          { namedRegex: /^\/$/, headers: { 'Set-Cookie': ['page2=1'] } },
        ],
      });

      const response = await handler(new Request('http://localhost/'));

      expect(response.headers.get('Set-Cookie')).toBe('global=1, page1=1, page2=1');
    });

    it('accumulates array headers', async () => {
      const handler = createHandler({
        htmlRoutes: [indexRoute],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [],
        headers: { 'Set-Cookie': ['session=1'] },
        pageHeaders: [
          { namedRegex: /^\/$/, headers: { 'Set-Cookie': ['a=1', 'b=2'] } },
        ],
      });

      const response = await handler(new Request('http://localhost/'));

      expect(response.headers.get('Set-Cookie')).toBe('session=1, a=1, b=2');
    });

    it('applies only global headers to API routes, page-path rules never reach loaders, and redirects get none', async () => {
      const handler = createHandler(
        {
          htmlRoutes: [
            {
              file: 'blog.js',
              page: '/blog',
              namedRegex: /^\/blog\/?$/,
              routeKeys: {},
              loader: '_expo/loaders/blog.js',
            },
          ],
          apiRoutes: [{ file: 'api.js', page: '/api', namedRegex: /^\/api\/?$/, routeKeys: {} }],
          notFoundRoutes: [],
          redirects: [{ file: '', page: '/new', namedRegex: /^\/red\/?$/, routeKeys: {} }],
          rewrites: [],
          headers: {
            'X-Global': 'global',
            'Set-Cookie': ['global=1'],
            'Cache-Control': 'public, max-age=60',
          },
          pageHeaders: [
            { namedRegex: /^\/api\/?$/, headers: { 'X-Rule': 'set', 'Set-Cookie': ['page=1'] } },
            { namedRegex: /^\/blog\/?$/, headers: { 'X-Rule': 'set' } },
            { namedRegex: /^\/red\/?$/, headers: { 'X-Rule': 'set' } },
          ],
        },
        {
          getApiRoute: jest.fn(async () => ({
            GET: async () =>
              new Response('{}', {
                headers: {
                  'Content-Type': 'application/json',
                  'Set-Cookie': 'route=1',
                  'Cache-Control': 'max-age=10',
                },
              }),
          })),
          getLoaderData: jest.fn(
            async () =>
              new Response('{}', {
                headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
              })
          ),
        }
      );

      // API routes only receive global headers, and route-declared headers win over them
      const apiResponse = await handler(new Request('http://localhost/api'));
      expect(apiResponse.headers.get('X-Rule')).toBeNull();
      expect(apiResponse.headers.get('X-Global')).toBe('global');
      expect(apiResponse.headers.get('Set-Cookie')).toBe('route=1, global=1');
      expect(apiResponse.headers.get('Content-Type')).toBe('application/json');
      expect(apiResponse.headers.get('Cache-Control')).toBe('max-age=10');

      // Loader requests only receive global headers, and loader-declared headers win over them
      const loaderResponse = await handler(new Request('http://localhost/_expo/loaders/blog'));
      expect(loaderResponse.status).toBe(200);
      expect(loaderResponse.headers.get('X-Rule')).toBeNull();
      expect(loaderResponse.headers.get('X-Global')).toBe('global');
      expect(loaderResponse.headers.get('Cache-Control')).toBe('no-store');

      // Redirects receive neither global nor page headers
      const redirectResponse = await handler(new Request('http://localhost/red'));
      expect(redirectResponse.status).toBe(302);
      expect(redirectResponse.headers.get('Location')).toBe('/new');
      expect(redirectResponse.headers.get('X-Rule')).toBeNull();
      expect(redirectResponse.headers.get('X-Global')).toBeNull();
    });

    it('matches the requested path, not the rewritten target', async () => {
      const handler = createHandler({
        htmlRoutes: [{ file: 'new', page: '/new', namedRegex: /^\/new\/?$/, routeKeys: {} }],
        apiRoutes: [],
        notFoundRoutes: [],
        redirects: [],
        rewrites: [{ file: '', page: '/new', namedRegex: /^\/old\/?$/, routeKeys: {} }],
        pageHeaders: [
          { namedRegex: /^\/old\/?$/, headers: { 'X-Matched': 'old' } },
          { namedRegex: /^\/new\/?$/, headers: { 'X-Matched': 'new' } },
        ],
      });

      const response = await handler(new Request('http://localhost/old'));

      expect(response.headers.get('X-Matched')).toBe('old');
    });

    it('leaves passthrough dev error responses untouched', async () => {
      const handler = createHandler(
        {
          htmlRoutes: [indexRoute],
          apiRoutes: [],
          notFoundRoutes: [],
          redirects: [],
          rewrites: [],
          headers: { 'X-Global': 'global' },
          pageHeaders: [{ namedRegex: /^\/$/, headers: { 'X-Page': 'page' } }],
        },
        {
          getHtml: jest.fn(
            async () =>
              new Response('<html>error</html>', {
                status: 500,
                headers: { 'Content-Type': 'text/html' },
              })
          ),
        }
      );

      const response = await handler(new Request('http://localhost/'));

      expect(response.status).toBe(500);
      expect(response.headers.get('X-Global')).toBeNull();
      expect(response.headers.get('X-Page')).toBeNull();
    });
  });
});

function createHtmlStream(html: string): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(html));
      controller.close();
    },
  });
}
