/**
 * Copyright © 2022 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type { ExpoConfig } from '@expo/config';
import { getChunkUrl } from '@expo/metro-config/build/serializer/exportPath';
import type { SerialAsset } from '@expo/metro-config/build/serializer/serializerAssets';
import type { GetStreamingContentOptions } from '@expo/router-server/build/server/renderStreamingContent';
import chalk from 'chalk';
import type { RouteNode } from 'expo-router/build/Route';
import { getContextKey, stripGroupSegmentsFromPath } from 'expo-router/build/matchers';
import { shouldLinkExternally } from 'expo-router/build/utils/url';
import type { PageHeaderInfo, RoutesManifest } from 'expo-server/private';
import path from 'path';
import resolveFrom from 'resolve-from';
import { inspect } from 'util';

import { Log } from '../log';
import type {
  ExpoRouterRuntimeManifest,
  MetroBundlerDevServer,
} from '../start/server/metro/MetroBundlerDevServer';
import { logMetroErrorAsync } from '../start/server/metro/metroErrorInterface';
import {
  getLoaderRouteContextKey,
  SSG_LOADER_HEADER_ALLOWLIST,
} from '../start/server/metro/resolveLoader';
import {
  getApiRoutesForDirectory,
  getMiddlewareForDirectory,
  warnInvalidWebOutput,
} from '../start/server/metro/router';
import {
  assetsRequiresSort,
  getGranularAssetsForRoute,
  serialAssetsToStaticContentAssets,
  sortMatchedAssetsByEntryPoints,
} from '../start/server/metro/serializeHtml';
import { learnMore } from '../utils/link';
import { createSsrChunkCoalescer } from './coalesceSsrChunks';
import { event, debugEvent } from './events';
import { generateFaviconAssetAsync } from './favicon';
import { persistMetroAssetsAsync } from './persistMetroAssets';
import type { ExportAssetMap } from './saveAssets';
import { getFilesFromSerialAssets } from './saveAssets';
import type { StaticManifest } from './static';

type ExtraScriptTag = {
  platform: string;
  src: string;
};

type Options = {
  mode: 'production' | 'development';
  files?: ExportAssetMap;
  outputDir: string;
  minify: boolean;
  exportServer: boolean;
  baseUrl: string;
  includeSourceMaps: boolean;
  entryPoint?: string;
  clear: boolean;
  routerRoot: string;
  reactCompiler: boolean;
  maxWorkers?: number;
  isExporting: boolean;
  exp?: ExpoConfig;
  // <script type="type/expo" data-platform="ios" src="..." />
  scriptTags?: ExtraScriptTag[];
};

type HtmlRequestLocation = {
  /** The output file path name to use relative to the static folder. */
  filePath: string;
  /** The pathname to make requests to in order to fetch the HTML. */
  pathname: string;
  /** The runtime route node object, used to associate async modules with the static HTML. */
  route: RouteNode;
};

export function injectScriptTags(html: string, scriptTags: ExtraScriptTag[]): string {
  const scriptTagsHtml = scriptTags
    .map((tag) =>
      tag.platform === 'web'
        ? `<script src="${tag.src}"></script>`
        : `<script type="type/expo" src="${tag.src}" data-platform="${tag.platform}"></script>`
    )
    .join('\n');
  html = html.replace('</head>', `${scriptTagsHtml}\n</head>`);
  return html;
}

/** Match `(page)` -> `page` */
function matchGroupName(name: string): string | undefined {
  return name.match(/^\(([^/]+?)\)$/)?.[1];
}

export const SERVER_LOADER_DEFAULT_HEADER_RULE: PageHeaderInfo<string> = {
  namedRegex: '^/_expo/loaders/.+$',
  headers: { 'Cache-Control': 'no-store' },
};

type LoaderHeaderEntry = {
  /** Allowlisted headers the loader response actually carried. */
  declared: Record<string, string>;
  /** Default values for headers the loader left undeclared. */
  defaults: Record<string, string>;
};

