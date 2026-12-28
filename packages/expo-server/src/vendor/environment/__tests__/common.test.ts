import { ImmutableRequest } from '../../../ImmutableRequest';
import type {
  AssetInfo,
  GetStreamingContentOptions,
  MiddlewareInfo,
  RawManifest,
  RenderingConfiguration,
  RouteInfo,
} from '../../../manifest';
import type { LegacyServerRenderModule, ServerRenderModule } from '../../../rendering';
import { createRequestHandler } from '../../abstract';
import { createEnvironment } from '../common';

describe('getRoutesManifest', () => {
  it('loads and parses `routes.json`', async () => {
    const input = createMockInput({
      manifest: {
        htmlRoutes: [
          {
            file: './index.tsx',
            page: '/index',
            namedRegex: '^/(?:/)?$',
          },
        ],
      },
    });
    const env = createEnvironment(input);

    const manifest = await env.getRoutesManifest();

    expect(input.readJson).toHaveBeenCalledWith('_expo/routes.json');
    expect(manifest!.htmlRoutes).toHaveLength(1);
  });

  it('converts `namedRegex` strings to RegExp instances', async () => {
    const input = createMockInput({
      manifest: {
        htmlRoutes: [
          {
            file: './index.tsx',
            page: '/index',
            namedRegex: '^/(?:/)?$',
          },
        ],
        apiRoutes: [
          {
            file: '_expo/functions/api.js',
            page: '/api',
            namedRegex: '^/api(?:/)?$',
          },
        ],
        notFoundRoutes: [
          {
            file: './+not-found.tsx',
            page: '/+not-found',
            namedRegex: '^.*$',
          },
        ],
      },
    });
    const env = createEnvironment(input);

    const manifest = await env.getRoutesManifest();

    expect(manifest!.htmlRoutes[0]!.namedRegex).toBeInstanceOf(RegExp);
    expect(manifest!.apiRoutes[0]!.namedRegex).toBeInstanceOf(RegExp);
    expect(manifest!.notFoundRoutes[0]!.namedRegex).toBeInstanceOf(RegExp);
  });

  it('caches the manifest on subsequent calls in production', async () => {
    const input = createMockInput();
    const env = createEnvironment(input);

    await env.getRoutesManifest();
    await env.getRoutesManifest();

    expect(input.readJson).toHaveBeenCalledTimes(1);
  });

  it('does not cache the manifest in development', async () => {
    const input = createMockInput({ isDevelopment: true });
    const env = createEnvironment(input);

    await env.getRoutesManifest();
    await env.getRoutesManifest();

    expect(input.readJson).toHaveBeenCalledTimes(2);
  });
});

