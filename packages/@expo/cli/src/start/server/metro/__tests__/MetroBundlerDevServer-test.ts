import { getConfig } from '@expo/config';
import type { SerializerParameters } from '@expo/metro-config/build/serializer/withExpoSerializers';
import type { ChangeEvent } from '@expo/metro/metro-file-map/flow-types';
import { ImmutableRequest } from 'expo-server/private';
import { fs, vol } from 'memfs';

import type { ExportAssetMap } from '../../../../export/saveAssets';
import { getEnvFiles, reloadEnvFiles } from '../../../../utils/nodeEnv';
import type { BundlerStartOptions } from '../../BundlerDevServer';
import { getPlatformBundlers } from '../../platformBundlers';
import { MetroBundlerDevServer } from '../MetroBundlerDevServer';
import { createRouteHandlerMiddleware } from '../createServerRouteMiddleware';
import { instantiateMetroAsync } from '../instantiateMetro';
import { HAS_LOGGED_SYMBOL, IS_METRO_BUNDLE_ERROR_SYMBOL } from '../metroErrorInterface';
import { warnInvalidWebOutput } from '../router';
import { observeAnyFileChanges, observeFileChanges } from '../waitForMetroToObserveTypeScriptFile';

jest.mock('../waitForMetroToObserveTypeScriptFile', () => ({
  observeAnyFileChanges: jest.fn(),
  observeFileChanges: jest.fn(),
}));
jest.mock('../../../../utils/nodeEnv', () => ({
  getEnvFiles: jest.fn(() => []),
  reloadEnvFiles: jest.fn(),
}));
jest.mock('../router', () => {
  return {
    ...jest.requireActual<any>('../router'),
    // Prevent memoization between tests
    hasWarnedAboutApiRoutes() {
      return false;
    },
    warnInvalidWebOutput: jest.fn(),
  };
});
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
jest.mock('../instantiateMetro', () => ({
  instantiateMetroAsync: jest.fn(async () => ({
    metro: { _config: {}, _bundler: {} },
    middleware: { use: jest.fn() },
    server: { listen: jest.fn(), close: jest.fn() },
  })),
}));

jest.mock('../createServerRouteMiddleware', () => ({
  createRouteHandlerMiddleware: jest.fn(() => jest.fn()),
}));

jest.mock('../../middleware/mutations');
jest.mock('../../../../log');

beforeEach(() => {
  vol.reset();
  delete process.env.REACT_NATIVE_PACKAGER_HOSTNAME;
  delete process.env.EXPO_PACKAGER_PROXY_URL;
});

const htmlRoute = {
  file: './posts/[postId].tsx',
  page: '/posts/[postId]',
  namedRegex: /^\/posts\/(?<postId>[^/]+?)\/?$/i,
  routeKeys: { postId: 'postId' },
};

const rawServerManifest = {
  apiRoutes: [],
  htmlRoutes: [
    {
      file: './posts/[postId].tsx',
      page: '/posts/[postId]',
      namedRegex: '^/posts/(?<postId>[^/]+?)/?$',
      routeKeys: { postId: 'postId' },
    },
  ],
  notFoundRoutes: [],
  redirects: [],
  rewrites: [],
};

function createDevServerForStaticPageTests() {
  vol.fromJSON(
    {
      '/index.js': '',
      '/package.json': JSON.stringify({ main: 'index.js' }),
    },
    '/'
  );

  const devServer = new MetroBundlerDevServer(
    '/',
    getPlatformBundlers('/', { web: { bundler: 'metro' } })
  );
  devServer['instanceMetroOptions'] = {
    mode: 'development',
    isExporting: false,
    clientBoundaries: [],
    baseUrl: '',
    reactCompiler: false,
    routerRoot: 'app',
    asyncRoutes: false,
  };
  devServer['getDevServerUrlOrAssert'] = jest.fn(() => 'http://localhost:8081');
  return devServer;
}