export async function getFilesToExportFromServerAsync(
  projectRoot: string,
  {
    manifest,
    renderAsync,
    // Servers can handle group routes automatically and therefore
    // don't require the build-time generation of every possible group
    // variation.
    exportServer,
    skipHtmlPrerendering,
    // name : contents
    files = new Map(),
  }: {
    manifest: ExpoRouterRuntimeManifest;
    renderAsync: (requestLocation: HtmlRequestLocation) => Promise<string>;
    exportServer?: boolean;
    /**
     * Skip HTML pre-rendering when SSR is enabled (HTML will be rendered at runtime).
     *
     * This is separate from `exportServer` because RSC mode also uses `exportServer: true`,
     * but still needs placeholder HTML files.
     */
    skipHtmlPrerendering?: boolean;
    files?: ExportAssetMap;
  }
): Promise<ExportAssetMap> {
  // Skip HTML pre-rendering in SSR mode since HTML will be rendered at runtime.
  if (skipHtmlPrerendering) {
    return files;
  }

  await Promise.all(
    getHtmlFiles({ manifest, includeGroupVariations: !exportServer }).map(
      async ({ route, filePath, pathname }) => {
        // Rewrite routes should not be statically generated
        if (route.type === 'rewrite') {
          return;
        }

        try {
          const targetDomain = exportServer ? 'server' : 'client';
          files.set(filePath, { contents: '', targetDomain });
          const data = await renderAsync({ route, filePath, pathname });
          files.set(filePath, {
            contents: data,
            routeId: pathname,
            targetDomain,
          });
        } catch (e: any) {
          await logMetroErrorAsync({ error: e, projectRoot });
          throw new Error('Failed to statically export route: ' + pathname);
        }
      }
    )
  );

  return files;
}

function modifyRouteNodeInRuntimeManifest(
  manifest: ExpoRouterRuntimeManifest,
  callback: (route: RouteNode) => any
) {
  const iterateScreens = (screens: ExpoRouterRuntimeManifest['screens']) => {
    Object.values(screens).map((value) => {
      if (typeof value !== 'string') {
        if (value._route) callback(value._route);
        iterateScreens(value.screens);
      }
    });
  };

  iterateScreens(manifest.screens);
}

// TODO: Do this earlier in the process.
function makeRuntimeEntryPointsAbsolute(manifest: ExpoRouterRuntimeManifest, appDir: string) {
  modifyRouteNodeInRuntimeManifest(manifest, (route) => {
    if (Array.isArray(route.entryPoints)) {
      route.entryPoints = route.entryPoints.map((entryPoint) => {
        // TODO(@hassankhan): ENG-16577
        if (shouldLinkExternally(entryPoint)) {
          return entryPoint;
        }

        if (entryPoint.startsWith('.')) {
          return path.resolve(appDir, entryPoint);
        } else if (!path.isAbsolute(entryPoint)) {
          return resolveFrom(appDir, entryPoint);
        }
        return entryPoint;
      });
    }
  });
}

