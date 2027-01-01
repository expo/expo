import { ImmutableRequest } from '../../ImmutableRequest';
import {
  type AssetInfo,
  type Manifest,
  type MiddlewareInfo,
  type RawManifest,
  type Route,
} from '../../manifest';
import {
  isStreamingRenderer,
  type LoaderModule,
  type MaybeLegacyServerRenderModule,
  type RenderOptions,
  type SsrRenderFn,
} from '../../rendering';
import { isResponse, parseParams, resolveLoaderContextKey } from '../../utils/matchers';
import type { HtmlResult } from '../abstract';

function initManifestRegExp(manifest: RawManifest): Manifest {
  return {
    ...manifest,
    htmlRoutes:
      manifest.htmlRoutes?.map((route) => ({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })) ?? [],
    apiRoutes:
      manifest.apiRoutes?.map((route) => ({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })) ?? [],
    notFoundRoutes:
      manifest.notFoundRoutes?.map((route) => ({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })) ?? [],
    redirects:
      manifest.redirects?.map((route) => ({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })) ?? [],
    rewrites:
      manifest.rewrites?.map((route) => ({
        ...route,
        namedRegex: new RegExp(route.namedRegex),
      })) ?? [],
    pageHeaders: manifest.pageHeaders?.map((rule) => ({
      ...rule,
      namedRegex: new RegExp(rule.namedRegex),
    })),
  };
}

interface EnvironmentInput {
  readText(request: string): Promise<string | null>;
  readJson(request: string): Promise<unknown>;
  loadModule(request: string): Promise<unknown>;
  isDevelopment: boolean;
}

export interface CommonEnvironment {
  isDevelopment: boolean;
  getRoutesManifest(): Promise<Manifest | null>;
  getHtml(request: Request, route: Route): Promise<HtmlResult>;
  getApiRoute(route: Route): Promise<unknown>;
  getMiddleware(middleware: MiddlewareInfo): Promise<any>;
  getLoaderData(request: Request, route: Route): Promise<Response>;
  preload(): Promise<void>;
}