describe('Metro error reporting', () => {
  const formats = [
    'artifacts',
    'workers',
    'single bundle',
    'custom conventional',
    'invalid',
    'missing entry',
    'invalid client',
    'invalid map',
    'invalid artifacts',
  ];
  it.each(formats)(
    'reports only the final outcome after validating serializer output (%s)',
    async (format) => {
      const valid = ![
        'invalid',
        'missing entry',
        'invalid client',
        'invalid map',
        'invalid artifacts',
      ].includes(format);
      const devServer = createDevServerForStaticPageTests();
      const update = jest.fn();
      const revision = {
        id: 'revision',
        date: new Date(),
        prepend: [],
        graph: { dependencies: new Map(), transformOptions: { platform: 'web' } },
      };
      devServer['metro'] = {
        _config: {
          projectRoot: '/app',
          transformer: { asyncRequireModulePath: 'asyncRequire' },
          serializer: {
            getModulesRunBeforeMainModule: () => [],
            getRunModuleStatement: (id: number) => `__r(${id});`,
          },
          server: {},
        },
        _createModuleId: (file: string) => (file === '/app/index.js' ? 1 : 0),
        _reporter: { update },
        _shouldAddModuleToIgnoreList: () => false,
        _resolveRelativePath: async () => '/app/asyncRequire.js',
        getNewBuildNumber: () => 1,
        getBundler: () => ({
          updateGraph: async () => ({ revision, delta: { reset: true, added: new Map() } }),
        }),
      } as any;
      devServer['getMetroRevision'] = jest.fn().mockResolvedValue(revision);
      devServer['getMetroSerializer'] = jest
        .fn()
        .mockReturnValue(async (...[_entry, _pre, _graph, options]: SerializerParameters) =>
          format === 'invalid artifacts'
            ? { artifacts: null }
            : format === 'invalid map'
              ? { code: 'module.exports = {};', map: '{' }
              : format === 'missing entry'
                ? { artifacts: [] }
                : format === 'single bundle' || format === 'custom conventional'
                  ? {
                      code:
                        format === 'custom conventional'
                          ? `${options.getRunModuleStatement(0, '')}\n${options.getRunModuleStatement(1, '')}\n// Custom serializer footer\n//# sourceMappingURL=original.map\n//# debugId=original-id`
                          : 'module.exports = { custom: true };',
                      map: JSON.stringify({ version: 3, sources: [], names: [], mappings: '' }),
                    }
                  : valid
                    ? {
                        artifacts:
                          format === 'workers'
                            ? [
                                {
                                  type: 'js',
                                  filename: 'worker.js',
                                  source: 'worker',
                                  metadata: { isAsync: true },
                                },
                                { type: 'map', filename: 'worker.js.map', source: 'worker map' },
                                {
                                  type: 'js',
                                  filename: 'hello.js',
                                  source: 'code',
                                  metadata: { isAsync: false },
                                },
                                { type: 'map', filename: 'hello.js.map', source: 'entry map' },
                              ]
                            : [{ type: 'js', source: 'code' }],
                        assets: [],
                      }
                    : {}
        );
      const result = devServer['_bundleDirectAsync']('/app/index.js', {
        transformOptions: {
          dev: true,
          minify: false,
          platform: 'web',
          customTransformOptions: { environment: format === 'invalid client' ? 'client' : 'node' },
          type: 'module',
          unstable_transformProfile: 'default',
        },
        resolverOptions: { customResolverOptions: {}, dev: true },
        graphOptions: { lazy: false, shallow: false },
        serializerOptions: {
          output: format === 'custom conventional' ? undefined : 'static',
          entryFilename: 'hello.js',
          includeSourceMaps: true,
        } as any,
      });
      if (valid) {
        await expect(result).resolves.toMatchObject(
          format === 'single bundle'
            ? {
                bundle: expect.stringContaining('module.exports = { custom: true };'),
                artifacts: expect.arrayContaining([
                  expect.objectContaining({ filename: 'hello.js', type: 'js' }),
                  expect.objectContaining({ filename: 'hello.js.map', type: 'map' }),
                ]),
              }
            : format === 'custom conventional'
              ? {
                  bundle:
                    '__r(0);\nmodule.exports = __r(1);\n// Custom serializer footer\n//# sourceMappingURL=original.map\n//# debugId=original-id',
                  metadata: expect.objectContaining({ reactServerReferences: [] }),
                }
              : format === 'workers'
                ? { bundle: 'code', map: 'entry map' }
                : { bundle: 'code' }
        );
        expect(update.mock.calls.map(([event]) => event.type)).toEqual([
          'bundle_build_started',
          'bundle_build_done',
        ]);
      } else {
        if (format === 'invalid map') await expect(result).rejects.toBeInstanceOf(SyntaxError);
        await expect(result).rejects.toMatchObject({
          message:
            format === 'invalid map'
              ? expect.any(String)
              : format === 'invalid artifacts'
                ? 'Serializer did not return expected format. Expected an array of serializer artifacts.'
                : format === 'invalid client'
                  ? expect.stringContaining('Serializer did not return expected format')
                  : format === 'missing entry'
                    ? 'Expected one server bundle. Server bundle splitting is not supported.'
                    : 'Serializer did not return expected format. Expected serializer artifacts, JavaScript, or a { code, map } bundle.',
          [IS_METRO_BUNDLE_ERROR_SYMBOL]: true,
        });
        expect(update.mock.calls.map(([event]) => event.type)).toEqual([
          'bundle_build_started',
          'bundle_build_failed',
          'bundling_error',
        ]);
      }
    }
  );

  it.each(['bundleApiRoute', 'bundleLoader'] as const)(
    '%s preserves reporting flags when wrapping an error',
    async (method) => {
      const devServer = createDevServerForStaticPageTests();
      const error = Object.assign(new Error('transform failed'), {
        [IS_METRO_BUNDLE_ERROR_SYMBOL]: true,
        [HAS_LOGGED_SYMBOL]: true,
      });
      devServer['ssrLoadModuleContents'] = jest.fn().mockRejectedValue(error);
      await expect(devServer[method]('/app/index.ts', { platform: 'web' })).rejects.toMatchObject({
        [IS_METRO_BUNDLE_ERROR_SYMBOL]: true,
        [HAS_LOGGED_SYMBOL]: true,
      });
    }
  );

  it('preserves reporting flags when loader execution wraps a bundle failure', async () => {
    const devServer = createDevServerForStaticPageTests();
    const error = Object.assign(new Error('transform failed'), {
      [IS_METRO_BUNDLE_ERROR_SYMBOL]: true,
      [HAS_LOGGED_SYMBOL]: true,
    });
    devServer['ssrLoadModule'] = jest.fn().mockRejectedValue(error);
    await expect(
      devServer.executeServerDataLoaderAsync(new URL('http://localhost/'), {
        file: 'index.ts',
        params: {},
      } as any)
    ).rejects.toMatchObject({
      [IS_METRO_BUNDLE_ERROR_SYMBOL]: true,
      [HAS_LOGGED_SYMBOL]: true,
    });
  });
});

async function getStartedDevServer(options: Partial<BundlerStartOptions> = {}) {
  const devServer = new MetroBundlerDevServer(
    '/',
    getPlatformBundlers('/', { web: { bundler: 'metro' } })
  );
  // Tested in the superclass
  devServer['postStartAsync'] = jest.fn(async () => {});
  devServer['startImplementationAsync'] = jest.fn(devServer['startImplementationAsync']);
  // The port is always resolved by the caller before the dev server starts.
  await devServer.startAsync({ location: {}, port: 3000, ...options });
  return devServer;
}