/** Perform all fs commits */
export async function exportFromServerAsync(
  projectRoot: string,
  devServer: MetroBundlerDevServer,
  {
    outputDir,
    baseUrl,
    exportServer,
    includeSourceMaps,
    routerRoot,
    files = new Map(),
    exp,
    scriptTags,
    mode,
  }: Options
): Promise<ExportAssetMap> {
  const logOutput =
    exp?.web?.output === 'server'
      ? `Server rendering is enabled. ${learnMore('https://docs.expo.dev/router/web/server-rendering/')}`
      : `Static rendering is enabled. ${learnMore('https://docs.expo.dev/router/web/static-rendering/')}`;
  Log.log(logOutput);

  const platform = 'web';
  const isExportingWithSSR =
    exp?.web?.output === 'server' && !devServer.isReactServerComponentsEnabled;
  const appDir = path.join(projectRoot, routerRoot);
  const faviconAsset = await generateFaviconAssetAsync(projectRoot, {
    outputDir,
    baseUrl,
    files,
    exp,
  });

  // The SSR export registers the compiled route graph before Metro resolves the client entry.
  const renderFunction = devServer.getStaticRenderFunctionAsync();
  if (isExportingWithSSR) {
    await renderFunction;
  }
  const [resources, { manifest, serverManifest, renderAsync, createLoaderExecutor }] =
    await Promise.all([devServer.getStaticResourcesAsync({ includeSourceMaps }), renderFunction]);

  makeRuntimeEntryPointsAbsolute(manifest, appDir);

  debugEvent('static:routes_manifest', {
    routes: inspect(manifest, { colors: true, depth: null }),
  });

  const loaderReferences = new Set(
    resources.artifacts?.flatMap((artifact) => artifact.metadata?.loaderReferences ?? [])
  );
  event('static:routes', {
    total: getHtmlFiles({ manifest, includeGroupVariations: false }).length,
    withLoaders: loaderReferences.size,
  });
  const loaderExecutors = new Map(
    Array.from(loaderReferences, (file) => [file, createLoaderExecutor(file)])
  );

  // Group variations prerender several pathnames from one loader file, so these maps can differ
  // in size.
  const loaderHeadersByPage = new Map<string, LoaderHeaderEntry>();
  const loaderHeadersByFile = new Map<string, LoaderHeaderEntry>();

  await getFilesToExportFromServerAsync(projectRoot, {
    files,
    manifest,
    exportServer,
    skipHtmlPrerendering: isExportingWithSSR,
    async renderAsync({ pathname, route }) {
      const normalizedPathname =
        pathname === '' ? '/' : pathname.startsWith('/') ? pathname : `/${pathname}`;

      const renderOpts: Omit<GetStreamingContentOptions, 'route' | 'params'> = {};

      const contextKey = getLoaderRouteContextKey(route);

      const executeLoaderAsync = loaderExecutors.get(path.resolve(appDir, contextKey));
      const loaderResponse = executeLoaderAsync
        ? await executeLoaderAsync(normalizedPathname, route)
        : undefined;

      if (loaderResponse !== undefined) {
        const data = await loaderResponse.json();
        // Transforms a `route.contextKey` into a normalized path. For example,
        // `./nested/[id]/index.tsx` becomes `/nested/[id]/index`
        const loaderKey = getContextKey(route.contextKey);
        const fileSystemPath = `_expo/loaders${loaderKey}`;
        files.set(fileSystemPath, {
          contents: JSON.stringify(data, null, 2),
          targetDomain: 'client',
          loaderId: loaderKey,
        });

        const loaderHeaders = deriveStaticLoaderHeaders(loaderResponse.headers);
        loaderHeadersByPage.set(normalizedPathname, loaderHeaders);
        // NOTE(@hassankhan): Last-write-wins when concurrent group
        // variations share a loader file; fine for SSG as loaders don't get
        // a `request` and will produce identical headers.
        loaderHeadersByFile.set(`/${fileSystemPath}`, loaderHeaders);

        renderOpts.loader = { data, key: loaderKey };
      }

      renderOpts.hydrate = true;
      renderOpts.assets = serialAssetsToStaticContentAssets(resources.artifacts, {
        isExporting: true,
        baseUrl,
        route,
        favicon: faviconAsset?.href,
      });

      let html = await renderAsync(normalizedPathname, route, renderOpts);

      if (scriptTags) {
        // Inject script tags into the HTML.
        // <script type="type/expo" data-platform="ios" src="..." />
        html = injectScriptTags(html, scriptTags);
      }

      return html;
    },
  });

  const defaultLoaderRules = [
    ...toLoaderRules(loaderHeadersByPage, 'defaults'),
    ...toLoaderRules(loaderHeadersByFile, 'defaults'),
  ];
  const declaredLoaderRules = [
    ...toLoaderRules(loaderHeadersByPage, 'declared'),
    ...toLoaderRules(loaderHeadersByFile, 'declared'),
  ];

  if (defaultLoaderRules.length || declaredLoaderRules.length) {
    serverManifest.pageHeaders = buildLoaderPageHeaderRules(serverManifest.pageHeaders, {
      defaults: defaultLoaderRules,
      declared: declaredLoaderRules,
    });
  }

  if (!exportServer) {
    // When we're not exporting a `server` output, we provide a `_expo/.routes.json` for
    // EAS Hosting to recognize the `headers`, `pageHeaders`, and `redirects` configs
    const subsetServerManifest: StaticManifest = {
      headers: serverManifest.headers,
      pageHeaders: serverManifest.pageHeaders,
      redirects: serverManifest.redirects,
    };
    files.set('_expo/.routes.json', {
      contents: JSON.stringify(subsetServerManifest, null, 2),
      targetDomain: 'client',
    });
  }

  getFilesFromSerialAssets(resources.artifacts, {
    platform,
    includeSourceMaps,
    files,
    isServerHosted: true,
  });

  if (resources.assets) {
    // TODO: Collect files without writing to disk.
    // NOTE(kitten): Re. above, this is now using `files` except for iOS catalog output, which isn't used here
    await persistMetroAssetsAsync(projectRoot, resources.assets, {
      files,
      platform,
      outputDirectory: outputDir,
      baseUrl,
    });
  }

  if (exportServer) {
    const apiRoutes = await exportApiRoutesAsync({
      platform: 'web',
      server: devServer,
      manifest: serverManifest,
      // NOTE(kitten): For now, we always output source maps for API route exports
      includeSourceMaps: true,
    });

    // Add the api routes to the files to export.
    for (const [route, contents] of apiRoutes) {
      files.set(route, contents);
    }

    if (loaderReferences.size || defaultLoaderRules.length || declaredLoaderRules.length) {
      updateExportManifestInFiles({
        files,
        callback: (manifest) => {
          manifest.pageHeaders = buildLoaderPageHeaderRules(manifest.pageHeaders, {
            defaults: [SERVER_LOADER_DEFAULT_HEADER_RULE, ...defaultLoaderRules],
            declared: declaredLoaderRules,
          });
        },
      });
    }

    // Export SSR render module and add SSR configuration to routes manifest
    if (isExportingWithSSR) {
      const rendererFilename = await devServer.exportExpoRouterRenderModuleAsync({
        files,
        includeSourceMaps: true,
        platform: 'web',
      });

      // Export loader bundles for routes that have loader exports
      await exportLoadersAsync({
        devServer,
        serverManifest,
        appDir,
        files,
        platform: 'web',
        loaderReferences,
      });

      const toAssetUrl = (filename: string) => getChunkUrl(baseUrl, filename);

      const cssAssets = resources.artifacts
        .filter((asset) => asset.type === 'css' || asset.type === 'css-external')
        .map((asset) =>
          asset.type === 'css-external'
            ? { type: 'external' as const, href: asset.filename, media: asset.metadata.media }
            : { type: 'css' as const, href: toAssetUrl(asset.filename) }
        );

      const jsArtifacts = resources.artifacts.filter((asset) => asset.type === 'js');
      const isGranular = jsArtifacts.some(
        (asset) => asset.metadata.chunkingStrategy === 'granular'
      );
      const orderedJsAssets = isGranular
        ? getGranularAssetsForRoute(jsArtifacts)
        : assetsRequiresSort(jsArtifacts);
      const syncJs = orderedJsAssets.filter((asset) => !asset.metadata.isAsync);
      const asyncJs = orderedJsAssets.filter((asset) => asset.metadata.isAsync);

      const topLevelJs = new Set(
        isGranular ? syncJs.filter((asset) => !asset.metadata.entryPaths?.length) : syncJs
      );
      const topLevelJsAssets = [...topLevelJs].map((asset) => toAssetUrl(asset.filename));
      const fallbackJsAssets = syncJs
        .filter((asset) => !topLevelJs.has(asset))
        .map((asset) => toAssetUrl(asset.filename));

      const htmlRoutes = getHtmlFiles({ manifest, includeGroupVariations: false });
      const startupScripts = createSsrChunkCoalescer(
        resources.artifacts,
        files,
        baseUrl,
        isGranular && topLevelJs.size === 1 ? topLevelJs.values().next().value : undefined
      );

      // Build per-route async chunk assignments
      const routeAssets = new Map<string, string[]>();
      for (const { route } of htmlRoutes) {
        if (!route.entryPoints || !Array.isArray(route.entryPoints)) {
          continue;
        }

        if (isGranular) {
          const startupAssets = getGranularAssetsForRoute(jsArtifacts, route.entryPoints).filter(
            (asset) => !topLevelJs.has(asset)
          );
          routeAssets.set(route.contextKey, startupScripts.coalesce(startupAssets));
          continue;
        }

        const matchedChunks: SerialAsset[] = [];
        for (const asyncChunk of asyncJs) {
          if (!asyncChunk.metadata.modulePaths || !Array.isArray(asyncChunk.metadata.modulePaths)) {
            continue;
          }
          const hasRouteEntryPoint = route.entryPoints.some((entryPoint) =>
            (asyncChunk.metadata.modulePaths as string[]).includes(entryPoint)
          );
          if (hasRouteEntryPoint) {
            matchedChunks.push(asyncChunk);
          }
        }

        if (matchedChunks.length > 0) {
          const sorted = sortMatchedAssetsByEntryPoints(matchedChunks, route.entryPoints);
          routeAssets.set(
            route.contextKey,
            sorted.map((chunk) => toAssetUrl(chunk.filename))
          );
        }
      }

      // Add assets and rendering config to the routes manifest
      updateExportManifestInFiles({
        files,
        callback: (manifest) => {
          manifest.assets = {
            css: cssAssets,
            js: startupScripts.usesPackedRuntime ? [] : topLevelJsAssets,
            favicon: faviconAsset?.href,
          };
          manifest.rendering = {
            mode: 'ssr',
            file: rendererFilename,
          };

          const routes = isGranular
            ? [...manifest.htmlRoutes, ...manifest.notFoundRoutes]
            : manifest.htmlRoutes;
          for (const route of routes) {
            let scripts = routeAssets.get(route.file);
            if (isGranular) {
              scripts ??= startupScripts.usesPackedRuntime
                ? [...topLevelJsAssets, ...fallbackJsAssets]
                : fallbackJsAssets;
              if (!startupScripts.usesPackedRuntime && topLevelJs.size === 1) {
                scripts = scripts.filter((script) => script !== topLevelJsAssets[0]);
              }
              scripts = startupScripts.replaceEntryUrl(scripts);
            }
            if (scripts) {
              route.assets = { css: [], js: scripts };
            }
          }
        },
      });
    }
  } else {
    await warnPossibleInvalidExportType(appDir, mode);
  }

  return files;
}

