import { ImmutableRequest } from '../ImmutableRequest';
import type { Manifest, MiddlewareInfo, Route } from '../manifest';
import { isForbiddenOrigin } from '../utils/checkOrigin';
import {
  getRedirectRewriteLocation,
  isMoreSpecificRoute,
  isResponse,
  parseParams,
} from '../utils/matchers';
import { MiddlewareModule, shouldRunMiddleware } from '../utils/middleware';
import { appendHeadersRecord, mergeHeaderInputs } from '../utils/headers';

const LOADER_PREFIX = '/_expo/loaders';

/** Internal errors class to indicate that the server has failed
 * @remarks
 * This should be thrown for unexpected errors, so they show up as crashes.
 * Typically malformed project structure, missing manifest, html or other files.
 */
export class ExpoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExpoError';
  }

  public static isExpoError(error: unknown): error is ExpoError {
    return !!error && error instanceof ExpoError;
  }
}

type ResponseInitLike = Omit<ResponseInit, 'headers'> & {
  headers: Headers;
  // Cloudflare specific response properties
  cf?: unknown;
  webSocket?: unknown;
};
type ResponseOverrides = { headers: Record<string, string | string[]> };
type CallbackRouteType = 'html' | 'api' | 'notFoundHtml' | 'notAllowedApi';
type CallbackRoute = (Route & { type: CallbackRouteType }) | { type: null };
// NOTE(@krystofwoldrich): For better general usability of the callback bodyInit could be also passed as arg.
// But we don't have a use case for it now, same for full HeaderInit type.
type BeforeResponseCallback = (
  responseInit: ResponseInitLike,
  route: CallbackRoute
) => ResponseInitLike;
function noopBeforeResponse(
  responseInit: ResponseInitLike,
  _route: CallbackRoute
): ResponseInitLike {
  return responseInit;
}

export interface RequestHandlerParams {
  /** Check cross-origin form submissions. Defaults to true; 'sec-only' skips the Origin fallback. */
  checkOrigin?: boolean | 'sec-only';
  /** Before handler response 4XX, not before unhandled error */
  beforeErrorResponse?: BeforeResponseCallback;
  /** Before handler responses */
  beforeResponse?: BeforeResponseCallback;
  /** Before handler HTML responses, not before 404 HTML */
  beforeHTMLResponse?: BeforeResponseCallback;
  /** Before handler API responses */
  beforeAPIResponse?: BeforeResponseCallback;
}

export interface RequestHandlerInput {
  isDevelopment?: boolean;
  getHtml(request: Request, route: Route): Promise<string | ReadableStream | Response | null>;
  getRoutesManifest(): Promise<Manifest | null>;
  getApiRoute(route: Route): Promise<any>;
  getMiddleware(route: MiddlewareInfo): Promise<MiddlewareModule>;
  getLoaderData(request: Request, route: Route): Promise<Response>;
}