describe('getStaticRenderFunctionAsync', () => {
  afterEach(() => {
    jest.mocked(getConfig).mockReturnValue({
      pkg: {},
      exp: { sdkVersion: '45.0.0', name: 'my-app', slug: 'my-app' },
    } as unknown as ReturnType<typeof getConfig>);
  });

  it('uses static streaming for static export', async () => {
    jest.mocked(getConfig).mockReturnValue({
      pkg: {},
      exp: {
        name: 'test',
        slug: 'test',
        web: { output: 'static' },
      },
    } as unknown as ReturnType<typeof getConfig>);

    const devServer = createDevServerForStaticPageTests();
    const getStreamingContent = jest.fn(async () => '<html>streamed SSG</html>');
    const resolvedMetadata = { metadata: { title: 'Post 123' }, headNodes: ['Post 123'] };
    const resolveMetadata = jest.fn(async () => resolvedMetadata);
    devServer['ssrLoadModule'] = jest.fn(async () => ({
      getStreamingContent,
      resolveMetadata,
      getManifest: async () => ({ screens: {} }),
      getBuildTimeServerManifestAsync: async () => rawServerManifest,
    })) as unknown as (typeof devServer)['ssrLoadModule'];

    const { renderAsync } = await devServer.getStaticRenderFunctionAsync();
    const options = {
      hydrate: true,
      loader: { data: { postId: '123' } },
      assets: { css: [{ type: 'css' as const, href: '/app.css' }], js: ['/app.js'] },
    };
    const runtimeRoute = { contextKey: './posts/[postId].tsx' } as any;
    await expect(renderAsync('/posts/123', runtimeRoute, options)).resolves.toBe(
      '<html>streamed SSG</html>'
    );

    expect(resolveMetadata).toHaveBeenCalledWith({
      route: { file: './posts/[postId].tsx', page: '/posts/[postId]' },
      request: undefined,
      params: { postId: '123' },
    });
    expect(getStreamingContent).toHaveBeenCalledWith(new URL('http://localhost:8081/posts/123'), {
      ...options,
      metadata: resolvedMetadata,
      route: { file: './posts/[postId].tsx', page: '/posts/[postId]' },
      params: { postId: '123' },
      output: 'static',
    });

    const metadataError = new Error('metadata failed');
    resolveMetadata.mockRejectedValueOnce(metadataError);
    await expect(renderAsync('/posts/456', runtimeRoute, options)).rejects.toBe(metadataError);
    expect(getStreamingContent).toHaveBeenCalledTimes(1);

    resolveMetadata.mockClear();
    await renderAsync('/+not-found', { internal: true } as any, options);
    expect(resolveMetadata).not.toHaveBeenCalled();
    expect(getStreamingContent).toHaveBeenLastCalledWith(
      new URL('http://localhost:8081/+not-found'),
      {
        ...options,
        route: { file: undefined, page: '/+not-found', generated: true },
        params: {},
        output: 'static',
      }
    );
  });

  it('evaluates a loader bundle once for all pages of a route', async () => {
    jest.mocked(getConfig).mockReturnValue({
      pkg: {},
      exp: {
        name: 'test',
        slug: 'test',
        web: { output: 'static' },
      },
    } as unknown as ReturnType<typeof getConfig>);

    const devServer = createDevServerForStaticPageTests();
    const loader = jest.fn(async (_request: unknown, params: Record<string, string>) => params);
    const ssrLoadModule = jest.fn(
      async (_filePath: string, options?: { isLoaderBundle?: boolean }) =>
        options?.isLoaderBundle
          ? { loader }
          : {
              getManifest: async () => ({ screens: {} }),
              getBuildTimeServerManifestAsync: async () => rawServerManifest,
            }
    );
    devServer['ssrLoadModule'] = ssrLoadModule as unknown as (typeof devServer)['ssrLoadModule'];

    const { createLoaderExecutor } = await devServer.getStaticRenderFunctionAsync();
    const executeLoaderAsync = createLoaderExecutor('/app/posts/[postId].tsx');
    const runtimeRoute = { contextKey: './posts/[postId].tsx' } as any;
    const responses = await Promise.all([
      executeLoaderAsync('/posts/1', runtimeRoute),
      executeLoaderAsync('/posts/2', runtimeRoute),
    ]);

    await expect(Promise.all(responses.map((response) => response?.json()))).resolves.toEqual([
      { postId: '1' },
      { postId: '2' },
    ]);
    expect(ssrLoadModule.mock.calls.filter(([, options]) => options?.isLoaderBundle)).toHaveLength(
      1
    );
  });
});

describe('startAsync', () => {
  it.each([
    { output: 'static', pkg: {}, routeHandlerCalls: 0 },
    { output: 'server', pkg: {}, routeHandlerCalls: 0 },
    {
      output: 'static',
      pkg: { dependencies: { 'expo-router': '*' } },
      routeHandlerCalls: 1,
    },
    {
      output: 'server',
      pkg: { main: 'custom-entry.js', dependencies: { 'expo-router': '*' } },
      routeHandlerCalls: 1,
    },
    {
      output: 'server',
      pkg: { devDependencies: { 'expo-router': '*' } },
      routeHandlerCalls: 1,
    },
    {
      output: 'single',
      pkg: { dependencies: { 'expo-router': '*' } },
      routeHandlerCalls: 0,
    },
  ] as const)(
    'uses the Router handler $routeHandlerCalls times for $output output and $pkg',
    async ({ output, pkg, routeHandlerCalls }) => {
      jest.mocked(getConfig).mockReturnValue({
        pkg,
        exp: { name: 'test', slug: 'test', web: { output } },
      } as ReturnType<typeof getConfig>);
      jest.mocked(createRouteHandlerMiddleware).mockClear();

      await getStartedDevServer();

      expect(createRouteHandlerMiddleware).toHaveBeenCalledTimes(routeHandlerCalls);
    }
  );

  it(`starts metro`, async () => {
    const devServer = await getStartedDevServer();

    expect(devServer['postStartAsync']).toHaveBeenCalled();

    expect(devServer.getInstance()).toEqual({
      location: {
        host: 'localhost',
        port: 3000,
        protocol: 'http',
        url: 'http://localhost:3000',
      },
      middleware: {
        use: expect.any(Function),
      },
      server: {
        close: expect.any(Function),
        listen: expect.any(Function),
      },
    });

    expect(instantiateMetroAsync).toHaveBeenCalled();
    expect(instantiateMetroAsync).toHaveBeenCalledWith(
      devServer,
      expect.objectContaining({ port: 3000 }),
      expect.objectContaining({
        devToolsPluginManager: devServer['devToolsPluginManager'],
      })
    );
  });

  it(`listens on 127.0.0.1 with --localhost`, async () => {
    const devServer = await getStartedDevServer({ location: { hostType: 'localhost' } });

    expect(instantiateMetroAsync).toHaveBeenLastCalledWith(
      devServer,
      expect.objectContaining({ host: '127.0.0.1' }),
      expect.anything()
    );
  });

  it(`reports the resolved port, not the port the socket came back with`, async () => {
    jest.mocked(instantiateMetroAsync).mockResolvedValueOnce({
      metro: { _config: {}, _bundler: {} },
      middleware: { use: jest.fn() },
      server: { listen: jest.fn(), close: jest.fn() },
      address: { protocol: 'http', address: 'localhost', family: 'ipv4', port: 9999 },
    } as any);

    const devServer = await getStartedDevServer({ port: 3000 });

    expect(devServer.getInstance()!.location.port).toBe(3000);
    expect(devServer.getInstance()!.location.url).toBe('http://localhost:3000');
    expect(devServer.getUrlCreator().constructUrl({ hostType: 'localhost' })).toBe(
      'http://127.0.0.1:3000'
    );
  });
});

describe('watchEnvironmentVariables', () => {
  it('keeps the Metro mode when env files reload', async () => {
    const devServer = new MetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    devServer['instance'] = { server: {} } as any;
    devServer['metro'] = {} as any;
    devServer['instanceMetroOptions'] = { mode: 'production' };

    await devServer.watchEnvironmentVariables();

    expect(getEnvFiles).toHaveBeenCalledWith('/', 'production');
    jest.mocked(observeFileChanges).mock.calls[0]![2]();
    expect(reloadEnvFiles).toHaveBeenCalledWith('/', 'production');
  });
});

