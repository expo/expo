import { events } from '2g';
/**
 * Copyright © 2022 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type { ExpoConfig } from '@expo/config';
import { getConfig } from '@expo/config';
import { getMetroServerRoot, resolveRelativeEntryPoint } from '@expo/config/paths';
import { getServerRunModuleStatement } from '@expo/metro-config/build/serializer/getServerRunModuleStatement';
import { serializeServerBundleAsync } from '@expo/metro-config/build/serializer/serializeServerBundle';
import {
  getModuleReferences,
  type ModuleReferences,
  type SerialAsset,
} from '@expo/metro-config/build/serializer/serializerAssets';
import { sourceMapStringNonBlocking } from '@expo/metro-config/build/serializer/sourceMap';
import type { TransformProfile } from '@expo/metro/metro-babel-transformer';
import type { CustomResolverOptions } from '@expo/metro/metro-resolver';
import baseJSBundle from '@expo/metro/metro/DeltaBundler/Serializers/baseJSBundle';
import type {
  DeltaResult,
  SerializerOptions as MetroSerializerOptions,
  TransformInputOptions,
} from '@expo/metro/metro/DeltaBundler/types';
import type {
  default as MetroHmrServer,
  Client as MetroHmrClient,
} from '@expo/metro/metro/HmrServer';
import type { GraphRevision } from '@expo/metro/metro/IncrementalBundler';
import type MetroServer from '@expo/metro/metro/Server';
import bundleToString from '@expo/metro/metro/lib/bundleToString';
import getGraphId from '@expo/metro/metro/lib/getGraphId';
import { RESERVED_STRING } from '@expo/metro/metro/lib/reservedString';
import type { GetStreamingContentOptions } from '@expo/router-server/build/server/renderStreamingContent';
import assert from 'assert';
import chalk from 'chalk';
import type { RouteNode } from 'expo-router/build/Route';
import type { LoaderFunction } from 'expo-server';
import {
  type RouteInfo,
  type RoutesManifest,
  type ImmutableRequest,
  resolveLoaderContextKey,
} from 'expo-server/private';
import path from 'path';

import type {
  BundleAssetWithFileHashes,
  ExportAssetDescriptor,
  ExportAssetMap,
} from '../../../export/saveAssets';
import { Log } from '../../../log';
import { isPathInside } from '../../../utils/dir';
import { env } from '../../../utils/env';
import { CommandError } from '../../../utils/errors';
import { toPosixPath } from '../../../utils/filePath';
import { getEnvFiles, reloadEnvFiles } from '../../../utils/nodeEnv';
import { AndroidAppIdResolver } from '../../platforms/android/AndroidAppIdResolver';
import { AppleAppIdResolver } from '../../platforms/ios/AppleAppIdResolver';
import type { BundlerStartOptions, DevServerInstance } from '../BundlerDevServer';
import { BundlerDevServer } from '../BundlerDevServer';
import { evalMetroAndWrapFunctions, evalMetroNoHandling } from '../getStaticRenderFunctions';
import { ContextModuleSourceMapsMiddleware } from '../middleware/ContextModuleSourceMapsMiddleware';
import { CreateFileMiddleware } from '../middleware/CreateFileMiddleware';
import { DevToolsPluginMiddleware } from '../middleware/DevToolsPluginMiddleware';
import { createDomComponentsMiddleware } from '../middleware/DomComponentsMiddleware';
import { FaviconMiddleware } from '../middleware/FaviconMiddleware';
import { HistoryFallbackMiddleware } from '../middleware/HistoryFallbackMiddleware';
import { InterstitialPageMiddleware } from '../middleware/InterstitialPageMiddleware';
import { OpenHostSupportEntry, OpenMiddleware, OpenPlatform } from '../middleware/OpenMiddleware';
import { RuntimeRedirectMiddleware } from '../middleware/RuntimeRedirectMiddleware';
import { ServeStaticMiddleware } from '../middleware/ServeStaticMiddleware';
import type { ExpoMetroOptions, SerializerOptions } from '../middleware/metroOptions';
import {
  convertPathToModuleSpecifier,
  createBundleUrlPath,
  createBundleOsPath,
  getAsyncRoutesFromExpoConfig,
  getBaseUrlFromExpoConfig,
  getChunkingStrategyFromExpoConfig,
  getMetroDirectBundleOptions,
  isServerEnvironment,
} from '../middleware/metroOptions';
import { prependMiddleware } from '../middleware/mutations';
import { createInfoHandler, createOpen } from '../middleware/openHandlers';
import type { ServerNext, ServerRequest, ServerResponse } from '../middleware/server.types';
import { startTypescriptTypeGenerationAsync } from '../type-generation/startTypescriptTypeGeneration';
import type { MetroTerminalReporter } from './MetroTerminalReporter';
import { classifyBrowserSlotRoutes } from './classifyBrowserSlotRoutes';
import { getCompiledRouteGraphModuleId, registerCompiledRouteGraph } from './compiledRouteGraph';
import {
  createServerComponentsMiddleware,
  fileURLToFilePath,
} from './createServerComponentsMiddleware';
import { createRouteHandlerMiddleware } from './createServerRouteMiddleware';
import { fetchManifest, inflateManifest } from './fetchRouterManifest';
import { instantiateMetroAsync } from './instantiateMetro';
import { debugEvent } from './metroDebugEvents';
import {
  attachImportStackToRootMessage,
  dropStackIfContainsCodeFrame,
  getErrorOverlayHtmlAsync,
  HAS_LOGGED_SYMBOL,
  IS_METRO_BUNDLE_ERROR_SYMBOL,
} from './metroErrorInterface';
import { metroWatchTypeScriptFiles } from './metroWatchTypeScriptFiles';
import {
  fromRuntimeManifestRoute,
  fromServerManifestRoute,
  SSG_LOADER_HEADER_ALLOWLIST,
  type ResolvedLoaderRoute,
} from './resolveLoader';
import {
  getRouterDirectoryModuleIdWithManifest,
  hasWarnedAboutApiRoutes,
  isApiRouteConvention,
  isApiRoutesEnabled,
  isExpoRouterApp,
  warnInvalidWebOutput,
} from './router';
import { serialAssetsToStaticContentAssets } from './serializeHtml';
import { getServerEntryArtifact, persistServerArtifacts } from './serverArtifacts';
import { observeAnyFileChanges, observeFileChanges } from './waitForMetroToObserveTypeScriptFile';

export type ExpoRouterRuntimeManifest = Awaited<
  ReturnType<typeof import('@expo/router-server/build/server/render').getManifest>
>;

type SSRLoadModuleFunc = <T extends Record<string, any>>(
  filePath: string | null,
  specificOptions?: Partial<ExpoMetroOptions>,
  extras?: { hot?: boolean }
) => Promise<T>;

type LoaderRouteModule = { loader?: LoaderFunction<unknown> };

type ResolveMetadataFunction =
  typeof import('@expo/router-server/build/server/render').resolveMetadata;

/** `renderAsync` resolves the matched route and params itself. */
type StaticRenderOptions = Omit<GetStreamingContentOptions, 'route' | 'params'>;

type DevServerRenderOptions = {
  loader?: GetStreamingContentOptions['loader'];
  metadata?: Awaited<ReturnType<ResolveMetadataFunction>>;
  route: GetStreamingContentOptions['route'];
  params: Record<string, string | string[]>;
};

type MetroModuleOptions = Pick<MetroSerializerOptions, 'sourceMapUrl' | 'getSourceUrl'> & {
  unstable_transformProfile?: TransformProfile;
};

interface BundleDirectResult {
  numModifiedFiles: number;
  lastModifiedDate: Date;
  nextRevId: string;
  bundle: string;
  map: string;
  /** Defined for single-bundle output; artifacts carry these references in their own metadata. */
  metadata?: ModuleReferences;
  /** Defined when the serializer output has been prepared for export. */
  artifacts?: SerialAsset[];
  assets?: readonly BundleAssetWithFileHashes[];
}

interface MetroModuleContentsResult extends BundleDirectResult {
  filename: string;
}

interface SSRModuleContentsResult extends Omit<BundleDirectResult, 'bundle'> {
  filename: string;
  src: string;
  map: string;
  /** Runs the bundle in the server runtime. `hot` registers it for SSR HMR. */
  evaluate<T extends Record<string, any>>(extras?: { hot?: boolean }): T;
}

// TODO(@kitten): We access this here to run server-side code bundled by metro
// It's not isolated into a worker thread yet
declare namespace globalThis {
  let __expo_rsc_inject_module: (params: { code: string; id: string }) => void | undefined;
}

declare module '2g' {
  interface EventRegistry {
    'devserver:start': {
      mode: 'production' | 'development';
      web: boolean;
      baseUrl: string;
      asyncRoutes: boolean;
      routerRoot: string;
      serverComponents: boolean;
      serverActions: boolean;
      serverRendering: boolean;
      apiRoutes: boolean;
      exporting: boolean;
    };
  }
}

export const event = events('devserver');

export class MetroBundlerDevServer extends BundlerDevServer {
  private metro: MetroServer | null = null;
  private terminalReporter: MetroTerminalReporter | null = null;
  private hmrServer: MetroHmrServer<MetroHmrClient> | null = null;
  private ssrHmrClients: Map<string, MetroHmrClient> = new Map();
  private loaderGraphListeners: Map<string, () => void> = new Map();
  private pendingLoaderInvalidationChangeIds: Set<string> = new Set();
  isReactServerComponentsEnabled?: boolean;
  isReactServerRoutesEnabled?: boolean;

  get name(): string {
    return 'metro';
  }

  private async exportServerRouteAsync({
    contents,
    artifactFilename,
    files,
    includeSourceMaps,
    descriptor,
  }: {
    contents: { src: string; map?: any; artifacts?: SerialAsset[] } | null | undefined;
    artifactFilename: string;
    files: ExportAssetMap;
    includeSourceMaps?: boolean;
    descriptor: Partial<ExportAssetDescriptor>;
  }) {
    if (!contents) return artifactFilename;

    assert(contents.artifacts, 'Expected serialized artifacts for a server export.');
    return persistServerArtifacts(
      contents.artifacts.filter((artifact) => includeSourceMaps || artifact.type !== 'map'),
      files,
      descriptor
    );
  }

  private async exportMiddlewareAsync({
    manifest,
    appDir,
    outputDir,
    files,
    platform,
    includeSourceMaps,
  }: {
    manifest: RoutesManifest;
    appDir: string;
    outputDir: string;
    files: ExportAssetMap;
    platform: string;
    includeSourceMaps?: boolean;
  }) {
    if (!manifest.middleware) return;

    const middlewareFilePath = path.isAbsolute(manifest.middleware.file)
      ? manifest.middleware.file
      : path.join(appDir, manifest.middleware.file);
    const serverOutputExtension = this.serverOutputExtension;
    const artifactFilename = convertPathToModuleSpecifier(
      path.join(
        outputDir,
        path.relative(appDir, middlewareFilePath.replace(/\.[tj]sx?$/, serverOutputExtension))
      )
    );
    const contents = await this.bundleApiRoute(middlewareFilePath, {
      platform,
      entryFilename: artifactFilename,
      includeSourceMaps: !!includeSourceMaps,
    });

    const filename = await this.exportServerRouteAsync({
      contents,
      artifactFilename,
      files,
      includeSourceMaps,
      descriptor: {
        middlewareId: '/middleware',
      },
    });

    // Remap the middleware file to represent the output file.
    manifest.middleware.file = filename;
  }