export function getHtmlFiles({
  manifest,
  includeGroupVariations,
}: {
  manifest: ExpoRouterRuntimeManifest;
  includeGroupVariations?: boolean;
}): HtmlRequestLocation[] {
  const htmlFiles = new Set<Omit<HtmlRequestLocation, 'pathname'>>();

  function traverseScreens(
    screens: ExpoRouterRuntimeManifest['screens'],
    route: RouteNode | null,
    baseUrl = ''
  ) {
    for (const [key, value] of Object.entries(screens)) {
      let leaf: string | null = null;
      if (typeof value === 'string') {
        leaf = value;
      } else if (value.screens && Object.keys(value.screens).length === 0) {
        // Ensure the trailing index is accounted for.
        if (key === value.path + '/index') {
          leaf = key;
        } else {
          leaf = value.path;
        }

        route = value._route ?? null;
      }

      if (leaf != null) {
        let filePath = baseUrl + leaf;

        if (leaf === '') {
          filePath =
            baseUrl === ''
              ? 'index'
              : baseUrl.endsWith('/')
                ? baseUrl + 'index'
                : baseUrl.slice(0, -1);
        } else if (
          // If the path is a collection of group segments leading to an index route, append `/index`.
          stripGroupSegmentsFromPath(filePath) === ''
        ) {
          filePath += '/index';
        }

        // This should never happen, the type of `string | object` originally comes from React Navigation.
        if (!route) {
          throw new Error(
            `Internal error: Route not found for "${filePath}" while collecting static export paths.`
          );
        }

        if (includeGroupVariations) {
          // TODO: Dedupe requests for alias routes.
          addOptionalGroups(filePath, route);
        } else {
          htmlFiles.add({
            filePath,
            route,
          });
        }
      } else if (typeof value === 'object' && value?.screens) {
        // The __root slot has no path.
        const newPath = value.path ? baseUrl + value.path + '/' : baseUrl;
        traverseScreens(value.screens, value._route ?? null, newPath);
      }
    }
  }

  function addOptionalGroups(path: string, route: RouteNode) {
    const variations = getPathVariations(path);
    for (const variation of variations) {
      htmlFiles.add({ filePath: variation, route });
    }
  }

  traverseScreens(manifest.screens, null);

  return uniqueBy(Array.from(htmlFiles), (value) => value.filePath).map((value) => {
    const parts = value.filePath.split('/');
    // Replace `:foo` with `[foo]` and `*foo` with `[...foo]`
    const partsWithGroups = parts.map((part) => {
      if (part === '*not-found') {
        return `+not-found`;
      } else if (part.startsWith(':')) {
        return `[${part.slice(1)}]`;
      } else if (part.startsWith('*')) {
        return `[...${part.slice(1)}]`;
      }
      return part;
    });
    const filePathLocation = partsWithGroups.join('/');
    const filePath = filePathLocation + '.html';
    return {
      ...value,
      filePath,
      pathname: filePathLocation.replace(/(\/?index)?$/, ''),
    };
  });
}