describe('watchConfig', () => {
  let watchFile: jest.SpyInstance;

  beforeEach(() => {
    watchFile = jest.spyOn(fs, 'watchFile').mockImplementation(() => ({ unref: jest.fn() }) as any);
  });

  afterEach(() => {
    watchFile.mockRestore();
  });

  // Every file that `@expo/metro-config/src/config/resolveMetroUserConfig.ts` can load a Metro config from.
  it.each([
    'metro.config.js',
    'metro.config.cjs',
    'metro.config.mjs',
    'metro.config.json',
    'metro.config.ts',
    'metro.config.cts',
    'metro.config.mts',
    '.config/metro.js',
    '.config/metro.ts',
  ])('watches %s for changes', (configFile) => {
    vol.fromJSON({ [`/${configFile}`]: '' }, '/');
    const devServer = new MetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );

    devServer['watchConfig']();

    expect(watchFile).toHaveBeenCalledWith(`/${configFile}`, expect.any(Function));
  });

  it('does not watch rn-cli.config.js, which `@expo/metro-config` never loads', () => {
    vol.fromJSON({ '/rn-cli.config.js': '' }, '/');
    const devServer = new MetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );

    devServer['watchConfig']();

    expect(watchFile).not.toHaveBeenCalled();
  });
});

describe('API Route output warning', () => {
  beforeEach(() => {
    vol.reset();
    jest.mocked(getConfig).mockClear();
    jest.mocked(warnInvalidWebOutput).mockClear();
  });

  async function mockMetroStatic({ routerRoot }: { routerRoot?: string } = {}) {
    vol.fromJSON(
      {
        'node_modules/expo-router/package.json': JSON.stringify({}),
      },
      '/'
    );
    jest.mocked(getConfig).mockReturnValue({
      // @ts-expect-error
      exp: {
        web: {
          bundler: 'metro',
          output: 'static',
        },
        extra: routerRoot != null ? { router: { root: routerRoot } } : undefined,
      },
      pkg: { dependencies: { 'expo-router': '*' } },
    });
  }
  async function setupDevServer() {
    let pCallback: ((events: ChangeEvent) => void | Promise<void>) | null = null;
    jest
      .mocked(observeAnyFileChanges)
      .mockClear()
      .mockImplementationOnce((server, callback) => {
        pCallback = callback;
        return jest.fn();
      });
    const devServer = await getStartedDevServer();

    expect(devServer['postStartAsync']).toHaveBeenCalled();
    expect(devServer['startImplementationAsync']).toHaveBeenCalled();

    expect(observeAnyFileChanges).toHaveBeenCalled();
    expect(pCallback).toBeDefined();
    return pCallback!;
  }

  it(`warns when output is not server and an API route is created`, async () => {
    mockMetroStatic();
    const callback = await setupDevServer();
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [['app/foo+api.ts', { isSymlink: false }]],
        modifiedFiles: [],
        removedFiles: [],
      },
      pluginChanges: new Map(),
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).toHaveBeenCalled();
  });

  it(`warns when an API route is created under a router root with a trailing slash`, async () => {
    mockMetroStatic({ routerRoot: 'src/app/' });
    const callback = await setupDevServer();
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [['src/app/foo+api.ts', { isSymlink: false }]],
        modifiedFiles: [],
        removedFiles: [],
      },
      pluginChanges: new Map(),
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).toHaveBeenCalled();
  });

  it(`does not warn about invalid output when API route is being deleted`, async () => {
    mockMetroStatic();
    const callback = await setupDevServer();
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [],
        modifiedFiles: [],
        removedFiles: [['app/foo+api.ts', { isSymlink: false }]],
      },
      pluginChanges: new Map(),
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).not.toHaveBeenCalled();

    // Sanity to ensure test works — adding an API route should warn.
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [['app/foo+api.ts', { isSymlink: false }]],
        modifiedFiles: [],
        removedFiles: [],
      },
      pluginChanges: new Map(),
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).toHaveBeenCalled();
  });

  it(`does not warn about invalid output when file is not a valid API route`, async () => {
    mockMetroStatic();
    const callback = await setupDevServer();
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [['app/foo.ts', { isSymlink: false }]],
        modifiedFiles: [],
        removedFiles: [],
      },
      pluginChanges: new Map(),
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).not.toHaveBeenCalled();
  });

  it.each([['../other/foo+api.js'], ['apple/foo+api.js']])(
    `does not warn about invalid output when file is outside of routes directory (%s)`,
    async (filePath) => {
      mockMetroStatic();
      const callback = await setupDevServer();
      callback({
        changes: {
          addedDirectories: [],
          removedDirectories: [],
          addedFiles: [[filePath, { isSymlink: false }]],
          modifiedFiles: [],
          removedFiles: [],
        },
        pluginChanges: new Map(),
        rootDir: '/',
      });
      expect(warnInvalidWebOutput).not.toHaveBeenCalled();
    }
  );
});