  async exportExpoRouterApiRoutesAsync({
    includeSourceMaps,
    outputDir,
    prerenderManifest,
    platform,
  }: {
    includeSourceMaps?: boolean;
    outputDir: string;
    // This does not contain the API routes info.
    prerenderManifest: RoutesManifest<string>;
    platform: string;
  }): Promise<{ files: ExportAssetMap; manifest: RoutesManifest<string> }> {
    const { routerRoot } = this.instanceMetroOptions;
    const serverOutputExtension = this.serverOutputExtension;
    assert(
      routerRoot != null,
      'The server must be started before calling exportExpoRouterApiRoutesAsync.'
    );

    const appDir = path.join(this.projectRoot, routerRoot);
    const manifest = await this.getExpoRouterRoutesManifestAsync({ appDir });

    const files: ExportAssetMap = new Map();

    // Inject RSC middleware.
    const rscPath = '/_flight/[...rsc]';

    if (
      this.isReactServerComponentsEnabled &&
      // If the RSC route is not already in the manifest, add it.
      !manifest.apiRoutes.find((route) => route.page.startsWith('/_flight/'))
    ) {
      debugEvent('rsc_route_added', { path: rscPath });
      // NOTE: This might need to be sorted to the correct spot in the future.
      manifest.apiRoutes.push({
        // TODO(@kitten): This isn't great, we shouldn't be needing to rely on files like this
        // It might even be better to make templating strings since that'd be type-checked, but currently,
        // we rely on this being an entrypoint for Metro
        file: require.resolve('@expo/cli/static/template/[...rsc]+api.ts'),
        page: rscPath,
        namedRegex: '^/_flight(?:/(?<rsc>.+?))?(?:/)?$',
        routeKeys: { rsc: 'rsc' },
      });
    }

    await this.exportMiddlewareAsync({
      manifest,
      appDir,
      outputDir,
      files,
      platform,
      includeSourceMaps,
    });

    for (const route of manifest.apiRoutes) {
      const filepath = path.isAbsolute(route.file) ? route.file : path.join(appDir, route.file);
      const artifactFilename =
        route.page === rscPath
          ? // HACK: Add RSC renderer to the output...
            convertPathToModuleSpecifier(
              path.join(outputDir, '.' + rscPath + serverOutputExtension)
            )
          : convertPathToModuleSpecifier(
              path.join(
                outputDir,
                path.relative(appDir, filepath.replace(/\.[tj]sx?$/, serverOutputExtension))
              )
            );
      const contents = await this.bundleApiRoute(filepath, {
        platform,
        entryFilename: artifactFilename,
        includeSourceMaps: !!includeSourceMaps,
      });

      const filename = await this.exportServerRouteAsync({
        contents,
        artifactFilename,
        files,
        includeSourceMaps,
        descriptor: {
          apiRouteId: route.page,
        },
      });
      // Remap the manifest files to represent the output files.
      route.file = filename;
    }

    return {
      manifest: {
        ...manifest,
        htmlRoutes: prerenderManifest.htmlRoutes,
        ...(this.instanceMetroOptions.mode === 'development' && { mode: 'development' }),
      },
      files,
    };
  }

  /**
   * Bundle render module for use in SSR
   */
  async exportExpoRouterRenderModuleAsync({
    files,
    includeSourceMaps,
    platform = 'web',
  }: {
    files: ExportAssetMap;
    includeSourceMaps?: boolean;
    platform?: string;
  }) {
    const artifactFilename = `_expo/server/render${this.serverOutputExtension}`;
    // The discovery build resolved the default Router before the graph was registered.
    // Give the final renderer a distinct Metro revision and resolution cache key.
    const compiledRouteGraph =
      this.metro &&
      getCompiledRouteGraphModuleId(
        this.metro.getBundler().getBundler(),
        'expo-router/internal/compiled-route-data'
      );
    const renderModule = await this.ssrLoadModuleContents(
      require.resolve('@expo/router-server/node/render.js'),
      {
        environment: 'node',
        compiledRouteGraph: compiledRouteGraph || undefined,
        platform,
        entryFilename: artifactFilename,
        includeSourceMaps: !!includeSourceMaps,
      }
    );

    return this.exportServerRouteAsync({
      contents: renderModule,
      artifactFilename,
      files,
      includeSourceMaps,
      descriptor: {
        // ssrRenderModule: true,
        targetDomain: 'server',
      },
    });
  }

  /**
   * Export loader bundles as standalone JS files for SSR data loading.
   *
   * Each loader bundle contains only the `loader` export from the route file,
   * with all other exports (default, named) stripped out by the Babel plugin.
   * This keeps loader bundles small for efficient server-side execution.
   */
  async exportExpoRouterLoadersAsync({
    platform,
    entryPoints,
    files,
    outputDir,
    includeSourceMaps,
  }: {
    platform: string;
    entryPoints: { file: string; page: string }[];
    files: ExportAssetMap;
    outputDir: string;
    includeSourceMaps: boolean;
  }): Promise<Map<string, string>> {
    const filenames = new Map<string, string>();
    // NOTE(@hassankhan): Should we parallelize loader bundling?
    for (const entry of entryPoints) {
      const pagePath = entry.page.startsWith('/') ? entry.page.slice(1) : entry.page;
      const artifactFilename = convertPathToModuleSpecifier(
        path.join(outputDir, pagePath + this.serverOutputExtension)
      );
      const contents = await this.bundleLoader(entry.file, {
        platform,
        entryFilename: artifactFilename,
        includeSourceMaps: !!includeSourceMaps,
      });

      const filename = await this.exportServerRouteAsync({
        contents,
        artifactFilename,
        files,
        includeSourceMaps,
        descriptor: {
          loaderId: entry.page,
        },
      });
      filenames.set(entry.page, filename);
    }
    return filenames;
  }

  async getExpoRouterRoutesManifestAsync({ appDir }: { appDir: string }) {
    // getBuiltTimeServerManifest
    const { exp } = getConfig(this.projectRoot);
    const manifest = await fetchManifest(this.projectRoot, {
      ...exp.extra?.router,
      preserveRedirectAndRewrites: true,
      asJson: true,
      appDir,
    });

    if (!manifest) {
      throw new CommandError(
        'EXPO_ROUTER_SERVER_MANIFEST',
        'Unexpected error: server manifest could not be fetched.'
      );
    }

    if (!isApiRoutesEnabled(exp)) {
      manifest.apiRoutes = [];
    }

    return manifest;
  }

  async getServerManifestAsync(): Promise<{
    serverManifest: RoutesManifest<string>;
    htmlManifest: ExpoRouterRuntimeManifest;
  }> {
    const { exp } = getConfig(this.projectRoot);
    // NOTE: This could probably be folded back into `render` when expo-asset and font support RSC.
    const { getBuildTimeServerManifestAsync, getManifest } = await this.ssrLoadModule<
      typeof import('@expo/router-server/build/static/getServerManifest')
    >(require.resolve('@expo/router-server/build/static/getServerManifest.js'), {
      // Only use react-server environment when the routes are using react-server rendering by default.
      environment: this.isReactServerRoutesEnabled ? 'react-server' : 'node',
    });

    return {
      serverManifest: await getBuildTimeServerManifestAsync({ ...exp.extra?.router }),
      htmlManifest: await getManifest({ ...exp.extra?.router }),
    };
  }

  /**
   * This function is invoked when exporting via `expo export`
   */
  async getStaticRenderFunctionAsync(): Promise<{
    serverManifest: RoutesManifest<string>;
    manifest: ExpoRouterRuntimeManifest;
    renderAsync: (path: string, route: RouteNode, opts?: StaticRenderOptions) => Promise<string>;
    createLoaderExecutor: (
      file: string
    ) => (path: string, route: RouteNode) => Promise<Response | undefined>;
  }> {
    const { routerRoot } = this.instanceMetroOptions;
    assert(
      routerRoot != null,
      'The server must be started before calling getStaticRenderFunctionAsync.'
    );

    const appDir = path.join(this.projectRoot, routerRoot);
    const url = this.getDevServerUrlOrAssert();

    const {
      getStreamingContent,
      resolveMetadata,
      getManifest,
      getBuildTimeServerManifestAsync,
      getCompiledRouteGraph,
    } = await this.ssrLoadModule<typeof import('@expo/router-server/build/server/render')>(
      require.resolve('@expo/router-server/node/render.js'),
      {
        environment: 'node',
      }
    );

    const { exp } = getConfig(this.projectRoot);
    const isExportingWithSSR = exp.web?.output === 'server' && !this.isReactServerComponentsEnabled;

    const serverManifest = await getBuildTimeServerManifestAsync({
      ...exp.extra?.router,
      // Skip static params expansion in SSR mode, routes are matched at runtime instead
      skipStaticParams: isExportingWithSSR,
    });
    const inflatedServerManifest = inflateManifest(serverManifest);

    if (isExportingWithSSR && this.instanceMetroOptions.isExporting) {
      const graph = await getCompiledRouteGraph?.({ ...exp.extra?.router });
      if (graph) {
        assert(this.metro, 'Metro must be started before registering the route graph.');
        const bundler = this.metro.getBundler().getBundler();
        const canUseBrowserSlot =
          !this.instanceMetroOptions.baseUrl &&
          !exp.extra?.router?.skipGenerated &&
          !exp.extra?.router?.redirects?.length &&
          !exp.extra?.router?.rewrites?.length &&
          !graph.root.children.some((route) => route.contextKey.startsWith('./+native-intent.'));
        let slotRoutes: Awaited<ReturnType<typeof classifyBrowserSlotRoutes>>;
        if (canUseBrowserSlot) {
          const dependencyGraph = await bundler.getDependencyGraph();
          const resolve = (from: string, name: string, environment: 'node' | undefined) =>
            dependencyGraph.resolveDependency(
              from,
              { name, data: { key: name, asyncType: null, isESMImport: true, locs: [] } },
              'web',
              { dev: false, customResolverOptions: { environment, exporting: true } }
            );
          slotRoutes = await classifyBrowserSlotRoutes(
            graph,
            appDir,
            this.projectRoot,
            (from, name) => {
              try {
                const client = resolve(from, name, undefined);
                const server = resolve(from, name, 'node');
                if (
                  client.type === 'sourceFile' &&
                  server.type === 'sourceFile' &&
                  client.filePath === server.filePath
                ) {
                  return client.filePath;
                }
              } catch {
                // Leave unresolved imports to the normal Metro build and compatibility router.
              }
              return undefined;
            }
          );
        }
        registerCompiledRouteGraph(
          bundler,
          {
            ...graph,
            matcher: slotRoutes ? graph.matcher : undefined,
            browserSlot: slotRoutes?.browserSlot,
          },
          slotRoutes?.origins,
          slotRoutes?.linkOrigins
        );
      }
    }

    return {
      serverManifest,
      manifest: await getManifest({ preserveApiRoutes: false, ...exp.extra?.router }),
      renderAsync: async (path, route, opts?) => {
        const location = new URL(path, url);
        const resolvedRoute = fromRuntimeManifestRoute(location.pathname, route, {
          serverManifest: inflatedServerManifest,
          appDir,
        });
        const metadata = resolvedRoute
          ? await resolveMetadata({
              route: { file: resolvedRoute.file, page: resolvedRoute.contextKey },
              request: undefined,
              params: resolvedRoute.params,
            })
          : undefined;
        return await getStreamingContent(location, {
          ...opts,
          ...(metadata !== undefined ? { metadata } : {}),
          ...(resolvedRoute
            ? {
                route: { file: resolvedRoute.file, page: resolvedRoute.contextKey },
                params: resolvedRoute.params,
              }
            : {
                // Internal routes such as the sitemap and the generated not-found page.
                route: { file: route.contextKey, page: location.pathname, generated: true },
                params: {},
              }),
          output: 'static',
        });
      },
      createLoaderExecutor: (file) => {
        let pendingRouteModule: Promise<LoaderRouteModule> | undefined;

        return async (path, route) => {
          const location = new URL(path, url);

          const resolvedLoaderRoute = fromRuntimeManifestRoute(location.pathname, route, {
            serverManifest: inflatedServerManifest,
            appDir,
          });

          if (!resolvedLoaderRoute) {
            return undefined;
          }

          pendingRouteModule ??= this.loadLoaderModuleAsync(file);
          return this.executeLoaderModuleAsync(location, resolvedLoaderRoute, pendingRouteModule);
        };
      },
    };
  }