function uniqueBy<T>(array: T[], key: (value: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const value of array) {
    const id = key(value);
    if (!seen.has(id)) {
      seen.add(id);
      result.push(value);
    }
  }
  return result;
}

// Given a route like `(foo)/bar/(baz)`, return all possible variations of the route.
// e.g. `(foo)/bar/(baz)`, `(foo)/bar/baz`, `foo/bar/(baz)`, `foo/bar/baz`,
export function getPathVariations(routePath: string): string[] {
  const variations = new Set<string>();
  const segments = routePath.split('/');

  function generateVariations(segments: string[], current = ''): void {
    if (segments.length === 0) {
      if (current) variations.add(current);
      return;
    }

    const [head, ...rest] = segments;

    if (head && matchGroupName(head)) {
      const groups = head.slice(1, -1).split(',');

      if (groups.length > 1) {
        for (const group of groups) {
          // If there are multiple groups, recurse on each group.
          generateVariations([`(${group.trim()})`, ...rest], current);
        }
        return;
      } else {
        // Start a fork where this group is included
        generateVariations(rest, current ? `${current}/(${groups[0]})` : `(${groups[0]})`);
        // This code will continue and add paths without this group included`
      }
    } else if (head && current) {
      current = `${current}/${head}`;
    } else {
      current = head ?? current;
    }

    generateVariations(rest, current);
  }

  generateVariations(segments);

  return Array.from(variations);
}