describe('getHtml', () => {
  it('reads static HTML file by route', async () => {
    const route = {
      file: './about.tsx',
      page: '/about',
      namedRegex: '^/about$',
    };
    const input = createMockInput({
      files: {
        '/about.html': '<html>Static content</html>',
      },
      manifest: { htmlRoutes: [route] },
    });
    const env = createEnvironment(input);

    const html = await env.getHtml(
      new Request('http://localhost/about'),
      createMockRoute({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })
    );

    expect(input.readText).toHaveBeenCalledWith('/about.html');
    expect(html).toBe('<html>Static content</html>');
    expect(input.loadModule).not.toHaveBeenCalled();
  });

  it('returns `null` when static file not found', async () => {
    const route = {
      file: './missing.tsx',
      page: '/missing',
      namedRegex: '^/missing$',
    };
    const input = createMockInput({
      manifest: { htmlRoutes: [route] },
    });
    const env = createEnvironment(input);

    const html = await env.getHtml(
      new Request('http://localhost/missing'),
      createMockRoute({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })
    );

    expect(html).toBeNull();
  });

  it('handles index path hoisting', async () => {
    const route = {
      file: './foo/index.tsx',
      page: '/foo/index',
      namedRegex: '^/foo(/)?$',
    };
    const input = createMockInput({
      files: {
        '/foo/index.html': null,
        '/foo.html': '<html>Hoisted</html>',
      },
      manifest: { htmlRoutes: [route] },
    });
    const env = createEnvironment(input);

    const html = await env.getHtml(
      new Request('http://localhost/foo'),
      createMockRoute({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })
    );

    expect(input.readText).toHaveBeenNthCalledWith(1, '/foo/index.html');
    expect(input.readText).toHaveBeenNthCalledWith(2, '/foo.html');
    expect(html).toBe('<html>Hoisted</html>');
  });

  it('does not hoist root index path', async () => {
    const route = {
      file: './index.tsx',
      page: '/index',
      namedRegex: '^/(?:/)?$',
    };
    const input = createMockInput({
      manifest: { htmlRoutes: [route] },
    });
    const env = createEnvironment(input);

    await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })
    );

    expect(input.readText).toHaveBeenCalledTimes(1);
    expect(input.readText).toHaveBeenCalledWith('/index.html');
  });

  it('uses SSR renderer when `rendering.mode === "ssr"`', async () => {
    const mockSsrModule = createMockSSRModule();
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
        assets: { css: [], js: ['/app.js'] },
      },
      modules: { '_expo/server/render.js': mockSsrModule },
    });
    const env = createEnvironment(input);

    const html = await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        file: './index.tsx',
        page: '/index',
        namedRegex: new RegExp('^/(?:/)?$'),
      })
    );

    expect(await new Response(html as ReadableStream).text()).toBe('<html>SSR content</html>');
    expect(input.loadModule).toHaveBeenCalledWith('_expo/server/render.js');
    expect(input.readText).not.toHaveBeenCalled();
  });

  it('throws when SSR module fails to load', async () => {
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
      },
    });
    const env = createEnvironment(input);

    await expect(
      env.getHtml(
        new Request('http://localhost/'),
        createMockRoute({
          file: './index.tsx',
          page: '/index',
          namedRegex: new RegExp('^/(?:/)?$'),
        })
      )
    ).rejects.toThrow(/SSR module not found/);
  });

  it('caches SSR renderer on subsequent calls in production', async () => {
    const mockSSRModule = createMockSSRModule();
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
        assets: { css: [], js: ['/app.js'] },
      },
      modules: { '_expo/server/render.js': mockSSRModule },
    });
    const env = createEnvironment(input);

    await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        file: './index.tsx',
        page: '/index',
        namedRegex: new RegExp('^/(?:/)?$'),
      })
    );
    await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        file: './other.tsx',
        page: '/other',
        namedRegex: new RegExp('^/other(?:/)?$'),
      })
    );

    expect(input.loadModule).toHaveBeenCalledTimes(1);
  });

  it('does not cache SSR renderer in development', async () => {
    const mockSSRModule = createMockSSRModule();
    const input = createMockInput({
      isDevelopment: true,
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
        assets: { css: [], js: ['/app.js'] },
      },
      modules: { '_expo/server/render.js': mockSSRModule },
    });
    const env = createEnvironment(input);

    await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        file: './index.tsx',
        page: '/index',
        namedRegex: new RegExp('^/(?:/)?$'),
      })
    );
    await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        file: './other.tsx',
        page: '/other',
        namedRegex: new RegExp('^/other(?:/)?$'),
      })
    );

    expect(input.loadModule).toHaveBeenCalledTimes(2);
  });

  it('uses the legacy SSR renderer for SDK 55 exports', async () => {
    const mockLegacySSRModule = createMockLegacySSRModule({
      getStaticContent: jest.fn(async (_location, options) => {
        // Older static renderers escape hrefs as strings and crash if passed normalized objects.
        const css = options?.assets?.css
          .map((entry) => (entry as string).replace(/&/g, '&amp;').replace(/"/g, '&quot;'))
          .join(',');
        const externalCss = options?.assets?.externalCss?.map((entry) => entry.href).join(',');
        return `<html>${css}|${externalCss}</html>`;
      }),
    });
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
        assets: {
          css: ['/style.css?a=1&b="two"'],
          externalCss: [{ href: 'https://example.com/global.css' }],
          js: ['/app.js'],
        },
      },
      modules: { '_expo/server/render.js': mockLegacySSRModule },
    });
    const env = createEnvironment(input);
    const request = new Request('http://localhost/path?query=1');

    const result = await env.getHtml(
      request,
      createMockRoute({
        file: './path.tsx',
        page: '/path',
        namedRegex: new RegExp('^/path(?:/)?$'),
      })
    );
    expect(result).toEqual(
      '<html>/style.css?a=1&amp;b=&quot;two&quot;|https://example.com/global.css</html>'
    );

    expect(mockLegacySSRModule.getStaticContent).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: '/path',
        search: '?query=1',
      }),
      expect.objectContaining({
        request,
        assets: {
          css: ['/style.css?a=1&b="two"'],
          externalCss: [{ href: 'https://example.com/global.css' }],
          js: ['/app.js'],
        },
      })
    );
    expect(mockLegacySSRModule.getStaticContent).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        request: expect.objectContaining({
          signal: request.signal,
        }),
      })
    );
  });

  it('preserves legacy assets for older streaming render modules', async () => {
    const mockSSRModule = createMockSSRModule({
      getStreamingContent: jest.fn(async (_location: URL, options?: GetStreamingContentOptions) => {
        const css = options?.assets?.css.map((entry) => String(entry)).join(',');
        const externalCss = options?.assets?.externalCss?.map((entry) => entry.href).join(',');
        return createMockHtmlStream(`<html>${css}|${externalCss}</html>`);
      }) as unknown as ServerRenderModule['getStreamingContent'],
    });
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
        assets: {
          css: ['/style.css'],
          externalCss: [{ href: 'https://example.com/global.css' }],
          js: ['/app.js'],
        },
      },
      modules: { '_expo/server/render.js': mockSSRModule },
    });
    const env = createEnvironment(input);
    const request = new Request('http://localhost/path?query=1');

    const result = await env.getHtml(
      request,
      createMockRoute({
        file: './path.tsx',
        page: '/path',
        namedRegex: new RegExp('^/path(?:/)?$'),
      })
    );

    expect(await new Response(result as ReadableStream).text()).toBe(
      '<html>/style.css|https://example.com/global.css</html>'
    );

    expect(mockSSRModule.getStreamingContent).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: '/path',
        search: '?query=1',
      }),
      expect.objectContaining({
        request,
        assets: {
          css: ['/style.css'],
          externalCss: [{ href: 'https://example.com/global.css' }],
          js: ['/app.js'],
        },
      })
    );
    expect(mockSSRModule.getStreamingContent).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        request: expect.objectContaining({
          signal: request.signal,
        }),
      })
    );
  });

  it('merges top-level and per-route assets', async () => {
    const mockSSRModule = createMockSSRModule();
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
        assets: {
          css: [
            { type: 'external', href: 'https://example.com/global.css' },
            { type: 'css', href: '/global.css' },
          ],
          js: ['/runtime.js', '/entry.js'],
        },
      },
      modules: { '_expo/server/render.js': mockSSRModule },
    });
    const env = createEnvironment(input);

    await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        file: './index.tsx',
        page: '/index',
        namedRegex: new RegExp('^/(?:/)?$'),
        assets: {
          css: [{ type: 'inline', source: '.route{}', hmrId: 'route' }],
          js: ['/layout-chunk.js', '/index-chunk.js'],
        },
      })
    );

    expect(mockSSRModule.getStreamingContent).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        assets: {
          css: [
            { type: 'external', href: 'https://example.com/global.css' },
            { type: 'css', href: '/global.css' },
            { type: 'inline', source: '.route{}', hmrId: 'route' },
          ],
          js: ['/runtime.js', '/entry.js', '/layout-chunk.js', '/index-chunk.js'],
        },
      })
    );
  });

  it('preserves legacy external CSS after merging top-level and per-route assets', async () => {
    const mockSSRModule = createMockSSRModule();
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
        assets: {
          css: ['/global.css'],
          externalCss: [{ href: 'https://fonts.googleapis.com/css2?family=Roboto' }],
          js: [],
        },
      },
      modules: { '_expo/server/render.js': mockSSRModule },
    });
    const env = createEnvironment(input);

    await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        file: './index.tsx',
        page: '/index',
        namedRegex: new RegExp('^/(?:/)?$'),
        assets: {
          css: [{ type: 'css', href: '/route.css' }],
          externalCss: [
            { href: 'https://example.com/route.css', media: 'screen and (min-width: 900px)' },
          ],
          js: [],
        },
      })
    );

    expect(mockSSRModule.getStreamingContent).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        assets: expect.objectContaining({
          css: ['/global.css', { type: 'css', href: '/route.css' }],
          externalCss: [
            { href: 'https://fonts.googleapis.com/css2?family=Roboto' },
            { href: 'https://example.com/route.css', media: 'screen and (min-width: 900px)' },
          ],
        }),
      })
    );
  });

  it('logs and re-throws SSR render errors', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
    const renderError = new Error('Render failed');
    const mockSSRModule = {
      getStreamingContent: jest.fn().mockRejectedValue(renderError),
    };
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
        assets: { css: [], js: ['/app.js'] },
      },
      modules: { '_expo/server/render.js': mockSSRModule },
    });
    const env = createEnvironment(input);

    await expect(
      env.getHtml(
        new Request('http://localhost/'),
        createMockRoute({
          file: './index.tsx',
          page: '/index',
          namedRegex: new RegExp('^/(?:/)?$'),
        })
      )
    ).rejects.toThrow('Render failed');

    expect(consoleErrorSpy).toHaveBeenCalledWith('SSR render error:', renderError);
    consoleErrorSpy.mockRestore();
  });

  it('executes loader and passes data to SSR renderer', async () => {
    const loaderData = { message: 'Hello from loader' };
    const loaderModule = { loader: jest.fn().mockResolvedValue(loaderData) };
    const mockSSRModule = createMockSSRModule();
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
        assets: { css: [], js: ['/app.js'] },
        htmlRoutes: [
          {
            file: './index.tsx',
            page: '/index',
            namedRegex: '^/(?:/)?$',
            loader: '_expo/loaders/index.js',
          },
        ],
      },
      modules: {
        '_expo/server/render.js': mockSSRModule,
        '_expo/loaders/index.js': loaderModule,
      },
    });
    const env = createEnvironment(input);

    await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        file: './index.tsx',
        page: '/index',
        namedRegex: new RegExp('^/(?:/)?$'),
        loader: '_expo/loaders/index.js',
      })
    );

    expect(input.loadModule).toHaveBeenCalledWith('_expo/loaders/index.js');
    expect(loaderModule.loader).toHaveBeenCalledWith(expect.any(ImmutableRequest), {});
    expect(mockSSRModule.getStreamingContent).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        loader: { key: '/index', data: loaderData },
      })
    );
  });

  it.each([
    { status: 404, expected: 404, legacy: false, notFound: false },
    { status: 503, expected: 503, legacy: true, notFound: false },
    { status: 201, expected: 200, legacy: false, notFound: false },
    { status: 503, expected: 404, legacy: false, notFound: true },
  ])(
    'renders HTTP $expected for a $status loader response (notFound: $notFound)',
    async ({ status, expected, legacy, notFound }) => {
      const data = { title: 'Post' };
      const renderer = legacy ? createMockLegacySSRModule() : createMockSSRModule();
      const route = { page: '/post', namedRegex: '^/post$', loader: 'loader.js' };
      const input = createMockInput({
        manifest: {
          rendering: { mode: 'ssr', file: 'render.js' },
          ...(notFound ? { notFoundRoutes: [route] } : { htmlRoutes: [route] }),
        },
        modules: {
          'render.js': renderer,
          'loader.js': { loader: () => Response.json(data, { status }) },
        },
      });
      const handler = createRequestHandler(createEnvironment(input));
      const response = await handler(new Request('http://localhost/post'));

      expect(response.status).toBe(expected);
      expect(response.headers.get('Content-Type')).toBe('text/html');
      expect(await response.text()).toBe(
        legacy ? '<html>Legacy SSR content</html>' : '<html>SSR content</html>'
      );
      const render =
        'getStaticContent' in renderer ? renderer.getStaticContent : renderer.getStreamingContent;
      expect(render).toHaveBeenCalledWith(
        expect.any(URL),
        expect.objectContaining({ loader: expect.objectContaining({ data }) })
      );
    }
  );

  it('resolves metadata before render and passes the resolved head tags to the SSR renderer', async () => {
    const mockSSRModule = createMockSSRModule({
      resolveMetadata: jest.fn().mockResolvedValue({
        metadata: { title: 'Route title' },
        // In reality, this would be `<title>Route title</title>` but we're doing this to avoid pulling React in as a devDependency just for this test
        headNodes: [],
      }),
    });
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
      },
      modules: { '_expo/server/render.js': mockSSRModule },
    });
    const env = createEnvironment(input);
    const request = new Request('http://localhost/posts/123');

    await env.getHtml(
      request,
      createMockRoute({
        file: './posts/[id].tsx',
        page: '/posts/[id]',
        namedRegex: new RegExp('^/posts/(?<id>[^/]+?)(?:/)?$'),
        routeKeys: { id: 'id' },
      })
    );

    expect(mockSSRModule.resolveMetadata).toHaveBeenCalledWith({
      route: {
        file: './posts/[id].tsx',
        page: '/posts/[id]',
      },
      request: new ImmutableRequest(request),
      params: { id: '123' },
    });
    expect(mockSSRModule.getStreamingContent).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        metadata: {
          metadata: { title: 'Route title' },
          headNodes: [],
        },
      })
    );
  });

  it('passes through null metadata results without adding renderer metadata input', async () => {
    const mockSSRModule = createMockSSRModule({
      resolveMetadata: jest.fn().mockResolvedValue(null),
    });
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
      },
      modules: { '_expo/server/render.js': mockSSRModule },
    });
    const env = createEnvironment(input);

    await env.getHtml(
      new Request('http://localhost/'),
      createMockRoute({
        file: './index.tsx',
        page: '/index',
        namedRegex: new RegExp('^/(?:/)?$'),
      })
    );

    expect(mockSSRModule.getStreamingContent).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        metadata: null,
      })
    );
  });

  it('re-throws metadata resolution errors before render', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
    const metadataError = new Error('Metadata failed');
    const mockSSRModule = createMockSSRModule({
      resolveMetadata: jest.fn().mockRejectedValue(metadataError),
    });
    const input = createMockInput({
      manifest: {
        rendering: { mode: 'ssr', file: '_expo/server/render.js' },
      },
      modules: { '_expo/server/render.js': mockSSRModule },
    });
    const env = createEnvironment(input);

    await expect(
      env.getHtml(
        new Request('http://localhost/'),
        createMockRoute({
          file: './index.tsx',
          page: '/index',
          namedRegex: new RegExp('^/(?:/)?$'),
        })
      )
    ).rejects.toThrow('Metadata failed');

    expect(mockSSRModule.getStreamingContent).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalledWith('SSR render error:', metadataError);
    consoleErrorSpy.mockRestore();
  });
});