describe('getStaticPageAsync', () => {
  beforeEach(() => {
    jest.mocked(getConfig).mockReturnValue({
      pkg: {},
      exp: {
        name: 'test',
        slug: 'test',
        web: {
          output: 'server',
        },
      },
    } as unknown as ReturnType<typeof getConfig>);
  });

  it('returns a ReadableStream for server output', async () => {
    const devServer = createDevServerForStaticPageTests();
    const stream = new ReadableStream<Uint8Array>();
    const getStreamingContent = jest.fn(async () => stream);
    const resolveMetadata = jest.fn(async () => null);
    const ssrLoadModule = jest.fn(async () => ({
      getStreamingContent,
      resolveMetadata,
    }));
    const getStaticResourcesAsync = jest.fn(async () => ({
      artifacts: [
        {
          type: 'css-external',
          filename: 'https://example.com/font.css',
          originFilename: 'app/global.css',
          source: '',
          metadata: {},
        },
        {
          type: 'css',
          filename: '_expo/static/css/app.css',
          originFilename: 'app/global.css',
          source: 'body { color: red; }',
          metadata: { hmrId: 'app_global_css' },
        },
        {
          type: 'css-external',
          filename: 'https://example.com/route.css',
          originFilename: 'app/route.css',
          source: '',
          metadata: { media: 'screen' },
        },
        {
          type: 'css',
          filename: '_expo/static/css/route.css',
          originFilename: 'app/route.css',
          source: 'body { color: blue; }',
          metadata: { hmrId: 'app_route_css' },
        },
      ],
    }));

    devServer['ssrLoadModule'] = ssrLoadModule as unknown as (typeof devServer)['ssrLoadModule'];
    devServer['getStaticResourcesAsync'] = getStaticResourcesAsync as any;

    const request = new ImmutableRequest(new Request('http://localhost:8081/posts/123'));
    const result = await devServer['getStaticPageAsync']('/posts/123', htmlRoute, request);

    expect(result).toEqual({ content: stream });
    expect(ssrLoadModule).toHaveBeenCalledWith(
      require.resolve('@expo/router-server/node/render.js'),
      {
        environment: 'node',
        minify: false,
        isExporting: false,
        platform: 'web',
      }
    );
    expect(getStreamingContent).toHaveBeenCalledWith(new URL('http://localhost:8081/posts/123'), {
      loader: undefined,
      metadata: null,
      request,
      route: { file: './posts/[postId].tsx', page: '/posts/[postId]' },
      params: { postId: '123' },
      assets: {
        css: [
          { type: 'external', href: 'https://example.com/font.css', media: undefined },
          { type: 'inline', source: 'body { color: red; }', hmrId: 'app_global_css' },
          { type: 'external', href: 'https://example.com/route.css', media: 'screen' },
          { type: 'inline', source: 'body { color: blue; }', hmrId: 'app_route_css' },
        ],
        js: [expect.stringContaining('/index.bundle?')],
      },
    });
  });

  it.each([false, true])(
    'renders development SSG without request data (incoming request: %s)',
    async (hasRequest) => {
      jest.mocked(getConfig).mockReturnValue({
        pkg: {},
        exp: {
          name: 'test',
          slug: 'test',
          web: { output: 'static' },
        },
      } as unknown as ReturnType<typeof getConfig>);

      const devServer = createDevServerForStaticPageTests();
      const getStreamingContent = jest.fn(async () => '<html>streamed SSG</html>');
      const resolvedMetadata = { metadata: { title: 'Post 123' }, headNodes: ['Post 123'] };
      const resolveMetadata = jest.fn(async () => resolvedMetadata);
      devServer['ssrLoadModule'] = jest.fn(async () => ({
        getStreamingContent,
        resolveMetadata,
      })) as unknown as (typeof devServer)['ssrLoadModule'];
      devServer['getStaticResourcesAsync'] = jest.fn(async () => ({ artifacts: [] })) as any;
      devServer.executeServerDataLoaderAsync = jest.fn(async () =>
        Response.json({ postId: '123' })
      ) as any;

      const request = hasRequest
        ? new ImmutableRequest(new Request('http://localhost:8081/posts/123'))
        : undefined;
      const result = await devServer['getStaticPageAsync']('/posts/123', htmlRoute, request);

      expect(result).toEqual({ content: '<html>streamed SSG</html>', resources: [] });
      expect(resolveMetadata).toHaveBeenCalledWith({
        route: { file: './posts/[postId].tsx', page: '/posts/[postId]' },
        request: undefined,
        params: { postId: '123' },
      });
      expect(devServer.executeServerDataLoaderAsync).toHaveBeenCalledWith(
        new URL('http://localhost:8081/posts/123'),
        expect.objectContaining({ params: { postId: '123' } }),
        undefined
      );
      expect(getStreamingContent).toHaveBeenCalledWith(new URL('http://localhost:8081/posts/123'), {
        loader: { data: { postId: '123' } },
        metadata: resolvedMetadata,
        route: { file: './posts/[postId].tsx', page: '/posts/[postId]' },
        params: { postId: '123' },
        output: 'static',
        hydrate: false,
        assets: {
          css: [],
          js: [expect.stringContaining('/index.bundle?')],
          favicon: undefined,
        },
      });
    }
  );

  it.each([
    ['static', '/_sitemap', 'expo-router/build/views/Sitemap.js'],
    ['static', '/missing', 'expo-router/build/views/Unmatched.js'],
    ['server', '/_sitemap', 'expo-router/build/views/Sitemap.js'],
    ['server', '/missing', 'expo-router/build/views/Unmatched.js'],
  ])('%s output renders generated route %s', async (output, pathname, file) => {
    jest.mocked(getConfig).mockReturnValue({
      pkg: {},
      exp: { name: 'test', slug: 'test', web: { output } },
    } as unknown as ReturnType<typeof getConfig>);

    const devServer = createDevServerForStaticPageTests();
    const html = '<html>Generated route</html>';
    devServer['ssrLoadModule'] = jest.fn(async () => ({
      getStreamingContent: async () => (output === 'server' ? new Response(html).body : html),
      resolveMetadata: async ({ route }: { route: { file: string } }) => {
        throw new Error(`Cannot find module '${route.file}' in the app context`);
      },
    })) as unknown as (typeof devServer)['ssrLoadModule'];
    devServer['getStaticResourcesAsync'] = jest.fn(async () => ({ artifacts: [] })) as any;

    const { content } = await devServer['getStaticPageAsync'](
      pathname,
      { file, page: pathname, generated: true, routeKeys: {}, namedRegex: /^\/.*$/ },
      output === 'server'
        ? new ImmutableRequest(new Request(`http://localhost:8081${pathname}`))
        : undefined
    );

    expect(typeof content === 'string' ? content : await new Response(content).text()).toBe(html);
  });

  it('normalizes loader Response data and passes dynamic params to metadata', async () => {
    jest.mocked(getConfig).mockReturnValue({
      pkg: {},
      exp: {
        name: 'test',
        slug: 'test',
        web: {
          output: 'server',
        },
      },
    } as unknown as ReturnType<typeof getConfig>);

    const devServer = createDevServerForStaticPageTests();
    devServer.executeServerDataLoaderAsync = jest.fn(async () =>
      Response.json({ postId: '123' })
    ) as any;
    const request = new ImmutableRequest(new Request('http://localhost:8081/posts/123'));
    const resolveMetadata = jest.fn(async () => ({ headNodes: [] }));

    const result = await devServer['getDevServerRenderOptionsAsync']({
      location: new URL('http://localhost:8081/posts/123'),
      route: htmlRoute,
      request,
      resolveMetadata: resolveMetadata as any,
    });

    expect(result).toEqual({
      params: { postId: '123' },
      route: { file: './posts/[postId].tsx', page: '/posts/[postId]' },
      metadata: { headNodes: [] },
      loader: {
        data: { postId: '123' },
      },
    });
    expect(resolveMetadata).toHaveBeenCalledWith({
      route: {
        file: './posts/[postId].tsx',
        page: '/posts/[postId]',
      },
      request,
      params: { postId: '123' },
    });
  });

  it('throws when streaming SSR is missing a request', async () => {
    const devServer = createDevServerForStaticPageTests();

    await expect(devServer['getStaticPageAsync']('/posts/123', htmlRoute)).rejects.toThrow(
      'development streaming SSR requires a request'
    );
  });
});