export async function exportApiRoutesStandaloneAsync(
  devServer: MetroBundlerDevServer,
  {
    files = new Map(),
    platform,
    apiRoutesOnly,
    templateHtml,
  }: {
    files?: ExportAssetMap;
    platform: string;
    apiRoutesOnly: boolean;
    templateHtml?: string;
  }
) {
  const { serverManifest, htmlManifest } = await devServer.getServerManifestAsync();

  const apiRoutes = await exportApiRoutesAsync({
    server: devServer,
    manifest: serverManifest,
    // NOTE(kitten): For now, we always output source maps for API route exports
    includeSourceMaps: true,
    platform,
    apiRoutesOnly,
  });

  // Add the api routes to the files to export.
  for (const [route, contents] of apiRoutes) {
    files.set(route, contents);
  }

  if (templateHtml && devServer.isReactServerComponentsEnabled) {
    // TODO: Export an HTML entry for each file. This is a temporary solution until we have SSR/SSG for RSC.
    await getFilesToExportFromServerAsync(devServer.projectRoot, {
      manifest: htmlManifest,
      exportServer: true,
      files,
      renderAsync: async ({ pathname, filePath }) => {
        files.set(filePath, {
          contents: templateHtml!,
          routeId: pathname,
          targetDomain: 'server',
        });
        return templateHtml!;
      },
    });
  }

  return files;
}

async function exportApiRoutesAsync({
  includeSourceMaps,
  server,
  platform,
  apiRoutesOnly,
  ...props
}: Pick<Options, 'includeSourceMaps'> & {
  server: MetroBundlerDevServer;
  manifest: RoutesManifest<string>;
  platform: string;
  apiRoutesOnly?: boolean;
}): Promise<ExportAssetMap> {
  const { manifest, files } = await server.exportExpoRouterApiRoutesAsync({
    outputDir: '_expo/functions',
    prerenderManifest: props.manifest,
    includeSourceMaps,
    platform,
  });

  // HACK: Clear out the HTML and 404 routes if we're only exporting API routes. This is used for native apps that are using API routes but haven't implemented web support yet.
  if (apiRoutesOnly) {
    manifest.htmlRoutes = [];
    manifest.notFoundRoutes = [];
  }

  files.set('_expo/routes.json', {
    contents: JSON.stringify(manifest, null, 2),
    targetDomain: 'server',
  });

  return files;
}

async function warnPossibleInvalidExportType(appDir: string, mode: Options['mode']) {
  const apiRoutes = await getApiRoutesForDirectory(appDir);
  if (apiRoutes.length) {
    warnInvalidWebOutput(apiRoutes.map((route) => path.relative(appDir, route)));
  }

  const middlewareFile = await getMiddlewareForDirectory(appDir, mode);
  if (middlewareFile) {
    Log.warn(
      chalk.yellow`Skipping export for middleware because \`web.output\` is not "server" and API routes are disabled. Set \`apiRoutes: true\` in the \`expo-router\` config plugin to enable them. You may want to remove ${path.relative(appDir, middlewareFile)}`
    );
  }
}

/**
 * Export loader bundles for routes that have loader exports and updates routes in the manifest
 * with a `loader` property.
 */