export function createRequestHandler({
  getRoutesManifest,
  getHtml,
  getApiRoute,
  getMiddleware,
  getLoaderData,
  isDevelopment = false,
  checkOrigin = true,
  beforeErrorResponse = noopBeforeResponse,
  beforeResponse = noopBeforeResponse,
  beforeHTMLResponse = noopBeforeResponse,
  beforeAPIResponse = noopBeforeResponse,
}: RequestHandlerParams & RequestHandlerInput) {
  if (isDevelopment && checkOrigin) {
    checkOrigin = 'sec-only';
  }

  let manifest: Manifest | null = null;

  return async function handler(request: Request): Promise<Response> {
    manifest = await getRoutesManifest();
    return requestHandler(request, manifest);
  };

  async function requestHandler(incomingRequest: Request, manifest: Manifest | null) {
    if (!manifest) {
      // NOTE(@EvanBacon): Development error when Expo Router is not setup.
      // NOTE(@kitten): If the manifest is not found, we treat this as
      // an SSG deployment and do nothing
      return createResponse(null, null, 'Not found', {
        status: 404,
        headers: new Headers({
          'Content-Type': 'text/plain',
        }),
      });
    }

    let request = incomingRequest;
    let url = new URL(request.url);

    if (isForbiddenOrigin(request, checkOrigin, manifest.origin)) {
      return createResponse(
        null,
        null,
        'This request was blocked because it came from a different origin.',
        {
          status: 403,
          headers: new Headers({
            'Content-Type': 'text/plain',
          }),
        }
      );
    }

    const globalOverrides = manifest.headers ? { headers: manifest.headers } : undefined;
    // `pageHeaders` rules apply to HTML and loader responses, matched on the request pathname.
    const pageOverrides = { headers: resolveRouteHeaders(url.pathname) };

    if (manifest.middleware) {
      const middleware = await getMiddleware(manifest.middleware);
      // Pass the route a loader endpoint resolves to, so matchers can't be bypassed via `/_expo/loaders/...`.
      const effectivePathname = url.pathname.startsWith(LOADER_PREFIX + '/')
        ? url.pathname.slice(LOADER_PREFIX.length).replace(/\/index$/, '/')
        : url.pathname;
      if (shouldRunMiddleware(request, middleware, effectivePathname)) {
        const middlewareResponse = await middleware.default(new ImmutableRequest(request));
        if (middlewareResponse instanceof Response) {
          return middlewareResponse;
        }
        // If middleware returns undefined/void, continue to route matching
      }
    }

    if (manifest.redirects) {
      for (const route of manifest.redirects) {
        if (!route.namedRegex.test(url.pathname)) {
          continue;
        }

        if (route.methods && !route.methods.includes(request.method)) {
          continue;
        }

        return respondRedirect(url, request, route);
      }
    }

    if (manifest.rewrites) {
      for (const route of manifest.rewrites) {
        if (!route.namedRegex.test(url.pathname)) {
          continue;
        }

        if (route.methods && !route.methods.includes(request.method)) {
          continue;
        }

        // Replace URL and Request with rewrite target
        url = new URL(getRedirectRewriteLocation(url, request, route), url);
        request = new Request(url, request);
      }
    }

    let apiRoute: Route | undefined;
    const findApiRoute = () =>
      manifest.apiRoutes.find((route) => route.namedRegex.test(url.pathname));

    // First, test static routes and loader data requests
    if (request.method === 'GET' || request.method === 'HEAD') {
      const isLoaderRequest = url.pathname.startsWith(LOADER_PREFIX + '/');
      const matchedPath = isLoaderRequest
        ? url.pathname.slice(LOADER_PREFIX.length).replace(/\/index$/, '/')
        : url.pathname;

      for (const route of manifest.htmlRoutes) {
        if (!route.namedRegex.test(matchedPath)) {
          continue;
        }

        // Handle loader data requests for client-side navigation
        if (isLoaderRequest) {
          if (!route.loader) {
            continue; // Route matched but has no loader
          }
          // Create a request with the actual route path so `parseParams()` works correctly
          // NOTE(@hassankhan): Relocate the request rewriting logic from here
          url.pathname = matchedPath;
          const loaderRequest = new Request(url, request);
          return createResponseFrom(
            'api',
            route,
            await getLoaderData(loaderRequest, route),
            pageOverrides
          );
        }

        apiRoute ??= findApiRoute();
        if (apiRoute && isMoreSpecificRoute(apiRoute, route)) {
          continue;
        }

        const html = await getHtml(request, route);
        return respondHTML(html, route, pageOverrides);
      }
    }

    // Next, test API routes
    apiRoute ??= findApiRoute();
    if (apiRoute) {
      const mod = await getApiRoute(apiRoute);
      return await respondAPI(mod, request, apiRoute, globalOverrides);
    }

    // Finally, test 404 routes
    if (request.method === 'GET' || request.method === 'HEAD') {
      for (const route of manifest.notFoundRoutes) {
        if (!route.namedRegex.test(url.pathname)) {
          continue;
        }

        try {
          const contents = await getHtml(request, route);
          return respondNotFoundHTML(contents, route, pageOverrides);
        } catch {
          // NOTE(@krystofwoldrich): Should we show a dismissible RedBox in development?
          // Handle missing/corrupted not found route files
          continue;
        }
      }
    }

    // 404
    return createResponse(
      null,
      null,
      'Not found',
      {
        status: 404,
        headers: new Headers({ 'Content-Type': 'text/plain' }),
      },
      globalOverrides
    );
  }

  function createResponse(
    routeType: CallbackRouteType | null = null,
    route: (Route & { type?: CallbackRouteType }) | null,
    bodyInit: BodyInit | null,
    responseInit: ResponseInitLike,
    overrides?: ResponseOverrides
  ): Response {
    const originalStatus = responseInit.status;
    let callbackRoute: CallbackRoute;
    if (route && routeType) {
      route.type = routeType;
      callbackRoute = route as CallbackRoute;
    } else {
      callbackRoute = { type: null };
    }

    let modifiedResponseInit = responseInit;

    // Headers already set on the response are never replaced (see `PageHeaderInfo` for the
    // full precedence order)
    if (overrides?.headers) {
      appendHeadersRecord(modifiedResponseInit.headers, overrides.headers, false);
    }

    // Callback call order matters, general rule is to call more specific callbacks first.
    if (routeType === 'html') {
      modifiedResponseInit = beforeHTMLResponse(modifiedResponseInit, callbackRoute);
    }
    if (routeType === 'api') {
      modifiedResponseInit = beforeAPIResponse(modifiedResponseInit, callbackRoute);
    }
    // Second to last is error response callback
    if (
      typeof originalStatus === 'number' &&
      (originalStatus === 0 /* Response.error() */ || originalStatus > 399)
    ) {
      modifiedResponseInit = beforeErrorResponse(modifiedResponseInit, callbackRoute);
    }
    // Generic before response callback last
    modifiedResponseInit = beforeResponse(modifiedResponseInit, callbackRoute);

    if (originalStatus === 0) {
      // Response.error() results in status 0, which will cause new Response() to fail.
      // We convert it to 500 only if originally 0, if cbs set the values to 0, we don't protect against it.
      modifiedResponseInit.status = 500;
    }
    return new Response(bodyInit, modifiedResponseInit);
  }

  function createResponseFrom(
    routeType: CallbackRouteType | null = null,
    route: (Route & { type?: CallbackRouteType }) | null,
    response: Response,
    overrides?: ResponseOverrides
  ): Response {
    const modifiedResponseInit: ResponseInitLike = {
      headers: new Headers(response.headers),
      status: response.status,
      statusText: response.statusText,
      // NOTE(@kitten): Depending on if workerd types are used this may not be defined
      cf: (response as Response & { cf?: unknown }).cf,
      webSocket: (response as Response & { webSocket?: unknown }).webSocket,
    };
    return createResponse(routeType, route, response.body, modifiedResponseInit, overrides);
  }

  async function respondNotFoundHTML(
    html: string | ReadableStream | Response | null,
    route: Route,
    overrides?: ResponseOverrides
  ): Promise<Response> {
    if (typeof html === 'string') {
      return createResponse(
        'notFoundHtml',
        route,
        html,
        {
          status: 404,
          headers: new Headers({
            'Content-Type': 'text/html',
          }),
        },
        overrides
      );
    }

    if (isResponse(html)) {
      // Only used for development errors
      return html;
    }

    if (html != null) {
      return createResponse(
        'notFoundHtml',
        route,
        html,
        {
          status: 404,
          headers: new Headers({
            'Content-Type': 'text/html',
          }),
        },
        overrides
      );
    }

    throw new ExpoError(`HTML route file ${route.page}.html could not be loaded`);
  }

  async function respondAPI(mod: any, request: Request, route: Route, overrides?: ResponseOverrides): Promise<Response> {
    if (!mod || typeof mod !== 'object') {
      throw new ExpoError(`API route module ${route.page} could not be loaded`);
    }

    if (isResponse(mod)) {
      // Only used for development API route bundling errors
      return mod;
    }

    const handler = mod[request.method];
    if (!handler || typeof handler !== 'function') {
      return createResponse(
        'notAllowedApi',
        route,
        'Method not allowed',
        {
          status: 405,
          headers: new Headers({
            'Content-Type': 'text/plain',
          }),
        },
        overrides
      );
    }

    const params = parseParams(request, route);
    const response = await handler(request, params);
    if (!isResponse(response)) {
      throw new ExpoError(
        `API route ${request.method} handler ${route.page} resolved to a non-Response result`
      );
    }

    return createResponseFrom('api', route, response, overrides);
  }

  function respondHTML(
    html: string | ReadableStream | Response | null,
    route: Route,
    overrides?: ResponseOverrides
  ): Response {
    if (typeof html === 'string') {
      return createResponse(
        'html',
        route,
        html,
        {
          status: 200,
          headers: new Headers({
            'Content-Type': 'text/html',
          }),
        },
        overrides
      );
    }

    if (isResponse(html)) {
      // Only used for development error responses
      return html;
    }

    if (html != null) {
      return createResponse(
        'html',
        route,
        html,
        {
          status: 200,
          headers: new Headers({
            'Content-Type': 'text/html',
          }),
        },
        overrides
      );
    }

    throw new ExpoError(`HTML route file ${route.page}.html could not be loaded`);
  }

  function respondRedirect(url: URL, request: Request, route: Route): Response {
    // NOTE(@krystofwoldrich): @expo/server would not redirect when location was empty,
    // it would keep searching for match and eventually return 404. Worker redirects to origin.
    const target = getRedirectRewriteLocation(url, request, route);

    let status: number;
    if (request.method === 'GET' || request.method === 'HEAD') {
      status = route.permanent ? 301 : 302;
    } else {
      status = route.permanent ? 308 : 307;
    }

    return new Response(null, {
      status,
      headers: { Location: target },
    });
  }

  function resolveRouteHeaders(pathname: string): Record<string, string | string[]> {
    const pageHeaderRules = (manifest?.pageHeaders ?? []).filter((rule) =>
      rule.namedRegex.test(pathname)
    );

    let mergedHeaders = manifest?.headers ?? {};
    for (const rule of pageHeaderRules) {
      mergedHeaders = mergeHeaderInputs(mergedHeaders, rule.headers);
    }
    return mergedHeaders;
  }
}