  async getStaticResourcesAsync({
    includeSourceMaps,
    mainModuleName,
    clientBoundaries = this.instanceMetroOptions.clientBoundaries ?? [],
    platform = 'web',
  }: {
    includeSourceMaps?: boolean;
    mainModuleName?: string;
    clientBoundaries?: string[];
    platform?: string;
  } = {}) {
    const { mode, minify, isExporting, baseUrl, reactCompiler, routerRoot, asyncRoutes } =
      this.instanceMetroOptions;
    assert(
      mode != null &&
        isExporting != null &&
        baseUrl != null &&
        routerRoot != null &&
        reactCompiler != null &&
        asyncRoutes != null,
      'The server must be started before calling getStaticResourcesAsync.'
    );

    const optimizeSsrClient =
      platform === 'web' &&
      mode === 'production' &&
      isExporting &&
      this.metro &&
      getCompiledRouteGraphModuleId(
        this.metro.getBundler().getBundler(),
        'expo-router/internal/compiled-route-data'
      );

    const resolvedMainModuleName =
      mainModuleName ?? './' + resolveRelativeEntryPoint(this.projectRoot, { platform });
    return await this.metroImportAsArtifactsAsync(resolvedMainModuleName, {
      splitChunks: isExporting && !env.EXPO_NO_BUNDLE_SPLITTING,
      platform,
      mode,
      minify,
      environment: 'client',
      ...(optimizeSsrClient ? { optimize: true, usedExports: true } : {}),
      includeSourceMaps,
      mainModuleName: resolvedMainModuleName,
      lazy: !env.EXPO_NO_METRO_LAZY,
      asyncRoutes,
      baseUrl,
      isExporting,
      routerRoot,
      clientBoundaries,
      reactCompiler,
      bytecode: false,
    });
  }

  private async getDevServerRenderOptionsAsync({
    location,
    route,
    request,
    resolveMetadata,
  }: {
    location: URL;
    route: RouteInfo<RegExp>;
    request?: ImmutableRequest;
    resolveMetadata?: ResolveMetadataFunction;
  }): Promise<DevServerRenderOptions> {
    if (route.generated) {
      return { params: {}, route: { file: route.file, page: route.page, generated: true } };
    }

    const resolvedLoaderRoute = fromServerManifestRoute(location.pathname, route);
    const params = resolvedLoaderRoute?.params ?? {};
    const renderOptions: DevServerRenderOptions = {
      params,
      route: { file: route.file, page: route.page },
    };
    const { exp } = getConfig(this.projectRoot);
    const isRuntimeSsr = exp.web?.output === 'server';

    if (resolveMetadata) {
      if (isRuntimeSsr && !request) {
        throw new CommandError(
          'SSR_STREAMING_REQUEST_REQUIRED',
          'Invariant violation: development server rendering requires a request to resolve metadata.'
        );
      }

      renderOptions.metadata = await resolveMetadata({
        route: {
          file: route.file,
          page: route.page,
        },
        request: isRuntimeSsr ? request : undefined,
        params,
      });
    }

    if (!resolvedLoaderRoute) {
      return renderOptions;
    }

    const loaderResult = await this.executeServerDataLoaderAsync(
      location,
      resolvedLoaderRoute,
      isRuntimeSsr ? request : undefined
    );

    if (!loaderResult) {
      return renderOptions;
    }

    const loaderData = loaderResult instanceof Response ? await loaderResult.json() : loaderResult;
    const resolvedLoaderKey = resolveLoaderContextKey(
      resolvedLoaderRoute.contextKey,
      resolvedLoaderRoute.params
    );

    renderOptions.loader = {
      data: loaderData ?? null,
      key: resolvedLoaderKey,
    };

    return renderOptions;
  }

  /**
   * This function is invoked when running in development via `expo start`
   */
  private async getStaticPageAsync(
    pathname: string,
    route: RouteInfo<RegExp>,
    request?: ImmutableRequest
  ): Promise<{ content: string | ReadableStream<Uint8Array>; resources?: SerialAsset[] }> {
    const { exp } = getConfig(this.projectRoot);
    const { mode, isExporting, clientBoundaries, baseUrl, reactCompiler, routerRoot, asyncRoutes } =
      this.instanceMetroOptions;
    assert(
      mode != null &&
        isExporting != null &&
        baseUrl != null &&
        reactCompiler != null &&
        routerRoot != null &&
        asyncRoutes != null,
      'The server must be started before calling getStaticPageAsync.'
    );
    const platform = 'web';

    const devBundleUrlPathname = createBundleUrlPath({
      splitChunks: isExporting && !env.EXPO_NO_BUNDLE_SPLITTING,
      platform,
      mode,
      environment: 'client',
      reactCompiler,
      mainModuleName: resolveRelativeEntryPoint(this.projectRoot, { platform }),
      lazy: !env.EXPO_NO_METRO_LAZY,
      baseUrl,
      isExporting,
      asyncRoutes,
      routerRoot,
      clientBoundaries,
      bytecode: false,
    });

    const isSSREnabled = exp.web?.output === 'server';
    const location = new URL(pathname, this.getDevServerUrlOrAssert());

    if (isSSREnabled) {
      if (!request) {
        throw new CommandError(
          'SSR_STREAMING_REQUEST_REQUIRED',
          'Invariant violation: development streaming SSR requires a request.'
        );
      }

      const { getStreamingContent, resolveMetadata } = await this.ssrLoadModule<
        typeof import('@expo/router-server/build/server/render')
      >(require.resolve('@expo/router-server/node/render.js'), {
        // Development streaming SSR intentionally stays on the non-RSC server renderer.
        environment: 'node',
        minify: false,
        isExporting,
        platform,
      });

      const { artifacts: resources } = await this.getStaticResourcesAsync({
        clientBoundaries: [],
      });
      const css = getStreamingCssAssetsFromSerialAssets(resources);
      const {
        loader,
        metadata,
        route: matchedRoute,
        params,
      } = await this.getDevServerRenderOptionsAsync({
        location,
        route,
        request,
        resolveMetadata,
      });

      const content = await getStreamingContent(location, {
        loader,
        metadata,
        request: request as unknown as Request,
        route: matchedRoute,
        params,
        assets: {
          css,
          js: [devBundleUrlPathname],
        },
      });

      return { content };
    }

    const [{ artifacts: resources }, { getStreamingContent, resolveMetadata }] = await Promise.all([
      this.getStaticResourcesAsync({ clientBoundaries: [] }),
      this.ssrLoadModule<typeof import('@expo/router-server/build/server/render')>(
        require.resolve('@expo/router-server/node/render.js'),
        {
          environment: 'node',
          minify: false,
          isExporting,
          platform,
        }
      ),
    ]);

    const {
      loader,
      metadata,
      route: matchedRoute,
      params,
    } = await this.getDevServerRenderOptionsAsync({
      location,
      route,
      request,
      resolveMetadata,
    });

    const assets = serialAssetsToStaticContentAssets(resources, {
      isExporting: false,
      baseUrl,
      bundleUrl: devBundleUrlPathname,
    });

    const content = await getStreamingContent(location, {
      ...(loader ? { loader } : {}),
      ...(metadata !== undefined ? { metadata } : {}),
      route: matchedRoute,
      params,
      output: 'static',
      hydrate: env.EXPO_WEB_DEV_HYDRATE,
      assets,
    });
    return {
      content,
      resources,
    };
  }

  // Set when the server is started.
  private instanceMetroOptions: Partial<ExpoMetroOptions> = {};
  private serverOutputExtension: '.js' | '.cjs' = '.js';

  private ssrLoadModule: SSRLoadModuleFunc = async (
    filePath,
    specificOptions = {},
    extras = {}
  ) => {
    // NOTE(@kitten): We don't properly initialize the server-side modules
    // Instead, we first load an entrypoint with an empty bundle to initialize the runtime instead
    // See: ./createServerComponentsMiddleware.ts
    const getEmptyModulePath = () => {
      assert(this.metro, 'Metro server must be running to load SSR modules.');
      return this.metro._config.resolver.emptyModulePath;
    };

    const contents = await this.ssrLoadModuleContents(
      filePath ?? getEmptyModulePath(),
      specificOptions
    );
    return contents.evaluate(extras);
  };

  private async metroImportAsArtifactsAsync(
    filePath: string,
    specificOptions: Partial<Omit<ExpoMetroOptions, 'output'>> = {}
  ) {
    const results = await this.ssrLoadModuleContents(filePath, {
      output: 'static',
      ...specificOptions,
    });

    // NOTE: This could potentially need more validation in the future.
    if (results.artifacts && results.assets) {
      return {
        artifacts: results.artifacts,
        assets: results.assets,
        src: results.src,
        filename: results.filename,
        map: results.map,
      };
    }
    throw new CommandError('Invalid bundler results: ' + results);
  }