describe('getApiRoute', () => {
  it('loads module by route file path', async () => {
    const route = {
      file: '_expo/functions/api+api.js',
      page: '/api',
      namedRegex: '^/api$',
    };
    const mockModule = { GET: jest.fn() };
    const input = createMockInput({
      modules: {
        '_expo/functions/api+api.js': mockModule,
      },
      manifest: { apiRoutes: [route] },
    });
    const env = createEnvironment(input);

    const module = await env.getApiRoute(
      createMockRoute({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })
    );

    expect(input.loadModule).toHaveBeenCalledWith('_expo/functions/api+api.js');
    expect(module).toBe(mockModule);
  });
});

describe('getMiddleware', () => {
  const middlewareFile = '_expo/functions/+middleware.js';

  it('returns module when default export is a function', async () => {
    const middlewareModule = { default: jest.fn() };
    const input = createMockInput({
      modules: {
        [middlewareFile]: middlewareModule,
      },
      manifest: { middleware: { file: middlewareFile } },
    });
    const env = createEnvironment(input);

    const middleware = await env.getMiddleware({ file: middlewareFile });

    expect(middleware).toBe(middlewareModule);
  });

  it('returns `null` when default export is not a function', async () => {
    const middlewareModule = { default: 'not a function' };
    const input = createMockInput({
      modules: {
        [middlewareFile]: middlewareModule,
      },
      manifest: { middleware: { file: middlewareFile } },
    });
    const env = createEnvironment(input);

    const middleware = await env.getMiddleware({ file: middlewareFile });

    expect(middleware).toBeNull();
  });

  it('returns `null` when module has no default export', async () => {
    const middlewareModule = { named: jest.fn() };
    const input = createMockInput({
      modules: {
        [middlewareFile]: middlewareModule,
      },
      manifest: { middleware: { file: middlewareFile } },
    });
    const env = createEnvironment(input);

    const middleware = await env.getMiddleware({ file: middlewareFile });

    expect(middleware).toBeNull();
  });
});

