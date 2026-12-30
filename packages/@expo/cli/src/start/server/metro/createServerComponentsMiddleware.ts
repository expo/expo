/**
 * Copyright © 2022 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { getMetroServerRoot } from '@expo/config/paths';
import type {
  ModuleReferences,
  SerialAsset,
} from '@expo/metro-config/build/serializer/serializerAssets';
import { resolveRouterModule, type RouterModule } from '@expo/router-server/build/rsc/router';
import type { EntriesDev } from '@expo/router-server/build/rsc/server';
import assert from 'assert';
import { getRscMiddleware } from 'expo-server/private';
import path from 'node:path';
import url from 'node:url';

import { isPossiblyUnableToResolveError } from '../../../export/embed/xcodeCompilerLogger';
import type { ExportAssetMap } from '../../../export/saveAssets';
import { stripAnsi } from '../../../utils/ansi';
import { toPosixPath } from '../../../utils/filePath';
import { memoize } from '../../../utils/fn';
import { getIpAddressAsync } from '../../../utils/ip';
import { parseForwardedRequestInfo } from '../../../utils/net';
import { streamToStringAsync } from '../../../utils/stream';
import {
  createBundleUrlSearchParams,
  type ExpoMetroOptions,
  getMetroOptionsFromUrl,
} from '../middleware/metroOptions';
import { isDevServerShutdownError } from './devServerShutdown';
import { IS_METRO_BUNDLE_ERROR_SYMBOL, logMetroError } from './metroErrorInterface';
import { event } from './rscEvents';
import { getServerEntryArtifact, persistServerArtifacts } from './serverArtifacts';

type ServerActionManifestEntry = [metroId: string, chunk: string, exportNames: string[]];

type SSRLoadModuleArtifactsFunc = (
  filePath: string,
  specificOptions?: Partial<ExpoMetroOptions>
) => Promise<{ artifacts: SerialAsset[]; src: string }>;

type SSRLoadModuleContentsFunc = (
  filePath: string,
  specificOptions?: Partial<ExpoMetroOptions>
) => Promise<{
  metadata?: ModuleReferences;
  /** Runs the bundle in the server runtime. `hot` registers it for SSR HMR. */
  evaluate<T extends Record<string, any>>(extras?: { hot?: boolean }): T;
}>;

type SSRLoadModuleFunc = <T extends Record<string, any>>(
  filePath: string | null,
  specificOptions?: Partial<ExpoMetroOptions>,
  extras?: { hot?: boolean }
) => Promise<T>;

const getMetroServerRootMemo = memoize(getMetroServerRoot);