  private async metroLoadModuleContents(
    filePath: string,
    specificOptions: ExpoMetroOptions,
    extraOptions: MetroModuleOptions = {}
  ): Promise<MetroModuleContentsResult> {
    const { baseUrl } = this.instanceMetroOptions;
    assert(baseUrl != null, 'The server must be started before calling metroLoadModuleContents.');

    const opts: ExpoMetroOptions = {
      // TODO: Possibly issues with using an absolute path here...
      // mainModuleName: filePath,
      lazy: false,
      asyncRoutes: false,
      inlineSourceMap: false,
      engine: 'hermes',
      minify: false,
      // bytecode: false,
      // Bundle in Node.js mode for SSR.
      environment: 'node',
      // platform: 'web',
      // mode: 'development',
      //
      ...this.instanceMetroOptions,
      baseUrl,
      // routerRoot,
      // isExporting,
      ...specificOptions,
      ...(specificOptions.entryFilename && {
        output: 'static' as const,
        includeSourceMaps: !!specificOptions.includeSourceMaps,
        splitChunks: false,
        excludeSource: true,
      }),
    };

    const expoBundleOptions = getMetroDirectBundleOptions(opts);

    const resolverOptions = {
      customResolverOptions: expoBundleOptions.customResolverOptions ?? {},
      dev: expoBundleOptions.dev ?? true,
    };

    const transformOptions: TransformInputOptions = {
      dev: expoBundleOptions.dev ?? true,
      minify: expoBundleOptions.minify ?? false,
      type: 'module',
      unstable_transformProfile:
        extraOptions.unstable_transformProfile ??
        expoBundleOptions.unstable_transformProfile ??
        'default',
      customTransformOptions: expoBundleOptions.customTransformOptions ?? Object.create(null),
      platform: expoBundleOptions.platform ?? 'web',
    };

    const resolvedEntryFilePath = await this.resolveRelativePathAsync(filePath, {
      resolverOptions,
      transformOptions,
    });

    const filename = createBundleOsPath({
      ...opts,
      mainModuleName: resolvedEntryFilePath,
    });

    // https://github.com/facebook/metro/blob/2405f2f6c37a1b641cc379b9c733b1eff0c1c2a1/packages/metro/src/lib/parseOptionsFromUrl.js#L55-L87
    // TODO(@kitten): We've flagged this way of "direct transpilation" for replacement, since it's hard to maintain
    // It's possible that the intention here was to do something like what `exportEmbedAsync` is doing (using Server.DEFAULT_BUNDLE_OPTIONS)
    // That's why the defaults were added to match types. It's unclear though if that was correct
    // Maybe the `Server.DEFAULT_BUNDLE_OPTIONS` logic should be hoisted into `getMetroDirectBundleOptions`?
    const results = await this._bundleDirectAsync(resolvedEntryFilePath, {
      getSourceUrl: extraOptions.getSourceUrl,
      graphOptions: {
        lazy: expoBundleOptions.lazy ?? false,
        shallow: expoBundleOptions.shallow ?? false,
      },
      resolverOptions,
      serializerOptions: {
        ...expoBundleOptions.serializerOptions,
        inlineSourceMap: expoBundleOptions.inlineSourceMap ?? false,
        modulesOnly: expoBundleOptions.modulesOnly ?? false,
        runModule: expoBundleOptions.runModule ?? true,
        sourceUrl: expoBundleOptions.sourceUrl!,
        sourceMapUrl: extraOptions.sourceMapUrl ?? expoBundleOptions.sourceMapUrl!,
        excludeSource: !!expoBundleOptions.serializerOptions.excludeSource,
      },
      transformOptions,
    });

    return {
      ...results,
      filename,
    };
  }

  private async ssrLoadModuleContents(
    filePath: string,
    specificOptions: Partial<ExpoMetroOptions> = {}
  ): Promise<SSRModuleContentsResult> {
    const { baseUrl, routerRoot, isExporting } = this.instanceMetroOptions;
    assert(
      baseUrl != null && routerRoot != null && isExporting != null,
      'The server must be started before calling ssrLoadModuleContents.'
    );

    const opts: ExpoMetroOptions = {
      // TODO: Possibly issues with using an absolute path here...
      mainModuleName: convertPathToModuleSpecifier(filePath),
      lazy: false,
      asyncRoutes: false,
      inlineSourceMap: false,
      engine: 'hermes',
      minify: false,
      bytecode: false,
      // Bundle in Node.js mode for SSR unless RSC is enabled.
      environment: this.isReactServerComponentsEnabled ? 'react-server' : 'node',
      platform: 'web',
      mode: 'development',
      //
      ...this.instanceMetroOptions,

      // Mostly disable compiler in SSR bundles.
      reactCompiler: false,
      baseUrl,
      routerRoot,
      isExporting,

      ...specificOptions,
    };

    if (isServerEnvironment(opts.environment)) {
      opts.outputExtension ??= this.serverOutputExtension;
    }

    // https://github.com/facebook/metro/blob/2405f2f6c37a1b641cc379b9c733b1eff0c1c2a1/packages/metro/src/lib/parseOptionsFromUrl.js#L55-L87
    const { filename, bundle, map, ...rest } = await this.metroLoadModuleContents(filePath, opts);
    return {
      ...rest,
      src: bundle,
      filename,
      map,
      evaluate: (extras = {}) => {
        if (
          // TODO: hot should be a callback function for invalidating the related SSR module.
          extras.hot &&
          this.instanceMetroOptions.isExporting !== true
        ) {
          // Register SSR HMR
          const serverRoot = getMetroServerRoot(this.projectRoot);
          const relativePath = toPosixPath(path.relative(serverRoot, filename));
          const url = new URL(relativePath, this.getDevServerUrlOrAssert());
          this.setupHmr(url);
        }
        return evalMetroAndWrapFunctions(
          this.projectRoot,
          bundle,
          filename,
          map,
          specificOptions.isExporting ?? this.instanceMetroOptions.isExporting!
        );
      },
    };
  }

  async nativeExportBundleAsync(
    exp: ExpoConfig,
    options: Omit<
      ExpoMetroOptions,
      'routerRoot' | 'asyncRoutes' | 'isExporting' | 'output' | 'environment'
    >,
    files: ExportAssetMap,
    extraOptions: MetroModuleOptions = {}
  ): Promise<{
    artifacts: SerialAsset[];
    assets: readonly BundleAssetWithFileHashes[];
    files?: ExportAssetMap;
  }> {
    if (this.isReactServerComponentsEnabled) {
      return this.singlePageReactServerComponentExportAsync(exp, options, files, extraOptions);
    }

    return this.legacySinglePageExportBundleAsync(options, extraOptions);
  }

  private async singlePageReactServerComponentExportAsync(
    exp: ExpoConfig,
    options: Omit<
      ExpoMetroOptions,
      'baseUrl' | 'routerRoot' | 'asyncRoutes' | 'isExporting' | 'output' | 'environment'
    >,
    files: ExportAssetMap,
    extraOptions: MetroModuleOptions = {}
  ): Promise<{
    artifacts: SerialAsset[];
    assets: readonly BundleAssetWithFileHashes[];
    files: ExportAssetMap;
  }> {
    const getReactServerReferences = (artifacts: SerialAsset[]): string[] => {
      // Get the React server action boundaries from the client bundle.
      return unique(
        artifacts
          .filter((a) => a.type === 'js')
          .map((artifact) =>
            artifact.metadata.reactServerReferences?.map((ref) => fileURLToFilePath(ref))
          )
          // TODO: Segment by module for splitting.
          .flat()
          .filter(Boolean) as string[]
      );
    };

    // NOTE(EvanBacon): This will not support any code elimination since it's a static pass.
    let {
      reactClientReferences: clientBoundaries,
      reactServerReferences: serverActionReferencesInServer,
      cssModules,
    } = await this.rscRenderer!.getExpoRouterClientReferencesAsync(
      {
        platform: options.platform,
        domRoot: options.domRoot,
        includeSourceMaps: !!options.includeSourceMaps,
      },
      files
    );

    // TODO: The output keys should be in production format or use a lookup manifest.

    const processClientBoundaries = async (
      reactServerReferences: string[]
    ): Promise<{
      artifacts: SerialAsset[];
      assets: readonly BundleAssetWithFileHashes[];
    }> => {
      debugEvent('client_boundaries_evaluated', { count: clientBoundaries.length });

      // Run metro bundler and create the JS bundles/source maps.
      const bundle = await this.legacySinglePageExportBundleAsync(
        {
          ...options,
          clientBoundaries,
        },
        extraOptions
      );

      // Get the React server action boundaries from the client bundle.
      const newReactServerReferences = getReactServerReferences(bundle.artifacts);

      if (!newReactServerReferences) {
        // Possible issue with babel plugin / metro-config.
        throw new Error(
          'Static server action references were not returned from the Metro client bundle'
        );
      }
      debugEvent('client_boundaries_evaluated', { count: newReactServerReferences.length });

      const allKnownReactServerReferences = unique([
        ...reactServerReferences,
        ...newReactServerReferences,
      ]);

      // When we export the server actions that were imported from the client, we may need to re-bundle the client with the new client boundaries.
      const { clientBoundaries: nestedClientBoundaries } =
        await this.rscRenderer!.exportServerActionsAsync(
          {
            platform: options.platform,
            domRoot: options.domRoot,
            entryPoints: allKnownReactServerReferences,
            includeSourceMaps: !!options.includeSourceMaps,
          },
          files
        );

      // TODO: Check against all modules in the initial client bundles.
      const hasUniqueClientBoundaries = nestedClientBoundaries.some(
        (boundary) => !clientBoundaries.includes(boundary)
      );

      if (!hasUniqueClientBoundaries) {
        return bundle;
      }

      debugEvent('client_boundaries_rebundle', { count: nestedClientBoundaries.length });

      clientBoundaries = unique(clientBoundaries.concat(nestedClientBoundaries));

      // Re-bundle the client with the new client boundaries that only exist in server actions that were imported from the client.
      // Run metro bundler and create the JS bundles/source maps.
      return processClientBoundaries(allKnownReactServerReferences);
    };

    const bundle = await processClientBoundaries(serverActionReferencesInServer);

    // Inject the global CSS that was imported during the server render.
    bundle.artifacts.push(...cssModules);

    const serverRoot = getMetroServerRoot(this.projectRoot);

    // HACK: Maybe this should be done in the serializer.
    const clientBoundariesAsOpaqueIds = clientBoundaries.map((boundary) =>
      // NOTE(cedric): relative module specifiers / IDs should always be POSIX formatted
      toPosixPath(path.relative(serverRoot, boundary))
    );
    const moduleIdToSplitBundle: Record<string, string | undefined> = {};
    for (const artifact of bundle.artifacts) {
      for (const paths of Object.values(artifact.metadata.paths ?? {})) {
        for (const [moduleId, value] of Object.entries(paths)) {
          assert(
            value === undefined || typeof value === 'string',
            'RSC async paths must remain scalar.'
          );
          moduleIdToSplitBundle[moduleId] = value;
        }
      }
    }

    debugEvent('ssr_manifest', { boundaryCount: clientBoundariesAsOpaqueIds.length });

    const ssrManifest = new Map<string, string | null>();

    if (Object.keys(moduleIdToSplitBundle).length) {
      clientBoundariesAsOpaqueIds.forEach((boundary) => {
        if (boundary in moduleIdToSplitBundle) {
          ssrManifest.set(boundary, moduleIdToSplitBundle[boundary]!);
        } else {
          throw new Error(
            `Could not find boundary "${boundary}" in the SSR manifest. Available: ${Object.keys(moduleIdToSplitBundle).join(', ')}`
          );
        }
      });
    } else {
      // Native apps with bundle splitting disabled.
      debugEvent('ssr_manifest', { boundaryCount: 0 });
      clientBoundariesAsOpaqueIds.forEach((boundary) => {
        ssrManifest.set(boundary, null);
      });
    }

    const routerOptions = exp.extra?.router;

    // Export the static RSC files
    await this.rscRenderer!.exportRoutesAsync(
      {
        platform: options.platform,
        ssrManifest,
        routerOptions,
      },
      files
    );

    // Save the SSR manifest so we can perform more replacements in the server renderer and with server actions.
    const manifestFilename = `_expo/rsc/${options.platform}/ssr-manifest${this.serverOutputExtension}`;
    files.set(manifestFilename, {
      targetDomain: 'server',
      contents:
        'module.exports = ' +
        JSON.stringify(
          // TODO: Add a less leaky version of this across the framework with just [key, value] (module ID, chunk).
          Object.fromEntries(
            Array.from(ssrManifest.entries()).map(([key, value]) => [
              // Must match babel plugin.
              './' + toPosixPath(path.relative(this.projectRoot, path.join(serverRoot, key))),
              [key, value],
            ])
          )
        ),
    });

    return { ...bundle, files };
  }