describe('executeServerDataLoaderAsync', () => {
  it('only forwards allowlisted loader `Response` headers in SSG', async () => {
    jest.mocked(getConfig).mockReturnValue({
      pkg: {},
      exp: {
        name: 'test',
        slug: 'test',
        web: {
          output: 'static',
        },
      },
    } as unknown as ReturnType<typeof getConfig>);

    const devServer = createDevServerForStaticPageTests();
    devServer['ssrLoadModule'] = jest.fn(async () => ({
      loader: async () =>
        Response.json(
          { foo: 'bar' },
          {
            headers: {
              'Cache-Control': 'public, max-age=3600',
              'X-Custom-Header': 'test-value',
            },
          }
        ),
    })) as unknown as (typeof devServer)['ssrLoadModule'];

    const response = await devServer.executeServerDataLoaderAsync(
      new URL('http://localhost:8081/posts/123'),
      {
        file: './posts/[postId].tsx',
        contextKey: '/posts/[postId]',
        pathname: '/posts/123',
        params: { postId: '123' },
      }
    );

    expect(response?.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(response?.headers.get('X-Custom-Header')).toBeNull();
    await expect(response!.json()).resolves.toEqual({ foo: 'bar' });
  });
});

describe('loader graph invalidation', () => {
  const loaderInvalidate = [
    'sendDevCommand',
    { name: 'loader-invalidate', data: { scope: 'all' } },
  ];

  beforeEach(() => {
    vol.fromJSON({ 'node_modules/expo-router/package.json': JSON.stringify({}) }, '/');
    jest.mocked(getConfig).mockReturnValue({
      exp: { web: { bundler: 'metro', output: 'server' } },
      pkg: { dependencies: { 'expo-router': '*' } },
    } as unknown as ReturnType<typeof getConfig>);
  });

  it('sends one `loader-invalidate` only for a file in a graph with a loader', async () => {
    const { devServer, broadcastMessage, changeFiles } = await startDevServerWithFileWatcher();
    recordLoaderGraph(devServer, '/app/index.tsx', { imports: ['/lib/data.ts'] });
    recordLoaderGraph(devServer, '/app/posts.tsx', { imports: ['/lib/data.ts'] });
    recordLoaderGraph(devServer, '/app/no-loader.tsx', { hasLoader: false });

    changeFiles({ modifiedFiles: [['components/Other.tsx']] });
    changeFiles({ modifiedFiles: [['app/no-loader.tsx']] });
    changeFiles({ addedFiles: [['components/New.tsx']] });
    expect(broadcastMessage).not.toHaveBeenCalled();

    changeFiles({ modifiedFiles: [['lib/data.ts']] });
    expect(broadcastMessage.mock.calls).toEqual([loaderInvalidate]);
  });

  it.each([
    ['a new file matches a `require.context`', { addedFiles: [['data/new.ts']] }],
    ['a `package.json` file changes', { modifiedFiles: [['node_modules/pkg/package.json']] }],
    ['a symlink changes', { modifiedFiles: [['linked', { isSymlink: true }]] }],
  ] as [string, FileChanges][])('sends `loader-invalidate` when %s', async (_name, changes) => {
    const { devServer, broadcastMessage, changeFiles } = await startDevServerWithFileWatcher();
    recordLoaderGraph(devServer, '/app/index.tsx', { requireContextDirectory: '/data/' });

    changeFiles(changes);
    expect(broadcastMessage.mock.calls).toEqual([loaderInvalidate]);
  });

  it('sends `loader-invalidate` for each change until a failed loader build passes', async () => {
    const { devServer, broadcastMessage, changeFiles } = await startDevServerWithFileWatcher();
    recordLoaderGraph(devServer, '/app/index.tsx');

    devServer['markLoaderBuildFailed']('/app/index.tsx');
    changeFiles({ addedFiles: [['lib/missing.ts']] });
    expect(broadcastMessage.mock.calls).toEqual([loaderInvalidate]);

    recordLoaderGraph(devServer, '/app/index.tsx');
    changeFiles({ addedFiles: [['lib/other.ts']] });
    expect(broadcastMessage.mock.calls).toEqual([loaderInvalidate]);
  });

  type FileChange = [canonicalPath: string, metadata?: { isSymlink: boolean }];
  type FileChanges = { addedFiles?: FileChange[]; modifiedFiles?: FileChange[] };

  async function startDevServerWithFileWatcher() {
    const devServer = await getStartedDevServer();
    const emitChange = jest.mocked(observeAnyFileChanges).mock.calls[0]![1];
    devServer['metro'] = { _config: { transformer: {} } } as unknown as (typeof devServer)['metro'];
    const broadcastMessage = jest.spyOn(devServer, 'broadcastMessage').mockImplementation(() => {});

    const withMetadata = (files: FileChange[] = []) =>
      files.map(([canonicalPath, metadata = { isSymlink: false }]) => [canonicalPath, metadata]);
    const changeFiles = ({ addedFiles, modifiedFiles }: FileChanges) =>
      emitChange({
        changes: {
          addedDirectories: [],
          removedDirectories: [],
          addedFiles: withMetadata(addedFiles),
          modifiedFiles: withMetadata(modifiedFiles),
          removedFiles: [],
        },
        pluginChanges: new Map(),
        rootDir: '/',
      } as unknown as ChangeEvent);
    return { devServer, broadcastMessage, changeFiles };
  }

  function recordLoaderGraph(
    devServer: MetroBundlerDevServer,
    entryFile: string,
    {
      hasLoader = true,
      imports = [],
      requireContextDirectory,
    }: { hasLoader?: boolean; imports?: string[]; requireContextDirectory?: string } = {}
  ) {
    const entryModule = { output: hasLoader ? [{ data: { loaderReference: entryFile } }] : [] };
    const graph = {
      entryPoints: new Set([entryFile]),
      dependencies: new Map<string, { output: unknown[] }>([
        [entryFile, entryModule],
        ...imports.map((file): [string, { output: unknown[] }] => [file, { output: [] }]),
      ]),
      markModifiedContextModules(filePath: string, modifiedPaths: Set<string>) {
        if (requireContextDirectory && filePath.startsWith(requireContextDirectory)) {
          modifiedPaths.add(`${requireContextDirectory}?ctx`);
        }
      },
    };
    devServer['recordLoaderGraph'](
      entryFile,
      entryFile,
      graph as unknown as Parameters<(typeof devServer)['recordLoaderGraph']>[2]
    );
  }
});

describe('exportServerRouteAsync', () => {
  it('rejects multiple server bundles instead of dropping dependencies', async () => {
    const devServer = new MetroBundlerDevServer('/', getPlatformBundlers('/', {}));
    const entry = serverContents('entry.js');
    await expect(
      devServer['exportServerRouteAsync']({
        contents: {
          ...entry,
          artifacts: [...entry.artifacts, ...serverContents('dependency.js').artifacts],
        } as any,
        artifactFilename: 'entry.js',
        files: new Map(),
        descriptor: {},
      })
    ).rejects.toThrow('Server bundle splitting is not supported');
  });

  it('persists serializer artifacts without rewriting code, maps, or metadata', async () => {
    const devServer = new MetroBundlerDevServer('/', getPlatformBundlers('/', {}));
    const files: ExportAssetMap = new Map();
    const source =
      'module.exports = {};\n//# sourceMappingURL=render.js.map\n//# debugId=bundle-id';
    const map =
      '{ "version":3,"sources":["../shared.ts"],"names":[],"mappings":"","debugId":"bundle-id","ignoreList":[0] }';
    const filename = await devServer['exportServerRouteAsync']({
      contents: {
        src: 'unused legacy code',
        map,
        artifacts: [
          {
            type: 'js',
            filename: '_expo/server/render.js',
            source,
            originFilename: 'render.ts',
            metadata: {},
          },
          {
            type: 'map',
            filename: '_expo/server/render.js.map',
            source: map,
            originFilename: 'render.ts',
            metadata: {},
          },
        ],
      },
      artifactFilename: 'unused.js',
      files,
      includeSourceMaps: true,
      descriptor: { apiRouteId: '/hello' },
    });
    expect(filename).toBe('_expo/server/render.js');
    expect(files.get(filename)).toEqual(
      expect.objectContaining({
        contents: source,
        originFilename: 'render.ts',
        targetDomain: 'server',
        apiRouteId: '/hello',
      })
    );
    expect(files.get(filename + '.map')!.contents).toBe(map);
  });
});

it('caches API bundles by platform and output filename', async () => {
  const devServer = new MetroBundlerDevServer('/', getPlatformBundlers('/', {}));
  devServer['instanceMetroOptions'] = { isExporting: true } as any;
  jest
    .spyOn(devServer as any, 'ssrLoadModuleContents')
    .mockImplementation(async (_file, options: any) => ({
      src: `${options.platform}:${options.entryFilename}`,
    }));
  const first = await devServer['bundleApiRoute']('/hello.ts', {
    platform: 'web',
    entryFilename: 'first.js',
  });
  const second = await devServer['bundleApiRoute']('/hello.ts', {
    platform: 'web',
    entryFilename: 'second.js',
  });
  const third = await devServer['bundleApiRoute']('/hello.ts', {
    platform: 'ios',
    entryFilename: 'first.js',
  });
  expect(second?.src).toBe('web:second.js');
  expect(third?.src).toBe('ios:first.js');
  expect(
    await devServer['bundleApiRoute']('/hello.ts', { platform: 'web', entryFilename: 'first.js' })
  ).toBe(first);
});

describe('exportExpoRouterApiRoutesAsync', () => {
  it('serializes routes and middleware with their output filenames', async () => {
    const devServer = new MetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    devServer['instanceMetroOptions'] = {
      routerRoot: 'app',
    };
    jest.spyOn(devServer as any, 'getExpoRouterRoutesManifestAsync').mockResolvedValueOnce({
      apiRoutes: [
        { file: 'hello+api.ts', page: '/hello' },
        { file: 'rsc.ts', page: '/_flight/[...rsc]' },
      ],
      middleware: { file: '+middleware.ts' },
    } as any);
    jest
      .spyOn(devServer as any, 'bundleApiRoute')
      .mockImplementation(async (_file: unknown, options: any) =>
        serverContents(options.entryFilename)
      );
    const { files, manifest } = await devServer.exportExpoRouterApiRoutesAsync({
      outputDir: '_expo/functions',
      platform: 'web',
      prerenderManifest: { htmlRoutes: [] } as any,
    });
    expect(manifest.apiRoutes.map((route) => route.file)).toEqual([
      '_expo/functions/hello+api.js',
      '_expo/functions/_flight/[...rsc].js',
    ]);
    expect(manifest.middleware?.file).toBe('_expo/functions/+middleware.js');
    expect(devServer['bundleApiRoute']).toHaveBeenCalledWith('/app/hello+api.ts', {
      platform: 'web',
      entryFilename: '_expo/functions/hello+api.js',
      includeSourceMaps: false,
    });
    expect(devServer['bundleApiRoute']).toHaveBeenCalledWith('/app/+middleware.ts', {
      platform: 'web',
      entryFilename: '_expo/functions/+middleware.js',
      includeSourceMaps: false,
    });
    expect([...files.keys()]).toEqual(
      expect.arrayContaining(manifest.apiRoutes.map((route) => route.file))
    );
  });
});

it('serializes renderers and loaders with their output filenames', async () => {
  const devServer = new MetroBundlerDevServer('/', getPlatformBundlers('/', {}));
  jest
    .spyOn(devServer as any, 'ssrLoadModuleContents')
    .mockImplementation(async (_file: unknown, options: any) =>
      serverContents(options.entryFilename)
    );
  jest
    .spyOn(devServer as any, 'bundleLoader')
    .mockImplementation(async (_file: unknown, options: any) =>
      serverContents(options.entryFilename)
    );
  const files: ExportAssetMap = new Map();
  const renderer = await devServer.exportExpoRouterRenderModuleAsync({ files });
  expect(files.has('_expo/server/render.js')).toBe(true);
  expect(renderer).toBe('_expo/server/render.js');
  const loaders = await devServer.exportExpoRouterLoadersAsync({
    platform: 'web',
    entryPoints: [{ file: '/app/index.tsx', page: '/index' }],
    files,
    outputDir: '_expo/loaders',
    includeSourceMaps: false,
  });
  expect(files.has('_expo/loaders/index.js')).toBe(true);
  expect(loaders.get('/index')).toBe('_expo/loaders/index.js');
  expect(devServer['ssrLoadModuleContents']).toHaveBeenCalledWith(expect.any(String), {
    environment: 'node',
    platform: 'web',
    entryFilename: '_expo/server/render.js',
    includeSourceMaps: false,
  });
  expect(devServer['bundleLoader']).toHaveBeenCalledWith('/app/index.tsx', {
    platform: 'web',
    entryFilename: '_expo/loaders/index.js',
    includeSourceMaps: false,
  });
  expect(getConfig).not.toHaveBeenCalled();
});

function serverContents(filename: string) {
  const src = 'module.exports = {};';
  return {
    src,
    artifacts: [{ type: 'js', filename, source: src, originFilename: 'entry.ts', metadata: {} }],
  };
}

it('defaults server output extensions while preserving client requests and explicit overrides', async () => {
  for (const [environment, serverExtension, outputExtension, expected] of [
    ['node', '.cjs', undefined, '.cjs'],
    ['react-server', '.cjs', undefined, '.cjs'],
    ['client', '.cjs', undefined, undefined],
    ['node', '.js', undefined, '.js'],
    ['node', '.cjs', '.js', '.js'],
    ['client', '.cjs', '.custom', '.custom'],
  ] as const) {
    const devServer = createDevServerForStaticPageTests();
    devServer['serverOutputExtension'] = serverExtension;
    const load = jest.spyOn(devServer as any, 'metroLoadModuleContents').mockResolvedValue({
      filename: 'entry',
      bundle: 'code',
      map: '',
    });
    await devServer['ssrLoadModuleContents']('/app/index.ts', {
      environment,
      outputExtension,
      entryFilename: 'exact.bundle',
    });
    expect(load).toHaveBeenCalledWith(
      '/app/index.ts',
      expect.objectContaining({
        environment,
        outputExtension: expected,
        entryFilename: 'exact.bundle',
      })
    );
  }
});

describe('_bundleDirectAsync react-server graph cleanup', () => {
  function createReactServerDevServer({
    previousRevision,
    currentRevisionPromise,
    endGraph,
    initializeGraph,
  }: {
    previousRevision: Promise<any> | null;
    currentRevisionPromise?: Promise<any> | null;
    endGraph: jest.Mock;
    initializeGraph: jest.Mock;
  }) {
    const devServer = createDevServerForStaticPageTests();
    const bundler = {
      getRevisionByGraphId: jest
        .fn()
        .mockReturnValue(
          currentRevisionPromise !== undefined ? currentRevisionPromise : previousRevision
        ),
      endGraph,
      initializeGraph,
    };
    devServer['metro'] = {
      _config: {
        projectRoot: '/app',
        transformer: { asyncRequireModulePath: 'asyncRequire' },
        serializer: {
          getModulesRunBeforeMainModule: () => [],
          getRunModuleStatement: (id: number) => `__r(${id});`,
        },
        server: {},
      },
      _createModuleId: jest.fn(() => 1),
      _reporter: { update: jest.fn() },
      _resolveRelativePath: async () => '/app/asyncRequire.js',
      _shouldAddModuleToIgnoreList: () => false,
      getBundler: () => bundler,
      getNewBuildNumber: () => 1,
    } as any;
    devServer['getMetroRevision'] = jest.fn().mockReturnValue(previousRevision);
    devServer['getMetroSerializer'] = jest
      .fn()
      .mockReturnValue(async () => ({ artifacts: [{ type: 'js', source: 'code' }], assets: [] }));
    return { devServer, bundler };
  }

  function createRevision(id: string, graphId = 'graph-1') {
    return {
      id,
      graphId,
      date: new Date(),
      prepend: [],
      graph: { dependencies: new Map(), transformOptions: { platform: 'web' } },
    };
  }

  const reactServerBundleArgs = {
    transformOptions: {
      dev: true,
      minify: false,
      platform: 'web',
      customTransformOptions: { environment: 'react-server' },
      type: 'module' as const,
      unstable_transformProfile: 'default' as const,
    },
    resolverOptions: { customResolverOptions: {}, dev: true },
    graphOptions: { lazy: false, shallow: false },
    serializerOptions: {
      output: 'static',
      entryFilename: 'route.js',
      includeSourceMaps: false,
    } as any,
  };

  it('ends the previous graph and disconnects its SSR HMR clients before initializing a new graph', async () => {
    const callOrder: string[] = [];
    const previousRevision = createRevision('rev-1');
    const nextRevision = createRevision('rev-2');
    const revPromise = Promise.resolve(previousRevision);
    const endGraph = jest.fn().mockImplementation(async () => {
      callOrder.push('endGraph');
    });
    const initializeGraph = jest.fn().mockImplementation(async () => {
      callOrder.push('initializeGraph');
      return { revision: nextRevision, delta: { reset: true, added: new Map() } };
    });

    const { devServer } = createReactServerDevServer({
      previousRevision: revPromise,
      endGraph,
      initializeGraph,
    });

    const onClientDisconnect = jest.fn();
    devServer['hmrServer'] = { onClientDisconnect } as any;
    const staleClient = { revisionIds: ['rev-1'] } as any;
    const unrelatedClient = { revisionIds: ['rev-other'] } as any;
    devServer['ssrHmrClients'].set('http://localhost:8081/api/one.bundle', staleClient);
    devServer['ssrHmrClients'].set('http://localhost:8081/api/two.bundle', unrelatedClient);

    await expect(
      devServer['_bundleDirectAsync']('/app/api/one+api.ts', reactServerBundleArgs)
    ).resolves.toMatchObject({ bundle: 'code' });

    expect(endGraph).toHaveBeenCalledWith('graph-1');
    expect(callOrder).toEqual(['endGraph', 'initializeGraph']);
    expect(onClientDisconnect).toHaveBeenCalledTimes(1);
    expect(onClientDisconnect).toHaveBeenCalledWith(staleClient);
    expect(devServer['ssrHmrClients'].has('http://localhost:8081/api/one.bundle')).toBe(false);
    expect(devServer['ssrHmrClients'].has('http://localhost:8081/api/two.bundle')).toBe(true);
  });

  it('still initializes a new graph if the previous revision rejected or endGraph throws', async () => {
    const nextRevision = createRevision('rev-2');

    // Case 1: previous revPromise rejected
    const rejectedRev = Promise.reject(new Error('previous build failed'));
    rejectedRev.catch(() => {});
    const endGraph1 = jest.fn();
    const initGraph1 = jest.fn().mockResolvedValue({
      revision: nextRevision,
      delta: { reset: true, added: new Map() },
    });
    const { devServer: devServer1 } = createReactServerDevServer({
      previousRevision: rejectedRev,
      endGraph: endGraph1,
      initializeGraph: initGraph1,
    });

    await expect(
      devServer1['_bundleDirectAsync']('/app/api/one+api.ts', reactServerBundleArgs)
    ).resolves.toMatchObject({ bundle: 'code' });
    expect(endGraph1).not.toHaveBeenCalled();
    expect(initGraph1).toHaveBeenCalledTimes(1);

    // Case 2: endGraph throws "Graph not found" (concurrent rebuild)
    const previousRevision = createRevision('rev-1');
    const endGraph2 = jest.fn().mockRejectedValue(new Error('Graph not found'));
    const initGraph2 = jest.fn().mockResolvedValue({
      revision: nextRevision,
      delta: { reset: true, added: new Map() },
    });
    const { devServer: devServer2 } = createReactServerDevServer({
      previousRevision: Promise.resolve(previousRevision),
      endGraph: endGraph2,
      initializeGraph: initGraph2,
    });

    await expect(
      devServer2['_bundleDirectAsync']('/app/api/one+api.ts', reactServerBundleArgs)
    ).resolves.toMatchObject({ bundle: 'code' });
    expect(endGraph2).toHaveBeenCalledWith('graph-1');
    expect(initGraph2).toHaveBeenCalledTimes(1);
  });

  it('does not end a newer graph if a concurrent request already replaced the revision', async () => {
    const previousRevision = createRevision('rev-1');
    const revPromise = Promise.resolve(previousRevision);
    const newerRevPromise = Promise.resolve(createRevision('rev-2'));
    const endGraph = jest.fn();
    const initializeGraph = jest.fn().mockResolvedValue({
      revision: createRevision('rev-3'),
      delta: { reset: true, added: new Map() },
    });

    const { devServer } = createReactServerDevServer({
      previousRevision: revPromise,
      currentRevisionPromise: newerRevPromise,
      endGraph,
      initializeGraph,
    });

    await expect(
      devServer['_bundleDirectAsync']('/app/api/one+api.ts', reactServerBundleArgs)
    ).resolves.toMatchObject({ bundle: 'code' });
    expect(endGraph).not.toHaveBeenCalled();
    expect(initializeGraph).toHaveBeenCalledTimes(1);
  });
});