describe('getLoaderData', () => {
  it('returns `Response` with loader data when route has loader', async () => {
    const loaderData = { userId: 123 };
    const loaderModule = { loader: jest.fn().mockResolvedValue(loaderData) };
    const input = createMockInput({
      modules: { '_expo/loaders/user.js': loaderModule },
    });
    const env = createEnvironment(input);

    const result = await env.getLoaderData(
      new Request('http://localhost/user'),
      createMockRoute({
        file: './user.tsx',
        page: '/user',
        namedRegex: new RegExp('^/user(?:/)?$'),
        loader: '_expo/loaders/user.js',
      })
    );

    expect(result).toBeInstanceOf(Response);
    expect(await result.json()).toEqual(loaderData);
    expect(loaderModule.loader).toHaveBeenCalledWith(expect.any(ImmutableRequest), {});
  });

  it('returns `Response` with `null` body when route has no loader', async () => {
    const input = createMockInput();
    const env = createEnvironment(input);

    const result = await env.getLoaderData(
      new Request('http://localhost/about'),
      createMockRoute({
        file: './about.tsx',
        page: '/about',
        namedRegex: new RegExp('^/about(?:/)?$'),
      })
    );

    expect(result).toBeInstanceOf(Response);
    expect(await result.json()).toBeNull();
  });

  it('throws when loader module fails to load', async () => {
    const input = createMockInput();
    const env = createEnvironment(input);

    await expect(
      env.getLoaderData(
        new Request('http://localhost/broken'),
        createMockRoute({
          file: './broken.tsx',
          page: '/broken',
          namedRegex: new RegExp('^/broken(?:/)?$'),
          loader: '_expo/loaders/broken.js',
        })
      )
    ).rejects.toThrow(/Loader module not found/);
  });

  it('parses params correctly for dynamic routes', async () => {
    const loaderModule = { loader: jest.fn().mockResolvedValue({ found: true }) };
    const input = createMockInput({
      modules: { '_expo/loaders/posts/[id].js': loaderModule },
    });
    const env = createEnvironment(input);

    await env.getLoaderData(
      new Request('http://localhost/posts/123'),
      createMockRoute({
        file: './posts/[id].tsx',
        page: '/posts/[id]',
        namedRegex: new RegExp('^/posts/(?<id>[^/]+?)(?:/)?$'),
        routeKeys: { id: 'id' },
        loader: '_expo/loaders/posts/[id].js',
      })
    );

    expect(loaderModule.loader).toHaveBeenCalledWith(expect.any(ImmutableRequest), { id: '123' });
  });

  it('normalizes `undefined` loader result to `null`', async () => {
    const loaderModule = { loader: jest.fn().mockResolvedValue(undefined) };
    const input = createMockInput({
      modules: { '_expo/loaders/undefined-route.js': loaderModule },
    });
    const env = createEnvironment(input);

    const result = await env.getLoaderData(
      new Request('http://localhost/undefined-route'),
      createMockRoute({
        file: './undefined-route.tsx',
        page: '/undefined-route',
        namedRegex: new RegExp('^/undefined-route(?:/)?$'),
        loader: '_expo/loaders/undefined-route.js',
      })
    );

    expect(result).toBeInstanceOf(Response);
    expect(await result.json()).toBeNull();
  });

  it('passes through `null` loader result as `null`', async () => {
    const loaderModule = { loader: jest.fn().mockResolvedValue(null) };
    const input = createMockInput({
      modules: { '_expo/loaders/null-route.js': loaderModule },
    });
    const env = createEnvironment(input);

    const result = await env.getLoaderData(
      new Request('http://localhost/null-route'),
      createMockRoute({
        file: './null-route.tsx',
        page: '/null-route',
        namedRegex: new RegExp('^/null-route(?:/)?$'),
        loader: '_expo/loaders/null-route.js',
      })
    );

    expect(result).toBeInstanceOf(Response);
    expect(await result.json()).toBeNull();
  });

  it('returns `Response` directly when loader returns `Response`', async () => {
    const responseData = { test: 'response' };
    const loaderResponse = Response.json(responseData, {
      headers: { 'X-Custom': 'value' },
    });
    const loaderModule = { loader: jest.fn().mockResolvedValue(loaderResponse) };
    const input = createMockInput({
      modules: { '_expo/loaders/response-route.js': loaderModule },
    });
    const env = createEnvironment(input);

    const result = await env.getLoaderData(
      new Request('http://localhost/response-route'),
      createMockRoute({
        file: './response-route.tsx',
        page: '/response-route',
        namedRegex: new RegExp('^/response-route(?:/)?$'),
        loader: '_expo/loaders/response-route.js',
      })
    );

    expect(result).toBeInstanceOf(Response);
    expect(result.headers.get('X-Custom')).toBe('value');
    expect(await result.json()).toEqual(responseData);
  });
});