  async legacySinglePageExportBundleAsync(
    options: Omit<
      ExpoMetroOptions,
      'routerRoot' | 'asyncRoutes' | 'isExporting' | 'output' | 'environment' | 'hosted'
    >,
    extraOptions: MetroModuleOptions = {}
  ): Promise<{ artifacts: SerialAsset[]; assets: readonly BundleAssetWithFileHashes[] }> {
    const { baseUrl, routerRoot, isExporting } = this.instanceMetroOptions;
    assert(options.mainModuleName != null, 'mainModuleName must be provided in options.');
    assert(
      baseUrl != null && routerRoot != null && isExporting != null,
      'The server must be started before calling legacySinglePageExportBundleAsync.'
    );

    const opts: ExpoMetroOptions = {
      ...this.instanceMetroOptions,
      baseUrl,
      routerRoot,
      isExporting,
      ...options,
      environment: 'client',
      output: 'static',
    };

    // https://github.com/facebook/metro/blob/2405f2f6c37a1b641cc379b9c733b1eff0c1c2a1/packages/metro/src/lib/parseOptionsFromUrl.js#L55-L87
    if (!opts.mainModuleName.startsWith('/') && !path.isAbsolute(opts.mainModuleName)) {
      opts.mainModuleName = './' + opts.mainModuleName;
    }

    const output = await this.metroLoadModuleContents(opts.mainModuleName, opts, extraOptions);

    return {
      artifacts: output.artifacts!,
      assets: output.assets!,
    };
  }

  async watchEnvironmentVariables() {
    if (!this.instance) {
      throw new Error(
        'Cannot observe environment variable changes without a running Metro instance.'
      );
    }
    if (!this.metro) {
      // This can happen when the run command is used and the server is already running in another
      // process.
      return;
    }

    const mode = this.instanceMetroOptions.mode ?? 'development';

    observeFileChanges(
      {
        metro: this.metro,
        server: this.instance.server,
      },
      getEnvFiles(this.projectRoot, mode),
      () => {
        debugEvent('env_reload', {});
        // Force reload the environment variables.
        reloadEnvFiles(this.projectRoot, mode);
      }
    );
  }

  rscRenderer: Awaited<ReturnType<typeof createServerComponentsMiddleware>> | null = null;