async function exportLoadersAsync({
  devServer,
  serverManifest,
  appDir,
  files,
  platform,
  loaderReferences,
}: {
  devServer: MetroBundlerDevServer;
  serverManifest: RoutesManifest<string>;
  appDir: string;
  files: ExportAssetMap;
  platform: string;
  /** File paths of modules with loader exports from client bundle metadata */
  loaderReferences: ReadonlySet<string>;
}): Promise<void> {
  const entryPoints: { file: string; page: string }[] = [];

  for (const route of serverManifest.htmlRoutes) {
    // Skip generated routes
    if (route.generated) {
      continue;
    }

    const filePath = path.isAbsolute(route.file) ? route.file : path.join(appDir, route.file);

    if (loaderReferences.has(filePath)) {
      entryPoints.push({
        file: filePath,
        page: route.page,
      });
    }
  }

  if (entryPoints.length === 0) {
    return;
  }

  const entryPointModules = entryPoints.map((e) => e.page);
  debugEvent('static:bundling_loaders', { modules: entryPointModules });

  const loaderFilenames = await devServer.exportExpoRouterLoadersAsync({
    platform,
    entryPoints,
    files,
    outputDir: '_expo/loaders',
    includeSourceMaps: true,
  });

  // Update `htmlRoutes` in routes manifest for routes that have loaders
  updateExportManifestInFiles({
    files,
    callback: (manifest) => {
      for (const route of manifest.htmlRoutes) {
        const filename = loaderFilenames.get(route.page);
        if (filename) {
          route.loader = filename;
        }
      }
    },
  });
}

// NOTE(@hassankhan): We should ideally persist the manifest to `files` only once instead of
// modifying it afterwards.
function updateExportManifestInFiles({
  files,
  callback,
}: {
  files: ExportAssetMap;
  callback: (manifest: RoutesManifest<string>) => void;
}) {
  const routesJsonEntry = files.get('_expo/routes.json');
  if (routesJsonEntry) {
    const manifest = JSON.parse(routesJsonEntry.contents as string);
    callback(manifest);

    files.set('_expo/routes.json', {
      ...routesJsonEntry,
      contents: JSON.stringify(manifest, null, 2),
    });
  }
}

/**
 * Compiles a concrete pathname into an exact-match `namedRegex`. Exported pathnames are literal,
 * so route syntax like `[param]` or `(group)` is escaped rather than parameterized.
 *
 * @see @expo/router-server/src/getNamedParametrizedRoute.ts
 */
export function getExactPathNamedRegex(pathname: string): string {
  const escaped = pathname.replace(/[|\\{}()[\]^$+*?.-]/g, '\\$&');
  return `^${escaped}(?:/)?$`;
}

/**
 * Converts headers keyed by pathname into exact-match `pageHeaders` rules, sorted for
 * deterministic manifest output.
 */
function toLoaderRules(
  rulesByPath: Map<string, LoaderHeaderEntry>,
  origin: keyof LoaderHeaderEntry
): PageHeaderInfo<string>[] {
  return [...rulesByPath.entries()]
    .filter(([, entry]) => Object.keys(entry[origin]).length > 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([pathname, entry]) => ({
      namedRegex: getExactPathNamedRegex(pathname),
      headers: entry[origin],
    }));
}

/**
 * Split a loader response's allowlisted headers from the SSG defaults for headers it left
 * undeclared.
 */
export function deriveStaticLoaderHeaders(responseHeaders: Headers): LoaderHeaderEntry {
  const declared: Record<string, string> = {};
  for (const name of SSG_LOADER_HEADER_ALLOWLIST) {
    const value = responseHeaders.get(name);
    if (value) {
      declared[name] = value;
    }
  }

  const defaults: Record<string, string> = {};
  if (!declared['Cache-Control']) {
    defaults['Cache-Control'] = 'private, must-revalidate, max-age=0';
  }

  return { declared, defaults };
}

/**
 * Order loader header rules around user-configured `pageHeaders`. Defaults come
 * first so user configuration overrides them; loader-declared rules come last.
 */
export function buildLoaderPageHeaderRules(
  pageHeaders: PageHeaderInfo<string>[] | undefined,
  { defaults, declared }: { defaults: PageHeaderInfo<string>[]; declared: PageHeaderInfo<string>[] }
): PageHeaderInfo<string>[] {
  return [...defaults, ...(pageHeaders ?? []), ...declared];
}