type PartialRoute = Partial<RouteInfo<string>>;

function createMockManifest({
  htmlRoutes = [],
  apiRoutes = [],
  notFoundRoutes = [],
  redirects = [],
  rewrites = [],
  ...rest
}: {
  htmlRoutes?: PartialRoute[];
  apiRoutes?: PartialRoute[];
  notFoundRoutes?: PartialRoute[];
  redirects?: PartialRoute[];
  rewrites?: PartialRoute[];
  middleware?: MiddlewareInfo;
  rendering?: RenderingConfiguration;
  assets?: AssetInfo;
} = {}): RawManifest {
  return {
    htmlRoutes: htmlRoutes.map(createMockRoute),
    apiRoutes: apiRoutes.map(createMockRoute),
    notFoundRoutes: notFoundRoutes.map(createMockRoute),
    redirects: redirects.map(createMockRoute),
    rewrites: rewrites.map(createMockRoute),
    ...rest,
  };
}

it('passes the matched route and params to the SSR renderer', async () => {
  const mockSSRModule = createMockSSRModule();
  const input = createMockInput({
    manifest: {
      rendering: { mode: 'ssr', file: '_expo/server/render.js' },
      assets: { css: [], js: [] },
    },
    modules: { '_expo/server/render.js': mockSSRModule },
  });
  const env = createEnvironment(input);

  await env.getHtml(
    new Request('http://localhost/posts/123?draft=true'),
    createMockRoute({
      file: './posts/[id].tsx',
      page: '/posts/[id]',
      namedRegex: new RegExp('^/posts/(?<id>[^/]+?)(?:/)?$'),
      routeKeys: { id: 'id' },
    })
  );
  await env.getHtml(
    new Request('http://localhost/missing'),
    createMockRoute({
      file: './+not-found.tsx',
      page: '/+not-found',
      namedRegex: new RegExp('^(?:/(?<notfound>.+?))?(?:/)?$'),
      routeKeys: { notfound: 'not-found' },
      generated: true,
    })
  );

  expect(mockSSRModule.getStreamingContent).toHaveBeenNthCalledWith(
    1,
    expect.any(URL),
    expect.objectContaining({
      route: { file: './posts/[id].tsx', page: '/posts/[id]' },
      params: { id: '123' },
    })
  );
  expect(mockSSRModule.getStreamingContent).toHaveBeenNthCalledWith(
    2,
    expect.any(URL),
    expect.objectContaining({
      route: { file: './+not-found.tsx', page: '/+not-found', generated: true },
      params: { 'not-found': 'missing' },
    })
  );
});