// TODO(@hassankhan): Rename this to `createRscRenderer()`
export function createServerComponentsMiddleware(
  projectRoot: string,
  {
    rscPath,
    outputExtension = '.js',
    instanceMetroOptions,
    ssrLoadModule,
    ssrLoadModuleArtifacts,
    ssrLoadModuleContents,
    useClientRouter,
    createModuleId,
    routerOptions,
  }: {
    rscPath: string;
    outputExtension?: '.js' | '.cjs';
    instanceMetroOptions: Partial<ExpoMetroOptions>;
    ssrLoadModule: SSRLoadModuleFunc;
    ssrLoadModuleArtifacts: SSRLoadModuleArtifactsFunc;
    ssrLoadModuleContents: SSRLoadModuleContentsFunc;
    useClientRouter: boolean;
    createModuleId: (
      filePath: string,
      context: { platform: string; environment: string }
    ) => string | number;
    routerOptions: Record<string, any>;
  }
) {
  const routerModule = resolveRouterModule(useClientRouter);

  const rscMiddleware = getRscMiddleware({
    config: {},
    // Disabled in development
    baseUrl: '',
    rscPath,
    onError: console.error,
    renderRsc: async (args) => {
      // In development we should add simulated versions of common production headers.
      if (args.headers['x-real-ip'] == null) {
        args.headers['x-real-ip'] = await getIpAddressAsync();
      }
      if (args.headers['x-forwarded-for'] == null) {
        args.headers['x-forwarded-for'] = args.headers['x-real-ip'];
      }
      if (args.headers['x-forwarded-proto'] == null) {
        args.headers['x-forwarded-proto'] = parseForwardedRequestInfo(args)?.protocol ?? 'http';
      }

      // Dev server-only implementation.
      try {
        return await renderRscToReadableStream({
          ...args,
          headers: new Headers(args.headers),
          body: args.body!,
          routerOptions,
        });
      } catch (error: any) {
        if (isDevServerShutdownError(error)) {
          // Throw a 503 Response on shutdown because expo-server's rsc middleware logs non-Response errors
          throw new Response(null, { status: 503 });
        }
        // If you get a codeFrame error during SSR like when using a Class component in React Server Components, then this
        // will throw with:
        // {
        //   rawObject: {
        //     type: 'TransformError',
        //     lineNumber: 0,
        //     errors: [ [Object] ],
        //     name: 'SyntaxError',
        //     message: '...',
        //   }
        // }

        // TODO: Revisit all error handling now that we do direct metro bundling...
        await logMetroError(projectRoot, { error });

        if (error[IS_METRO_BUNDLE_ERROR_SYMBOL]) {
          throw new Response(JSON.stringify(error), {
            status: isPossiblyUnableToResolveError(error) ? 404 : 500,
            headers: {
              'Content-Type': 'application/json',
            },
          });
        }

        const sanitizedServerMessage = stripAnsi(error.message) ?? error.message;
        throw new Response(sanitizedServerMessage, {
          status: 500,
          headers: {
            'Content-Type': 'text/plain',
          },
        });
      }
    },
  });

  let rscPathPrefix = rscPath;
  if (rscPathPrefix !== '/') {
    rscPathPrefix += '/';
  }

  async function exportServerActionsAsync(
    {
      platform,
      entryPoints,
      domRoot,
      includeSourceMaps = false,
    }: { platform: string; entryPoints: string[]; domRoot?: string; includeSourceMaps?: boolean },
    files: ExportAssetMap
  ): Promise<{
    clientBoundaries: string[];
    manifest: Record<string, ServerActionManifestEntry>;
  }> {
    const uniqueEntryPoints = [...new Set(entryPoints)];
    // TODO: Support multiple entry points in a single split server bundle...
    const manifest: Record<string, ServerActionManifestEntry> = {};
    const nestedClientBoundaries: string[] = [];
    const nestedServerBoundaries: string[] = [];
    const processedEntryPoints = new Set<string>();
    async function processEntryPoint(entryPoint: string) {
      processedEntryPoints.add(entryPoint);

      const contents = await ssrLoadModuleArtifacts(entryPoint, {
        environment: 'react-server',
        platform,
        // Ignore the metro runtime to avoid overwriting the original in the API route.
        modulesOnly: true,
        // Required
        runModule: true,
        // Required to ensure assets load as client boundaries.
        domRoot,
        includeSourceMaps,
        excludeSource: true,
        splitChunks: false,
        outputDirectory: `_expo/rsc/${platform}`,
      });

      const reactClientReferences = getServerEntryArtifact(
        contents.artifacts
      )?.metadata.reactClientReferences?.map((ref) => fileURLToFilePath(ref));

      if (reactClientReferences) {
        nestedClientBoundaries.push(...reactClientReferences!);
      }
      const reactServerReferences = getServerEntryArtifact(
        contents.artifacts
      )?.metadata.reactServerReferences?.map((ref) => fileURLToFilePath(ref));

      if (reactServerReferences) {
        nestedServerBoundaries.push(...reactServerReferences!);
      }

      // Naive check to ensure the module runtime is not included in the server action bundle.
      if (contents.src.includes('The experimental Metro feature')) {
        throw new Error(
          'Internal error: module runtime should not be included in server action bundles: ' +
            entryPoint
        );
      }

      const relativeName = createModuleId(entryPoint, {
        platform,
        environment: 'react-server',
      });
      const outputName = persistServerArtifacts(contents.artifacts, files);

      // Match babel plugin.
      const publicModuleId = './' + toPosixPath(path.relative(projectRoot, entryPoint));

      const names =
        getServerEntryArtifact(contents.artifacts).metadata.reactServerExportNames?.[
          url.pathToFileURL(entryPoint).href
        ] ?? [];
      manifest[publicModuleId] = [String(relativeName), outputName, names];
    }

    async function processEntryPoints(entryPoints: string[], recursions = 0) {
      // Arbitrary recursion limit to prevent infinite loops.
      if (recursions > 10) {
        throw new Error('Recursion limit exceeded while processing server boundaries');
      }

      for (const entryPoint of entryPoints) {
        await processEntryPoint(entryPoint);
      }

      // When a server action has other server actions inside of it, we need to process those as well to ensure all entry points are in the manifest and accounted for.
      let uniqueNestedServerBoundaries = [...new Set(nestedServerBoundaries)];
      // Filter out values that have already been processed.
      uniqueNestedServerBoundaries = uniqueNestedServerBoundaries.filter(
        (value) => !processedEntryPoints.has(value)
      );
      if (uniqueNestedServerBoundaries.length) {
        event('nested_server_boundaries', { paths: uniqueNestedServerBoundaries });
        return processEntryPoints(uniqueNestedServerBoundaries, recursions + 1);
      }
    }

    await processEntryPoints(uniqueEntryPoints);

    // Save the SSR manifest so we can perform more replacements in the server renderer and with server actions.
    files.set(`_expo/rsc/${platform}/action-manifest${outputExtension}`, {
      targetDomain: 'server',
      contents: 'module.exports = ' + JSON.stringify(manifest),
    });

    return { manifest, clientBoundaries: nestedClientBoundaries };
  }

  async function getExpoRouterClientReferencesAsync(
    {
      platform,
      domRoot,
      includeSourceMaps = false,
    }: { platform: string; domRoot?: string; includeSourceMaps?: boolean },
    files: ExportAssetMap
  ): Promise<{
    reactClientReferences: string[];
    reactServerReferences: string[];
    cssModules: SerialAsset[];
  }> {
    const contents = await ssrLoadModuleArtifacts(routerModule, {
      environment: 'react-server',
      platform,
      modulesOnly: true,
      domRoot,
      includeSourceMaps,
      excludeSource: true,
      splitChunks: false,
      entryFilename: `_expo/rsc/${platform}/router${outputExtension}`,
    });

    // Extract the global CSS modules that are imported from the router.
    // These will be injected in the head of the HTML document for the website.
    const cssModules = contents.artifacts.filter((a) => a.type.startsWith('css'));

    const reactServerReferences = getServerEntryArtifact(
      contents.artifacts
    )?.metadata.reactServerReferences?.map((ref) => fileURLToFilePath(ref));

    if (!reactServerReferences) {
      throw new Error(
        'Static server action references were not returned from the Metro SSR bundle for definedRouter'
      );
    }
    const reactClientReferences = getServerEntryArtifact(
      contents.artifacts
    )?.metadata.reactClientReferences?.map((ref) => fileURLToFilePath(ref));

    if (!reactClientReferences) {
      throw new Error(
        'Static client references were not returned from the Metro SSR bundle for definedRouter'
      );
    }

    persistServerArtifacts(contents.artifacts, files);

    return { reactClientReferences, reactServerReferences, cssModules };
  }

  const routerCache = new Map<string, EntriesDev>();

  async function getExpoRouterRscEntriesGetterAsync({
    platform,
    routerOptions,
  }: {
    platform: string;
    routerOptions: Record<string, any>;
  }) {
    await ensureMemo();
    // We can only cache this if we're using the client router since it doesn't change or use HMR
    if (routerCache.has(platform) && useClientRouter) {
      return routerCache.get(platform)!;
    }

    const router = await ssrLoadModule<RouterModule>(
      routerModule,
      {
        environment: 'react-server',
        modulesOnly: true,
        platform,
      },
      {
        hot: !useClientRouter,
      }
    );

    const entries = router.default({
      redirects: routerOptions?.redirects,
      rewrites: routerOptions?.rewrites,
    });

    routerCache.set(platform, entries);
    return entries;
  }

  type ServerReference = { file: string; href: string; exportNames?: string[] };
  // Server references by chunk and by module id. Loading the chunk keeps the export names that its
  // bundle registers, and requiring the module exposes only those exports.
  const serverReferenceChunks = new Map<string, ServerReference>();
  const serverReferenceModules = new Map<string, ServerReference>();

  function assertServerExportNames({ file, exportNames }: ServerReference): string[] {
    if (!exportNames) {
      throw new Error(
        `Could not call a server function in "${file}": the file has no server functions registered by the compiler. Add a "use server" directive to the file or to the function.`
      );
    }
    return exportNames;
  }

  function getResolveClientEntry(context: {
    platform: string;
    engine?: 'hermes' | null;
    ssrManifest?: Map<string, string | null>;
  }): (
    file: string,
    isServer: boolean
  ) => {
    id: string;
    chunks: string[];
  } {
    const serverRoot = getMetroServerRootMemo(projectRoot);

    const {
      mode,
      minify = false,
      isExporting,
      baseUrl,
      routerRoot,
      asyncRoutes,
      preserveEnvVars,
      reactCompiler,
      lazy,
    } = instanceMetroOptions;

    assert(
      isExporting != null &&
        baseUrl != null &&
        mode != null &&
        routerRoot != null &&
        asyncRoutes != null,
      `The server must be started. (isExporting: ${isExporting}, baseUrl: ${baseUrl}, mode: ${mode}, routerRoot: ${routerRoot}, asyncRoutes: ${asyncRoutes})`
    );

    return (file: string, isServer: boolean) => {
      const filePath = path.join(
        projectRoot,
        file.startsWith('file://') ? fileURLToFilePath(file) : file
      );

      if (isExporting) {
        assert(context.ssrManifest, 'SSR manifest must exist when exporting');

        const relativeFilePath = toPosixPath(path.relative(serverRoot, filePath));

        assert(
          context.ssrManifest.has(relativeFilePath),
          `SSR manifest is missing client boundary "${relativeFilePath}"`
        );

        const chunk = context.ssrManifest.get(relativeFilePath);

        return {
          id: String(
            createModuleId(filePath, { platform: context.platform, environment: 'client' })
          ),
          chunks: chunk != null ? [chunk] : [],
        };
      }

      const environment = isServer ? 'react-server' : 'client';
      const searchParams = createBundleUrlSearchParams({
        mainModuleName: '',
        platform: context.platform,
        mode,
        minify,
        lazy,
        preserveEnvVars,
        asyncRoutes,
        baseUrl,
        routerRoot,
        isExporting,
        reactCompiler: !!reactCompiler,
        engine: context.engine ?? undefined,
        bytecode: false,
        clientBoundaries: [],
        inlineSourceMap: false,
        environment,
        modulesOnly: true,
        runModule: false,
      });

      searchParams.set('resolver.clientboundary', String(true));

      const clientReferenceUrl = new URL('http://a');

      // TICKLE: Handshake 1
      searchParams.set('xRSC', '1');

      clientReferenceUrl.search = searchParams.toString();

      const relativeFilePath = path.relative(serverRoot, filePath);

      clientReferenceUrl.pathname = relativeFilePath;

      // Ensure url.pathname ends with '.bundle'
      if (!clientReferenceUrl.pathname.endsWith('.bundle')) {
        clientReferenceUrl.pathname += '.bundle';
      }

      // Return relative URLs to help Android fetch from wherever it was loaded from since it doesn't support localhost.
      const chunkName = clientReferenceUrl.pathname + clientReferenceUrl.search;
      const id = String(createModuleId(filePath, { platform: context.platform, environment }));
      if (!isServer) {
        return { id, chunks: [chunkName] };
      }

      let serverReference = serverReferenceModules.get(id);
      if (!serverReference) {
        serverReference = { file, href: url.pathToFileURL(filePath).href };
        serverReferenceModules.set(id, serverReference);
      }
      // NOTE(@kitten): Chunk URLs vary by more options than module ids, so every URL is registered.
      serverReferenceChunks.set(chunkName, serverReference);
      return { id, chunks: [chunkName] };
    };
  }

  const rscRendererCache = new Map<
    string,
    typeof import('@expo/router-server/build/rsc/rsc-renderer')
  >();

  let ensurePromise: Promise<unknown> | null = null;
  async function ensureSSRReady() {
    // TODO: Extract CSS Modules / Assets from the bundler process
    await ssrLoadModule(null, {
      environment: 'react-server',
      platform: 'web',
    });
  }
  const ensureMemo = () => {
    ensurePromise ??= ensureSSRReady();
    return ensurePromise;
  };

  async function getRscRendererAsync(platform: string) {
    await ensureMemo();
    // NOTE(EvanBacon): We memoize this now that there's a persistent server storage cache for Server Actions.
    if (rscRendererCache.has(platform)) {
      return rscRendererCache.get(platform)!;
    }

    // TODO: Extract CSS Modules / Assets from the bundler process
    const renderer = await ssrLoadModule<
      typeof import('@expo/router-server/build/rsc/rsc-renderer')
    >(require.resolve('@expo/router-server/build/rsc/rsc-renderer'), {
      environment: 'react-server',
      platform,
    });

    rscRendererCache.set(platform, renderer);
    return renderer;
  }

  async function renderRscToReadableStream(
    {
      input,
      headers,
      method,
      platform,
      body,
      engine,
      contentType,
      ssrManifest,
      decodedBody,
      routerOptions,
    }: {
      input: string;
      headers: Headers;
      method: 'POST' | 'GET';
      platform: string;
      body?: ReadableStream<Uint8Array>;
      engine?: 'hermes' | null;
      contentType?: string;
      ssrManifest?: Map<string, string | null>;
      decodedBody?: unknown;
      routerOptions: Record<string, any>;
    },
    isExporting: boolean | undefined = instanceMetroOptions.isExporting
  ) {
    assert(
      isExporting != null,
      'The server must be started before calling renderRscToReadableStream.'
    );

    if (method === 'POST') {
      assert(body, 'Server request must be provided when method is POST (server actions)');
    }

    const context = { __expo_requestHeaders: headers };
    const { renderRsc } = await getRscRendererAsync(platform);

    return renderRsc(
      {
        body,
        decodedBody,
        context,
        config: {},
        input,
        method,
        headers: Object.fromEntries(headers.entries()),
        contentType,
      },
      {
        isExporting,
        entries: await getExpoRouterRscEntriesGetterAsync({ platform, routerOptions }),
        resolveClientEntry: getResolveClientEntry({ platform, engine, ssrManifest }),
        async loadServerModuleRsc(urlFragment) {
          const serverRoot = getMetroServerRootMemo(projectRoot);

          event('load_server_module', { urlFragment });

          const options = getMetroOptionsFromUrl(urlFragment);
          const contents = await ssrLoadModuleContents(
            path.join(serverRoot, options.mainModuleName),
            options
          );
          const serverReference = serverReferenceChunks.get(urlFragment);
          if (serverReference) {
            const { metadata } = contents;
            serverReference.exportNames = metadata?.reactServerReferences?.includes(
              serverReference.href
            )
              ? (metadata.reactServerExportNames?.[serverReference.href] ?? [])
              : undefined;
            assertServerExportNames(serverReference);
          }
          return contents.evaluate({ hot: true });
        },
        // NOTE(@kitten): React caches chunk loads but requires the module for every reference.
        resolveModuleExports(id, moduleExports) {
          const serverReference = serverReferenceModules.get(id);
          if (!serverReference) {
            return moduleExports;
          }
          const allExports = moduleExports as Record<string, unknown>;
          const registeredExports: Record<string, unknown> = {};
          for (const name of assertServerExportNames(serverReference)) {
            if (Object.hasOwn(allExports, name)) {
              registeredExports[name] = allExports[name];
            }
          }
          return registeredExports;
        },
      }
    );
  }

  return {
    // Get the static client boundaries (no dead code elimination allowed) for the production export.
    getExpoRouterClientReferencesAsync,
    exportServerActionsAsync,

    // Expose the RSC handler directly for use with `createRouteHandlerMiddleware()`
    handler: rscMiddleware,

    async exportRoutesAsync(
      {
        platform,
        ssrManifest,
        routerOptions,
      }: {
        platform: string;
        ssrManifest: Map<string, string | null>;
        routerOptions: Record<string, any>;
      },
      files: ExportAssetMap
    ) {
      // TODO: When we add web SSR support, we need to extract CSS Modules / Assets from the bundler process to prevent FLOUC.
      const { getBuildConfig } = (
        await getExpoRouterRscEntriesGetterAsync({ platform, routerOptions })
      ).default;

      // Get all the routes to render.
      const buildConfig = await getBuildConfig!(
        async () =>
          // TODO: Rework prefetching code to use Metro runtime.
          []
      );

      await Promise.all(
        Array.from(buildConfig).map(async ({ entries }) => {
          for (const { input, isStatic } of entries || []) {
            if (!isStatic) {
              event('skip_static_export', { input });
              continue;
            }
            const destRscFile = path.join('_flight', platform, encodeInput(input));

            const pipe = await renderRscToReadableStream(
              {
                input,
                method: 'GET',
                platform,
                headers: new Headers(),
                ssrManifest,
                routerOptions,
              },
              true
            );

            const rsc = await streamToStringAsync(pipe);
            event('payload', { platform, input, rsc });

            files.set(destRscFile, {
              contents: rsc,
              targetDomain: 'client',
              rscId: input,
            });
          }
        })
      );
    },

    onReloadRscEvent: (platform: string) => {
      // NOTE: We cannot clear the renderer context because it would break the mounted context state.

      rscRendererCache.delete(platform);
      routerCache.delete(platform);
    },
  };
}

export const fileURLToFilePath = (fileURL: string) => {
  try {
    return url.fileURLToPath(fileURL);
  } catch (error) {
    if (error instanceof TypeError) {
      throw Error(`Invalid URL: ${fileURL}`, { cause: error });
    }
    throw error;
  }
};

const encodeInput = (input: string) => {
  if (input === '') {
    return 'index.txt';
  }
  if (input === 'index') {
    throw new Error('Input should not be `index`');
  }
  if (input.startsWith('/')) {
    throw new Error('Input should not start with `/`');
  }
  if (input.endsWith('/')) {
    throw new Error('Input should not end with `/`');
  }
  return input + '.txt';
};