  protected async startImplementationAsync(
    options: BundlerStartOptions
  ): Promise<DevServerInstance> {
    assert(options.port, 'Expected a port to be defined before starting the Metro dev server');

    await this.initUrlCreator(options);

    const config = getConfig(this.projectRoot, { skipSDKVersionRequirement: true });
    const { exp } = config;
    // NOTE: This will change in the future when it's less experimental, we enable React 19, and turn on more RSC flags by default.
    const isReactServerComponentsEnabled =
      !!exp.experiments?.reactServerComponentRoutes || !!exp.experiments?.reactServerFunctions;
    const isReactServerActionsOnlyEnabled =
      !exp.experiments?.reactServerComponentRoutes && !!exp.experiments?.reactServerFunctions;
    this.isReactServerComponentsEnabled = isReactServerComponentsEnabled;
    this.isReactServerRoutesEnabled = !!exp.experiments?.reactServerComponentRoutes;

    const useServerRendering =
      isExpoRouterApp(config.pkg) && ['static', 'server'].includes(exp.web?.output ?? '');
    const hasApiRoutes = isReactServerComponentsEnabled || isApiRoutesEnabled(exp);
    const baseUrl = getBaseUrlFromExpoConfig(exp);
    const asyncRoutes = getAsyncRoutesFromExpoConfig(exp, options.mode ?? 'development', 'web');
    const routerRoot = getRouterDirectoryModuleIdWithManifest(this.projectRoot, exp);
    const reactCompiler = !!exp.experiments?.reactCompiler;
    const appDir = path.join(this.projectRoot, routerRoot);
    const mode = options.mode ?? 'development';

    const routerOptions = exp.extra?.router;

    if (isReactServerComponentsEnabled && exp.web?.output === 'static') {
      throw new CommandError(
        `Experimental server component support does not support 'web.output: ${exp.web!.output}' yet. Use 'web.output: "server"' during the experimental phase.`
      );
    }

    // Error early about the window.location polyfill when React Server Components are enabled.
    if (isReactServerComponentsEnabled && exp?.extra?.router?.origin === false) {
      const configPath = config.dynamicConfigPath ?? config.staticConfigPath ?? '/app.json';
      const configFileName = path.basename(configPath);
      throw new CommandError(
        `The Expo Router "origin" property in the Expo config (${configFileName}) cannot be "false" when React Server Components is enabled. Remove it from the ${configFileName} file and try again.`
      );
    }

    this.serverOutputExtension = config.pkg.type === 'module' ? '.cjs' : '.js';
    const instanceMetroOptions = {
      chunkingStrategy: getChunkingStrategyFromExpoConfig(exp),
      isExporting: !!options.isExporting,
      baseUrl,
      mode,
      routerRoot,
      reactCompiler,
      minify: options.minify,
      asyncRoutes,
      // Options that are changing between platforms like engine, platform, and environment aren't set here.
    };
    this.instanceMetroOptions = instanceMetroOptions;

    const parsedOptions = {
      host: options.location.hostType === 'localhost' ? '127.0.0.1' : undefined,
      port: this.getPort(),
      maxWorkers: options.maxWorkers,
      resetCache: options.resetDevServer,
    };

    event('start', {
      mode,
      web: this.isTargetingWeb(),
      baseUrl,
      asyncRoutes,
      routerRoot: event.path(appDir),
      serverComponents: this.isReactServerComponentsEnabled,
      serverActions: isReactServerActionsOnlyEnabled,
      serverRendering: useServerRendering,
      apiRoutes: hasApiRoutes,
      exporting: !!options.isExporting,
    });

    const { metro, hmrServer, address, server, middleware, messageSocket, reporter } =
      await instantiateMetroAsync(this, parsedOptions, {
        isExporting: !!options.isExporting,
        exp,
        devToolsPluginManager: this.devToolsPluginManager,
      });

    // Required for symbolication:
    const serverBaseUrl = `${address?.protocol ?? 'http'}://localhost:${this.getPort()}`;
    process.env.EXPO_DEV_SERVER_ORIGIN = serverBaseUrl;

    if (!options.isExporting) {
      const manifestMiddleware = await this.getManifestMiddlewareAsync(options);

      // Important that we noop source maps for context modules as soon as possible.
      prependMiddleware(middleware, new ContextModuleSourceMapsMiddleware().getHandler());

      // We need the manifest handler to be the first middleware to run so our
      // routes take precedence over static files. For example, the manifest is
      // served from '/' and if the user has an index.html file in their project
      // then the manifest handler will never run, the static middleware will run
      // and serve index.html instead of the manifest.
      // https://github.com/expo/expo/issues/13114
      prependMiddleware(middleware, manifestMiddleware.getHandler());

      middleware.use(
        new InterstitialPageMiddleware(this.projectRoot, {
          // TODO: Prevent this from becoming stale.
          scheme: options.location.scheme ?? null,
        }).getHandler()
      );
      middleware.use(
        new DevToolsPluginMiddleware(this.projectRoot, this.devToolsPluginManager).getHandler()
      );

      const deepLinkMiddleware = new RuntimeRedirectMiddleware(this.projectRoot, {
        getLocation: ({ runtime, forwarded }) => {
          if (runtime === 'custom') {
            return this.urlCreator?.constructDevClientUrl({ forwarded });
          } else {
            return this.urlCreator?.constructExpoGoUrl(
              { forwarded },
              // Expo Go maps the `exps` scheme to HTTPS, which `exp` can't express.
              forwarded?.protocol === 'https' ? 'exps' : 'exp'
            );
          }
        },
      });
      middleware.use(deepLinkMiddleware.getHandler());

      const getHostSupport = (platform: OpenPlatform): OpenHostSupportEntry => {
        if (platform === 'ios' && process.platform !== 'darwin') {
          return {
            canOpen: false,
            reason: `iOS simulators require macOS with Xcode installed; this dev server is running on ${process.platform}.`,
          };
        }
        return { canOpen: true };
      };

      // Read all dev-server state live — pressing `s` in the terminal toggles `isDevClient`
      // and the scheme, and `expo-dev-client` can be installed mid-run (re-resolved by
      // isRedirectPageEnabled on every call).
      const openMiddleware = new OpenMiddleware(this.projectRoot, {
        serverBaseUrl,
        getHostSupport,
        getInfo: createInfoHandler({
          urlCreator: this.getUrlCreator(),
          getIsDevClient: () => this.isDevClient,
          getIsRedirectPageEnabled: () => this.isRedirectPageEnabled(),
          getAppId: async (platform) => {
            if (platform === 'web') return null;
            const resolver =
              platform === 'ios'
                ? new AppleAppIdResolver(this.projectRoot)
                : new AndroidAppIdResolver(this.projectRoot);
            try {
              return await resolver.getAppIdAsync();
            } catch {
              // Surfacing the error would block the dry-run; consumers can detect the missing id
              // from `appId: null` and prompt the user to configure ios.bundleIdentifier /
              // android.package.
              return null;
            }
          },
        }),
        open: createOpen({
          getIsDevClient: () => this.isDevClient,
          openPlatformAsync: (target, resolver) => this.openPlatformAsync(target, resolver),
        }),
      });
      middleware.use(openMiddleware.getHandler());

      // NOTE: Optional is to accommodate mocks in tests
      const serverRoot = metro._config?.server?.unstable_serverRoot ?? this.projectRoot;

      const domComponentRenderer = createDomComponentsMiddleware(
        { projectRoot: this.projectRoot, serverRoot },
        instanceMetroOptions
      );
      // Add support for DOM components.
      // TODO: Maybe put behind a flag for now?
      middleware.use(domComponentRenderer);

      middleware.use(
        new CreateFileMiddleware({
          metroRoot: serverRoot,
          projectRoot: this.projectRoot,
          appDir,
        }).getHandler()
      );

      // For providing info to the error overlay.
      middleware.use((req: ServerRequest, res: ServerResponse, next: ServerNext) => {
        // Use by `@expo/log-box` https://github.com/expo/expo/blob/f29b9f3715e42dca87bf3eebf11f7e7dd1ff73c1/packages/%40expo/log-box/src/utils/devServerEndpoints.ts#L82
        if (req.url?.startsWith('/_expo/error-overlay-meta')) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              projectRoot: this.projectRoot,
              serverRoot,
              sdkVersion: exp.sdkVersion,
            })
          );
          return;
        }
        return next();
      });

      // Append support for redirecting unhandled requests to the index.html page on web.
      if (this.isTargetingWeb()) {
        // This MUST be after the manifest middleware so it doesn't have a chance to serve the template `public/index.html`.
        middleware.use(new ServeStaticMiddleware(this.projectRoot).getHandler());

        // This should come after the static middleware so it doesn't serve the favicon from `public/favicon.ico`.
        middleware.use(new FaviconMiddleware(this.projectRoot).getHandler());
      }

      if (useServerRendering || isReactServerComponentsEnabled) {
        observeAnyFileChanges(
          {
            metro,
            server,
          },
          ({ changes, rootDir }) => {
            if (hasApiRoutes) {
              // NOTE(EvanBacon): We aren't sure what files the API routes are using so we'll just invalidate
              // aggressively to ensure we always have the latest. The only caching we really get here is for
              // cases where the user is making subsequent requests to the same API route without changing anything.
              // This is useful for testing but pretty suboptimal. Luckily our caching is pretty aggressive so it makes
              // up for a lot of the overhead.
              this.invalidateApiRouteCache();
            } else if (!hasWarnedAboutApiRoutes()) {
              for (const change of changes.addedFiles) {
                if (
                  // If the user did not delete a file that matches the Expo Router API Route convention, then we should warn that
                  // API Routes are not enabled in the project.
                  // Ensure the file is in the project's routes directory to prevent false positives in monorepos.
                  isPathInside(path.resolve(rootDir, change[0]), appDir) &&
                  isApiRouteConvention(change[0])
                ) {
                  warnInvalidWebOutput();
                }
              }
            }
          }
        );
      }

      // If React 19 is enabled, then add RSC middleware to the dev server.
      if (isReactServerComponentsEnabled) {
        this.bindRSCDevModuleInjectionHandler();
        const rscMiddleware = createServerComponentsMiddleware(this.projectRoot, {
          outputExtension: this.serverOutputExtension,
          instanceMetroOptions: this.instanceMetroOptions,
          rscPath: '/_flight',
          ssrLoadModule: this.ssrLoadModule.bind(this),
          ssrLoadModuleArtifacts: this.metroImportAsArtifactsAsync.bind(this),
          ssrLoadModuleContents: this.ssrLoadModuleContents.bind(this),
          useClientRouter: isReactServerActionsOnlyEnabled,
          createModuleId: metro._createModuleId.bind(metro),
          routerOptions,
        });
        this.rscRenderer = rscMiddleware;
        this.onReloadRscEvent = rscMiddleware.onReloadRscEvent;
      }

      // Append support for redirecting unhandled requests to the index.html page on web.
      if (this.isTargetingWeb()) {
        // Use `createRouteHandlerMiddleware()` when either of the following is true:
        //  - Server rendering is enabled (server/static output)
        //  - RSC is enabled. Even in `single` output mode, RSC needs the route handler
        if (!useServerRendering && !isReactServerComponentsEnabled) {
          middleware.use(
            new HistoryFallbackMiddleware(manifestMiddleware.getHandler().internal).getHandler()
          );
        } else {
          middleware.use(
            createRouteHandlerMiddleware(this.projectRoot, {
              appDir,
              routerRoot,
              config,
              ...config.exp.extra?.router,
              bundleApiRoute: (functionFilePath) =>
                this.ssrImportApiRoute(functionFilePath, { platform: 'web' }),
              executeLoaderAsync: async (route, request) => {
                const url = new URL(request.url);
                const resolvedLoaderRoute = fromServerManifestRoute(url.pathname, route);
                if (!resolvedLoaderRoute) {
                  return undefined;
                }
                // Only pass the request in SSR mode (server output with SSR enabled).
                // In static mode, loaders should not receive request data.
                const isSSREnabled = exp.web?.output === 'server';
                return this.executeServerDataLoaderAsync(
                  url,
                  resolvedLoaderRoute,
                  isSSREnabled ? request : undefined
                );
              },
              getStaticPageAsync: async (pathname, route, request) => {
                if (isReactServerComponentsEnabled) {
                  // RSC development HTML intentionally stays on the existing temporary SPA/template path.
                  // Non-RSC streaming SSR is handled by `MetroBundlerDevServer#getStaticPageAsync()`.
                  // NOTE: This is a temporary hack to return the SPA/template index.html in development when RSC is enabled.
                  // While this technically works, it doesn't provide the correct experience of server rendering the React code to HTML first.
                  const html = await manifestMiddleware.getSingleHtmlTemplateAsync();
                  return { content: html };
                }

                // Non-RSC apps will bundle the static HTML for a given pathname and respond with it.
                return this.getStaticPageAsync(pathname, route, request);
              },
              rsc: isReactServerComponentsEnabled
                ? {
                    path: '/_flight',
                    handler: this.rscRenderer!.handler,
                  }
                : undefined,
            })
          );
        }
      }
    } else {
      // If React 19 is enabled, then add RSC middleware to the dev server.
      if (isReactServerComponentsEnabled) {
        this.bindRSCDevModuleInjectionHandler();
        const rscMiddleware = createServerComponentsMiddleware(this.projectRoot, {
          outputExtension: this.serverOutputExtension,
          instanceMetroOptions: this.instanceMetroOptions,
          rscPath: '/_flight',
          ssrLoadModule: this.ssrLoadModule.bind(this),
          ssrLoadModuleArtifacts: this.metroImportAsArtifactsAsync.bind(this),
          ssrLoadModuleContents: this.ssrLoadModuleContents.bind(this),
          useClientRouter: isReactServerActionsOnlyEnabled,
          createModuleId: metro._createModuleId.bind(metro),
          routerOptions,
        });
        this.rscRenderer = rscMiddleware;
      }
    }
    // Extend the close method to ensure that we clean up the local info.
    const originalClose = server.close.bind(server);

    server.close = (callback?: (err?: Error) => void) => {
      return originalClose((err?: Error) => {
        this.instance = null;
        this.metro = null;
        this.terminalReporter = null;
        this.hmrServer = null;
        this.ssrHmrClients = new Map();
        for (const unlisten of this.loaderGraphListeners.values()) {
          unlisten();
        }
        this.loaderGraphListeners.clear();
        this.pendingLoaderInvalidationChangeIds.clear();
        callback?.(err);
      });
    };

    this.metro = metro;
    this.terminalReporter = reporter;
    this.hmrServer = hmrServer;
    return {
      server,
      location: {
        // The port is the main thing we want to send back.
        port: this.getPort(),
        // localhost isn't always correct.
        host: 'localhost',
        url: serverBaseUrl,
        protocol: address?.protocol ?? 'http',
      },
      middleware,
      messageSocket,
    };
  }

  private onReloadRscEvent: ((platform: string) => void) | null = null;

  private async registerSsrHmrAsync(url: string, onReload: (platform: string[]) => void) {
    if (!this.hmrServer || this.ssrHmrClients.has(url)) {
      return;
    }

    debugEvent('ssr_hmr_registered', { url });

    const sendFn = (message: string) => {
      const data = JSON.parse(String(message)) as { type: string; body: any };

      switch (data.type) {
        case 'bundle-registered':
        case 'update-done':
        case 'update-start':
          break;
        case 'update':
          {
            const update = data.body;
            const {
              isInitialUpdate,
              added,
              modified,
              deleted,
            }: {
              isInitialUpdate?: boolean;
              added: {
                module: [number | string, string];
                sourceURL: string;
                sourceMappingURL: string;
              }[];
              modified: {
                module: [number | string, string];
                sourceURL: string;
                sourceMappingURL: string;
              }[];
              deleted: (number | string)[];
            } = update;

            const hasUpdate = added.length || modified.length || deleted.length;

            // NOTE: We throw away the updates and instead simply send a trigger to the client to re-fetch the server route.
            if (!isInitialUpdate && hasUpdate) {
              // Clear all SSR modules before sending the reload event. This ensures that the next event will rebuild the in-memory state from scratch.
              this.clearServerModules();

              const allModuleIds = new Set(
                [...added, ...modified].map((m) => m.module[0]).concat(deleted)
              );

              const platforms = unique(
                Array.from(allModuleIds)
                  .map((moduleId) => {
                    if (typeof moduleId !== 'string') {
                      return null;
                    }
                    // Extract platforms from the module IDs.
                    return moduleId.match(/[?&]platform=([\w]+)/)?.[1] ?? null;
                  })
                  .filter(Boolean)
              ) as string[];

              onReload(platforms);
            }
          }
          break;
        case 'error':
          // GraphNotFound can mean that we have an issue in metroOptions where the URL doesn't match the object props.
          Log.error('[SSR] HMR Error: ' + JSON.stringify(data, null, 2));

          if (data.body?.type === 'GraphNotFoundError') {
            Log.error(
              'Available SSR HMR keys:',
              `${this.metro?._bundler._revisionsByGraphId.keys()}`
            );
          }
          break;
        default:
          debugEvent('ssr_hmr_unknown_message', { type: data.type });
          break;
      }
    };

    const client = await this.hmrServer!.onClientConnect(url, sendFn);
    this.ssrHmrClients.set(url, client);
    // Opt in...
    client.optedIntoHMR = true;
    await this.hmrServer!._registerEntryPoint(client, url, sendFn);
  }

  public async waitForTypeScriptAsync(): Promise<boolean> {
    if (!this.instance) {
      throw new Error('Cannot wait for TypeScript without a running server.');
    }

    return new Promise<boolean>((resolve) => {
      if (!this.metro) {
        // This can happen when the run command is used and the server is already running in another
        // process. In this case we can't wait for the TypeScript check to complete because we don't
        // have access to the Metro server.
        return resolve(false);
      }

      // TODO(@kitten): This is highly inefficient. We shouldn't watch all changes to determine this
      // and instead use startup heuristic and do a pre-bundling check
      const off = metroWatchTypeScriptFiles({
        projectRoot: this.projectRoot,
        server: this.instance!.server,
        metro: this.metro,
        tsconfig: true,
        throttle: true,
        eventTypes: ['change', 'add'],
        callback: async () => {
          // Run once, this prevents the TypeScript project prerequisite from running on every file change.
          off();
          const { TypeScriptProjectPrerequisite } =
            await import('../../doctor/typescript/TypeScriptProjectPrerequisite.js');

          try {
            const req = new TypeScriptProjectPrerequisite(this.projectRoot);
            await req.bootstrapAsync();
            resolve(true);
          } catch (error: any) {
            // Ensure the process doesn't fail if the TypeScript check fails.
            // This could happen during the install.
            Log.log();
            Log.error(
              chalk.red`Failed to automatically setup TypeScript for your project. Try restarting the dev server to fix.`
            );
            Log.exception(error);
            resolve(false);
          }
        },
      });
    });
  }

  public setTerminalMenu(message: string | null): void {
    this.terminalReporter?.update(
      message == null
        ? { type: 'unstable_server_menu_cleared' }
        : { type: 'unstable_server_menu_updated', message }
    );
  }
  public async startTypeScriptServices() {
    return startTypescriptTypeGenerationAsync({
      server: this.instance?.server,
      metro: this.metro,
      projectRoot: this.projectRoot,
    });
  }

  protected getConfigModuleIds(): string[] {
    // Keep in sync with `configExtensions` in `@expo/metro-config/src/config/resolveMetroUserConfig.ts`.
    const extensions = ['.js', '.cjs', '.mjs', '.json', '.ts', '.cts', '.mts'];
    return ['./metro.config', './.config/metro'].flatMap((name) =>
      extensions.map((extension) => name + extension)
    );
  }

  // API Routes

  private pendingRouteOperations = new Map<string, Promise<SSRModuleContentsResult | null>>();

  // Bundle the API Route with Metro and return the string contents to be evaluated in the server.
  private async bundleApiRoute(
    filePath: string,
    {
      platform,
      entryFilename,
      includeSourceMaps,
    }: Pick<ExpoMetroOptions, 'platform' | 'entryFilename' | 'includeSourceMaps'>
  ): Promise<SSRModuleContentsResult | null | undefined> {
    const cacheKey = JSON.stringify([filePath, platform, entryFilename, includeSourceMaps]);
    if (this.pendingRouteOperations.has(cacheKey)) {
      return this.pendingRouteOperations.get(cacheKey);
    }
    const bundleAsync = async (): Promise<SSRModuleContentsResult> => {
      try {
        debugEvent('bundle_api_route', {
          routerRoot: this.instanceMetroOptions.routerRoot ?? '',
          path: filePath,
        });
        return await this.ssrLoadModuleContents(filePath, {
          isExporting: this.instanceMetroOptions.isExporting,
          platform,
          entryFilename,
          includeSourceMaps,
        });
      } catch (error: any) {
        const appDir = this.instanceMetroOptions?.routerRoot
          ? path.join(this.projectRoot, this.instanceMetroOptions!.routerRoot!)
          : undefined;
        const relativePath = appDir ? path.relative(appDir, filePath) : filePath;

        // Expected errors: invalid syntax, missing resolutions.
        // Wrap with command error for better error messages.
        const err = new CommandError(
          'API_ROUTE',
          chalk`Failed to bundle API Route: {bold ${relativePath}}\n\n` + error.message
        );

        // Preserve symbol flags as well as the bundler's error details.
        Object.assign(err, error);

        throw err;
      }
    };
    const route = bundleAsync();

    this.pendingRouteOperations.set(cacheKey, route);
    return route;
  }

  private async ssrImportApiRoute(
    filePath: string,
    { platform }: { platform: string }
  ): Promise<null | Record<string, Function> | Response> {
    // TODO: Cache the evaluated function.
    try {
      const apiRoute = await this.bundleApiRoute(filePath, { platform });

      if (!apiRoute?.src) {
        return null;
      }
      return evalMetroNoHandling(this.projectRoot, apiRoute.src, apiRoute.filename, apiRoute.map);
    } catch (error) {
      // Format any errors that were thrown in the global scope of the evaluation.
      if (error instanceof Error) {
        try {
          const htmlServerError = await getErrorOverlayHtmlAsync({
            error,
            projectRoot: this.projectRoot,
            routerRoot: this.instanceMetroOptions.routerRoot!,
          });

          return new Response(htmlServerError, {
            status: 500,
            headers: {
              'Content-Type': 'text/html',
            },
          });
        } catch (internalError) {
          debugEvent('api_route_overlay_failed', {
            error: debugEvent.error(internalError as Error),
          });
          throw error;
        }
      } else {
        throw error;
      }
    }
  }

  private invalidateApiRouteCache() {
    this.pendingRouteOperations.clear();
  }

  /**
   * Execute a route's loader function. Used during development and SSG to fetch data required by
   * routes.
   *
   * This function is used during development and production builds, and **must** receive a valid
   * matched route.
   */
  async executeServerDataLoaderAsync(
    location: URL,
    route: ResolvedLoaderRoute,
    // The `request` object is only available when using SSR
    request?: ImmutableRequest
  ): Promise<Response | undefined> {
    return this.executeLoaderModuleAsync(
      location,
      route,
      this.loadLoaderModuleAsync(route.file),
      request
    );
  }

  private loadLoaderModuleAsync(file: string): Promise<LoaderRouteModule> {
    const { routerRoot } = this.instanceMetroOptions;
    assert(
      routerRoot != null,
      'The server must be started before calling executeRouteLoaderAsync.'
    );

    const appDir = path.join(this.projectRoot, routerRoot);
    let modulePath = path.isAbsolute(file) ? file : path.join(appDir, file);
    modulePath = modulePath.replace(/\.(js|ts)x?$/, '');

    return this.ssrLoadModule<LoaderRouteModule>(modulePath, {
      environment: 'node',
      isLoaderBundle: true,
    });
  }

  private async executeLoaderModuleAsync(
    location: URL,
    route: ResolvedLoaderRoute,
    pendingRouteModule: Promise<LoaderRouteModule>,
    request?: ImmutableRequest
  ): Promise<Response | undefined> {
    const { exp } = getConfig(this.projectRoot);

    try {
      debugEvent('loader_route_matched', { pathname: location.pathname, file: route.file });

      const routeModule = await pendingRouteModule;

      if (routeModule.loader) {
        const maybeResponse = await routeModule.loader(request, route.params);

        let data: unknown;
        let headers: Headers | undefined;
        if (maybeResponse instanceof Response) {
          // In SSR, preserve `Response` from the loader
          if (exp.web?.output === 'server') {
            return maybeResponse;
          }

          // In SSG, extract the body and the allowlisted headers
          data = await maybeResponse.json();
          headers = new Headers();
          for (const name of SSG_LOADER_HEADER_ALLOWLIST) {
            const value = maybeResponse.headers.get(name);
            if (value) {
              headers.set(name, value);
            }
          }
        } else {
          data = maybeResponse;
        }

        return Response.json(data ?? null, { headers });
      }

      return undefined;
    } catch (error: any) {
      throw Object.assign(
        new CommandError(
          'LOADER_EXECUTION_FAILED',
          `Failed to execute loader for route "${location.pathname}": ${error.message}`
        ),
        {
          [IS_METRO_BUNDLE_ERROR_SYMBOL]: error[IS_METRO_BUNDLE_ERROR_SYMBOL],
          [HAS_LOGGED_SYMBOL]: error[HAS_LOGGED_SYMBOL],
        }
      );
    }
  }

  /**
   * Bundle a loader module with Metro and return the string contents.
   */
  private async bundleLoader(
    filePath: string,
    {
      platform,
      entryFilename,
      includeSourceMaps,
    }: Pick<ExpoMetroOptions, 'platform' | 'entryFilename' | 'includeSourceMaps'>
  ): Promise<SSRModuleContentsResult> {
    try {
      return await this.ssrLoadModuleContents(filePath, {
        isExporting: this.instanceMetroOptions.isExporting,
        platform,
        environment: 'node',
        isLoaderBundle: true,
        entryFilename,
        includeSourceMaps,
      });
    } catch (error: any) {
      debugEvent('loader_bundle_failed', {
        path: filePath,
        error: debugEvent.error(error as Error),
      });
      throw Object.assign(
        new CommandError(
          'LOADER_BUNDLE',
          chalk`Failed to bundle loader: {bold ${filePath}}\n\n` + error.message
        ),
        {
          [IS_METRO_BUNDLE_ERROR_SYMBOL]: error[IS_METRO_BUNDLE_ERROR_SYMBOL],
          [HAS_LOGGED_SYMBOL]: error[HAS_LOGGED_SYMBOL],
        }
      );
    }
  }

  // Ensure the global is available for SSR CSS modules to inject client updates.
  private bindRSCDevModuleInjectionHandler() {
    // Used by SSR CSS modules to broadcast client updates.
    globalThis.__expo_rsc_inject_module = this.sendClientModule.bind(this);
  }

  // NOTE: This can only target a single platform at a time (web).
  // used for sending RSC CSS to the root client in development.
  private sendClientModule({ code, id }: { code: string; id: string }) {
    this.broadcastMessage('sendDevCommand', {
      name: 'module-import',
      data: {
        code,
        id,
      },
    });
  }

  // Metro HMR

  private setupHmr(url: URL) {
    const onReload = (platforms: string[] = []) => {
      // Send reload command to client from Fast Refresh code.

      if (!platforms.length) {
        // TODO: When is this called?
        this.broadcastMessage('sendDevCommand', {
          name: 'rsc-reload',
        });
      } else {
        for (const platform of platforms) {
          this.onReloadRscEvent?.(platform);
          this.broadcastMessage('sendDevCommand', {
            name: 'rsc-reload',
            platform,
          });
        }
      }
    };

    this.registerSsrHmrAsync(url.toString(), onReload);
  }

  // Subscribe to a loader bundle's Metro graph so we can broadcast `loader-invalidate` and
  // drop the SSR module eval cache when the loader's dependency graph is dirtied. This avoids
  // the full-page reload the old stub used and keeps client state across loader edits.
  private setupLoaderGraphListener(
    graphId: string,
    resolvedEntryFilePath: string,
    graph: GraphRevision['graph']
  ) {
    if (this.loaderGraphListeners.has(graphId) || !this.metro) {
      return;
    }

    const deltaBundler = this.metro.getBundler().getDeltaBundler();
    // Metro's public type for `listen()` declares the callback as `() => Promise<void>`, but at
    // runtime DeltaCalculator emits `{ logger, changeId }`. Cast through a narrow local type so
    // we can dedupe shared file-change events across multiple loader graphs.
    type DeltaChangeEvent = { changeId?: string };
    const onChange = async (changeEvent?: DeltaChangeEvent) => {
      debugEvent('loader_graph_changed', { path: resolvedEntryFilePath });

      if (!this.shouldBroadcastLoaderInvalidation(changeEvent?.changeId)) {
        return;
      }

      this.clearServerModules();

      this.broadcastMessage('sendDevCommand', {
        name: 'loader-invalidate',
        data: { scope: 'all' },
      });
    };

    const unlisten = deltaBundler.listen(graph, onChange as () => Promise<void>);
    this.loaderGraphListeners.set(graphId, unlisten);
  }

  private shouldBroadcastLoaderInvalidation(changeId?: string) {
    if (!changeId) {
      return true;
    }

    if (this.pendingLoaderInvalidationChangeIds.has(changeId)) {
      return false;
    }

    this.pendingLoaderInvalidationChangeIds.add(changeId);
    // All listeners for a single filesystem change are dispatched synchronously from one
    // DeltaCalculator EventEmitter.emit(), so dedupe collisions resolve within microseconds.
    // The timeout exists only to bound memory: without it, this Set would accumulate one entry
    // per change for the lifetime of the dev server.
    setTimeout(() => {
      this.pendingLoaderInvalidationChangeIds.delete(changeId);
    }, 500);
    return true;
  }

  // Direct Metro access

  // Emulates the Metro dev server .bundle endpoint without having to go through a server.
  private async _bundleDirectAsync(
    resolvedEntryFilePath: string,
    {
      getSourceUrl,
      transformOptions,
      resolverOptions,
      graphOptions,
      serializerOptions,
    }: Pick<MetroSerializerOptions, 'getSourceUrl'> & {
      transformOptions: TransformInputOptions;
      resolverOptions: {
        customResolverOptions: CustomResolverOptions;
        dev: boolean;
      };
      serializerOptions: SerializerOptions & {
        modulesOnly: boolean;
        runModule: boolean;
        sourceMapUrl: string;
        sourceUrl: string;
        inlineSourceMap: boolean;
        excludeSource: boolean;
      };
      graphOptions: {
        shallow: boolean;
        lazy: boolean;
      };
    }
  ): Promise<BundleDirectResult> {
    assert(this.metro, 'Metro server must be running to bundle directly.');
    const config = this.metro._config;
    const environment = transformOptions.customTransformOptions?.environment;
    const isServer = environment === 'node' || environment === 'react-server';
    const buildNumber = this.metro.getNewBuildNumber();
    const bundlePerfLogger = config.unstable_perfLoggerFactory?.('BUNDLING_REQUEST', {
      key: buildNumber,
    });

    const onProgress = (transformedFileCount: number, totalFileCount: number) => {
      this.metro?._reporter?.update?.({
        buildID: getBuildID(buildNumber),
        type: 'bundle_transform_progressed',
        transformedFileCount,
        totalFileCount,
      });
    };

    const revPromise = this.getMetroRevision(resolvedEntryFilePath, {
      graphOptions,
      transformOptions,
      resolverOptions,
    });

    bundlePerfLogger?.point('resolvingAndTransformingDependencies_start');
    bundlePerfLogger?.annotate({
      bool: {
        initial_build: revPromise == null,
      },
    });
    this.metro?._reporter.update({
      buildID: getBuildID(buildNumber),
      bundleDetails: {
        bundleType: transformOptions.type,
        dev: transformOptions.dev,
        entryFile: resolvedEntryFilePath,
        minify: transformOptions.minify,
        platform: transformOptions.platform,
        customResolverOptions: resolverOptions.customResolverOptions,
        customTransformOptions: transformOptions.customTransformOptions ?? {},
      },
      isPrefetch: false,
      type: 'bundle_build_started',
    });

    try {
      let delta: DeltaResult;
      let revision: GraphRevision;

      try {
        // TODO: Some bug in Metro/RSC causes this to break when changing imports in server components.
        // We should resolve the bug because it results in ~6x faster bundling to reuse the graph revision.
        if (environment === 'react-server') {
          const props = await this.metro.getBundler().initializeGraph(
            // NOTE: Using absolute path instead of relative input path is a breaking change.
            // entryFile,
            resolvedEntryFilePath,

            transformOptions,
            resolverOptions,
            {
              onProgress,
              shallow: graphOptions.shallow,
              lazy: graphOptions.lazy,
            }
          );
          delta = props.delta;
          revision = props.revision;
        } else {
          const props = await (revPromise != null
            ? this.metro.getBundler().updateGraph(await revPromise, false)
            : this.metro.getBundler().initializeGraph(
                // NOTE: Using absolute path instead of relative input path is a breaking change.
                // entryFile,
                resolvedEntryFilePath,

                transformOptions,
                resolverOptions,
                {
                  onProgress,
                  shallow: graphOptions.shallow,
                  lazy: graphOptions.lazy,
                }
              ));
          delta = props.delta;
          revision = props.revision;
        }
      } catch (error) {
        attachImportStackToRootMessage(error);
        dropStackIfContainsCodeFrame(error);
        throw error;
      }

      if (
        !this.instanceMetroOptions.isExporting &&
        transformOptions.dev !== false &&
        transformOptions.customTransformOptions?.isLoaderBundle === 'true'
      ) {
        this.setupLoaderGraphListener(revision.graphId, resolvedEntryFilePath, revision.graph);
      }

      bundlePerfLogger?.annotate({
        int: {
          graph_node_count: revision.graph.dependencies.size,
        },
      });
      bundlePerfLogger?.point('resolvingAndTransformingDependencies_end');
      bundlePerfLogger?.point('serializingBundle_start');

      const shouldAddToIgnoreList = this.metro._shouldAddModuleToIgnoreList.bind(this.metro);

      const serializer = this.getMetroSerializer();

      const options = {
        asyncRequireModulePath: await this.metro._resolveRelativePath(
          config.transformer.asyncRequireModulePath,
          {
            relativeTo: 'project',
            resolverOptions,
            transformOptions,
          }
        ),
        // ...serializerOptions,
        processModuleFilter: config.serializer.processModuleFilter,
        createModuleId: this.metro._createModuleId,
        getRunModuleStatement: config.serializer.getRunModuleStatement,
        globalPrefix: config.transformer.globalPrefix,
        includeAsyncPaths: graphOptions.lazy,
        dev: transformOptions.dev,
        projectRoot: config.projectRoot,
        modulesOnly: serializerOptions.modulesOnly,
        runBeforeMainModule: config.serializer.getModulesRunBeforeMainModule(
          resolvedEntryFilePath
          // path.relative(config.projectRoot, entryFile)
        ),
        runModule: serializerOptions.runModule,
        sourceMapUrl: serializerOptions.sourceMapUrl,
        getSourceUrl,
        sourceUrl: serializerOptions.sourceUrl,
        inlineSourceMap: serializerOptions.inlineSourceMap,
        serverRoot: config.server.unstable_serverRoot ?? config.projectRoot,
        shouldAddToIgnoreList,
        reservedString: RESERVED_STRING,

        // TODO(@kitten): This is incoherently typed. The target should be typed to accept this coherently
        // but we have no type overrides or a proper type chain for this
        serializerOptions,
      };

      if (isServer) {
        options.getRunModuleStatement = getServerRunModuleStatement(resolvedEntryFilePath, options);
      }

      // TODO(@kitten): Yearns for a refactor. The typings here were and are questionable
      const bundle = await serializer(
        // NOTE: Using absolute path instead of relative input path is a breaking change.
        // entryFile,
        resolvedEntryFilePath,
        revision.prepend,
        revision.graph,
        options
      );

      bundlePerfLogger?.point('serializingBundle_end');

      let bundleCode: string | null = null;
      let bundleMap: string | null = null;
      let exportResources: Pick<BundleDirectResult, 'artifacts' | 'assets'> | undefined;
      let metadata: ModuleReferences | undefined;

      if (serializerOptions.output === 'static') {
        const result = isServer
          ? await serializeServerBundleAsync(
              bundle,
              resolvedEntryFilePath,
              revision.prepend,
              revision.graph,
              options,
              config
            )
          : bundle;
        let parsed;
        try {
          parsed = typeof result === 'string' ? JSON.parse(result) : result;
          assert(
            parsed != null && typeof parsed === 'object' && Array.isArray(parsed.artifacts),
            'Expected serializer to return an object with key artifacts to contain an array of serial assets.'
          );
        } catch (error: any) {
          throw new Error(
            'Serializer did not return expected format. The project copy of `expo/metro-config` may be out of date. Error: ' +
              error.message
          );
        }

        const artifacts = parsed.artifacts as SerialAsset[];
        const assets = parsed.assets;
        const entry = isServer
          ? getServerEntryArtifact(artifacts)
          : artifacts.find((asset) => asset.type === 'js');
        bundleCode = entry!.source;
        bundleMap =
          artifacts.find(
            (asset) => asset.type === 'map' && asset.filename === entry!.filename + '.map'
          )?.source ?? '';
        exportResources = { artifacts, assets };
      } else if (typeof bundle === 'string') {
        bundleCode = bundle;

        // Legacy string serializers omit the map, so recover it from the graph. Expo's serializer
        // returns its finished map with the bundle and does not need this compatibility path.
        let { prepend, graph } = revision;
        if (serializerOptions.modulesOnly) {
          prepend = [];
        }

        bundleMap = await sourceMapStringNonBlocking(
          [
            //
            ...prepend,
            ...this.metro._getSortedModules(graph),
          ],
          {
            excludeSource: serializerOptions.excludeSource,
            flatten: isServer,
            getSourceUrl,
            processModuleFilter: config.serializer.processModuleFilter,
            shouldAddToIgnoreList,
          }
        );
      } else {
        bundleCode = bundle.code;
        bundleMap = bundle.map;
        metadata = (bundle as { metadata?: ModuleReferences }).metadata;
      }
      if (serializerOptions.output !== 'static') {
        // Serializers that wrap Expo's may drop its metadata, so recover it from the graph.
        metadata ??= getModuleReferences(revision.graph.dependencies.values(), isServer);
      }

      const result = {
        numModifiedFiles: delta.reset
          ? delta.added.size + revision.prepend.length
          : delta.added.size + delta.modified.size + delta.deleted.size,
        lastModifiedDate: revision.date,
        nextRevId: revision.id,
        bundle: bundleCode,
        map: bundleMap,
        metadata,
        ...exportResources,
      };
      this.metro._reporter.update({
        buildID: getBuildID(buildNumber),
        type: 'bundle_build_done',
      });
      return result;
    } catch (error: any) {
      // Mark the error so we know how to format and return it later.
      if (error) {
        error[IS_METRO_BUNDLE_ERROR_SYMBOL] = true;
      }

      this.metro._reporter.update({
        buildID: getBuildID(buildNumber),
        type: 'bundle_build_failed',
      });
      this.metro._reporter.update({ type: 'bundling_error', error });

      throw error;
    }
  }

  private getMetroSerializer() {
    return (
      this.metro?._config?.serializer.customSerializer ||
      ((entryPoint, preModules, graph, options) =>
        bundleToString(baseJSBundle(entryPoint, preModules, graph, options)).code)
    );
  }

  private getMetroRevision(
    resolvedEntryFilePath: string,
    {
      graphOptions,
      transformOptions,
      resolverOptions,
    }: {
      transformOptions: TransformInputOptions;
      resolverOptions: {
        customResolverOptions: CustomResolverOptions;
        dev: boolean;
      };
      graphOptions: {
        shallow: boolean;
        lazy: boolean;
      };
    }
  ) {
    assert(this.metro, 'Metro server must be running to bundle directly.');
    const config = this.metro._config;

    const graphId = getGraphId(resolvedEntryFilePath, transformOptions, {
      unstable_allowRequireContext: config.transformer.unstable_allowRequireContext,
      resolverOptions,
      shallow: graphOptions.shallow,
      lazy: graphOptions.lazy,
    });
    return this.metro.getBundler().getRevisionByGraphId(graphId);
  }

  /**
   * Clear the module registry that server bundles share in this process, so that the next server
   * bundle evaluated rebuilds its modules.
   */
  private clearServerModules() {
    const globalPrefix = this.metro?._config.transformer.globalPrefix ?? '';
    const clear = (globalThis as Record<string, unknown>)[`${globalPrefix}__c`];
    if (typeof clear === 'function') {
      clear();
    }
  }

  private async resolveRelativePathAsync(
    moduleId: string,
    {
      resolverOptions,
      transformOptions,
    }: {
      transformOptions: TransformInputOptions;
      resolverOptions: {
        customResolverOptions: CustomResolverOptions;
        dev: boolean;
      };
    }
  ) {
    assert(this.metro, 'cannot invoke resolveRelativePathAsync without metro instance');
    return await this.metro._resolveRelativePath(convertPathToModuleSpecifier(moduleId), {
      relativeTo: 'server',
      resolverOptions,
      transformOptions,
    });
  }
}

function getBuildID(buildNumber: number): string {
  return buildNumber.toString(36);
}

function unique<T>(array: T[]): T[] {
  return Array.from(new Set(array));
}

function getStreamingCssAssetsFromSerialAssets(
  resources: SerialAsset[]
): NonNullable<GetStreamingContentOptions['assets']>['css'] {
  const css: NonNullable<GetStreamingContentOptions['assets']>['css'] = [];

  for (const asset of resources) {
    if (asset.type === 'css') {
      css.push({
        type: 'inline',
        source: asset.source,
        hmrId: asset.metadata.hmrId,
      });
    } else if (asset.type === 'css-external') {
      css.push({
        type: 'external',
        href: asset.filename,
        media: asset.metadata.media,
      });
    }
  }

  return css;
}