function createMockInput({
  files = {},
  modules = {},
  manifest = {},
  isDevelopment = false,
}: {
  files?: Record<string, string | null>;
  modules?: Record<string, unknown>;
  manifest?: Parameters<typeof createMockManifest>[0];
  isDevelopment?: boolean;
} = {}) {
  return {
    readText: jest.fn().mockImplementation((path: string) => Promise.resolve(files[path] ?? null)),
    readJson: jest.fn().mockResolvedValue(createMockManifest(manifest)),
    loadModule: jest
      .fn()
      .mockImplementation((path: string) => Promise.resolve(modules[path] ?? null)),
    isDevelopment,
  };
}

function createMockRoute<T extends string | RegExp = string>(
  overrides?: Partial<RouteInfo<T>>
): RouteInfo<T> {
  return {
    file: '',
    page: '',
    namedRegex: '' as T,
    routeKeys: {},
    ...overrides,
  };
}

function createMockLegacySSRModule(
  overrides: Partial<LegacyServerRenderModule> = {}
): LegacyServerRenderModule {
  return {
    getStaticContent: jest.fn().mockResolvedValue('<html>Legacy SSR content</html>'),
    ...overrides,
  };
}

function createMockSSRModule(overrides: Partial<ServerRenderModule> = {}): ServerRenderModule {
  return {
    resolveMetadata: jest.fn().mockResolvedValue(null),
    getStreamingContent: jest
      .fn()
      .mockResolvedValue(createMockHtmlStream('<html>SSR content</html>')),
    ...overrides,
  };
}

function createMockHtmlStream(html: string): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(html));
      controller.close();
    },
  });
}