export function createEnvironment(input: EnvironmentInput): CommonEnvironment {
  // Cached manifest and SSR renderer, initialized on first request
  let cachedManifest: Manifest | null | undefined;
  let cachedSsrModule: MaybeLegacyServerRenderModule | null = null;
  let ssrRenderer: SsrRenderFn | null = null;

  async function getRoutesManifest(): Promise<Manifest | null> {
    if (cachedManifest === undefined || input.isDevelopment) {
      const json = await input.readJson('_expo/routes.json');
      cachedManifest = json ? initManifestRegExp(json as RawManifest) : null;
    }
    return cachedManifest;
  }

  async function getServerRenderer(): Promise<{
    renderer: SsrRenderFn | null;
    module: MaybeLegacyServerRenderModule | null;
  }> {
    if (ssrRenderer && !input.isDevelopment) {
      return {
        renderer: ssrRenderer,
        module: cachedSsrModule,
      };
    }

    const manifest = await getRoutesManifest();
    if (manifest?.rendering?.mode !== 'ssr') {
      return {
        renderer: null,
        module: null,
      };
    }

    // If `manifest.rendering.mode === 'ssr'`, we always expect the SSR rendering module to be
    // available
    const ssrModule = (await input.loadModule(
      manifest.rendering.file
    )) as MaybeLegacyServerRenderModule | null;

    if (!ssrModule) {
      throw new Error(`SSR module not found at: ${manifest.rendering.file}`);
    }

    const topLevelAssets = manifest.assets;
    cachedSsrModule = ssrModule;
    ssrRenderer = async (request, options) => {
      const url = new URL(request.url);
      const location = new URL(url.pathname + url.search, url.origin);
      const assets = mergeAssets(topLevelAssets, options.assets);

      // NOTE(@hassankhan): We still need to support SDK 55 deployments which
      // use the "legacy" server export
      if (!isStreamingRenderer(ssrModule)) {
        return ssrModule.getStaticContent(location, {
          loader: options.loader,
          request,
          route: options.route,
          params: options.params,
          assets,
        });
      }

      return ssrModule.getStreamingContent(location, {
        loader: options.loader,
        metadata: options.metadata,
        request,
        route: options.route,
        params: options.params,
        assets,
      });
    };
    return {
      renderer: ssrRenderer,
      module: ssrModule,
    };
  }

  async function executeLoader(
    request: Request,
    route: Route,
    params: Record<string, string>
  ): Promise<unknown> {
    if (!route.loader) {
      return undefined;
    }

    const loaderModule = (await input.loadModule(route.loader)) as LoaderModule | null;
    if (!loaderModule) {
      throw new Error(`Loader module not found at: ${route.loader}`);
    }

    return loaderModule.loader(new ImmutableRequest(request), params);
  }

  return {
    isDevelopment: input.isDevelopment,
    getRoutesManifest,

    async getHtml(request, route) {
      // SSR path: Render at runtime if SSR module is available
      const { renderer, module: ssrModule } = await getServerRenderer();
      if (renderer) {
        const params = parseParams(request, route);
        let renderOptions: RenderOptions = {
          assets: route.assets,
          route: {
            file: route.file,
            page: route.page,
            ...(route.generated ? { generated: true } : {}),
          },
          params,
        };

        try {
          if (ssrModule && isStreamingRenderer(ssrModule) && ssrModule.resolveMetadata) {
            renderOptions.metadata = await ssrModule.resolveMetadata({
              route: {
                file: route.file,
                page: route.page,
              },
              request: new ImmutableRequest(request),
              params,
            });
          }

          let errorStatus: number | undefined;
          if (route.loader) {
            const result = await executeLoader(request, route, params);
            let data = result;
            if (isResponse(result)) {
              // Keep the error status without copying JSON response headers onto the HTML.
              if (result.status >= 400) {
                errorStatus = result.status;
              }
              data = await result.json();
            }
            renderOptions = {
              ...renderOptions,
              loader: {
                data: data ?? null,
                // NOTE(@hassankhan): The renderers of SDK 55 to 57 exports read `loader.key`.
                // TODO(@hassankhan): Remove `loader.key` when SDK 57 reaches end of life.
                key: resolveLoaderContextKey(route.page, params),
              },
            };
          }
          const html = await renderer(request, renderOptions);
          return errorStatus === undefined ? html : { html, status: errorStatus };
        } catch (error) {
          console.error('SSR render error:', error);
          throw error;
        }
      }

      // SSG fallback: Read pre-rendered HTML from disk
      let html: string | null;
      if ((html = await input.readText(route.page + '.html')) != null) {
        return html;
      }
      // Serve a static file by route name with hoisted index
      // See: https://github.com/expo/expo/pull/27935
      const INDEX_PATH = '/index';
      if (route.page.endsWith(INDEX_PATH) && route.page.length > INDEX_PATH.length) {
        const page = route.page.slice(0, -INDEX_PATH.length);
        if ((html = await input.readText(page + '.html')) != null) {
          return html;
        }
      }
      return null;
    },

    async getApiRoute(route) {
      return input.loadModule(route.file);
    },

    async getMiddleware(middleware) {
      const mod = (await input.loadModule(middleware.file)) as any;
      if (typeof mod?.default !== 'function') {
        return null;
      }
      return mod;
    },

    async getLoaderData(request, route) {
      const params = parseParams(request, route);
      const result = await executeLoader(request, route, params);

      if (isResponse(result)) {
        return result;
      }

      return Response.json(result ?? null);
    },

    async preload() {
      if (input.isDevelopment) {
        return;
      }
      const manifest = await getRoutesManifest();
      if (manifest) {
        const requests: string[] = [];
        if (manifest.middleware) requests.push(manifest.middleware.file);
        if (manifest.rendering) requests.push(manifest.rendering.file);
        for (const apiRoute of manifest.apiRoutes) requests.push(apiRoute.file);
        for (const htmlRoute of manifest.htmlRoutes) {
          if (htmlRoute.loader) requests.push(htmlRoute.loader);
        }
        await Promise.all(requests.map((request) => input.loadModule(request)));
      }
    },
  };
}

/**
 * Merges top-level assets with per-route async chunk assets. Top-level assets come first
 */
function mergeAssets(topLevel?: AssetInfo, routeLevel?: AssetInfo): AssetInfo {
  const externalCss = [
    ...(topLevel?.externalCss ?? []),
    ...(routeLevel?.externalCss ?? []),
  ];

  return {
    css: [...(topLevel?.css ?? []), ...(routeLevel?.css ?? [])],
    // NOTE(@hassankhan): We still need to support SDK 55-57 deployments
    ...(externalCss.length > 0 ? { externalCss } : {}),
    js: [...(topLevel?.js ?? []), ...(routeLevel?.js ?? [])],
    favicon: topLevel?.favicon,
  };
}
