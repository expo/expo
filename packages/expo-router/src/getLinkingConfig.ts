import * as Linking from 'expo-linking';

import type { RouteNode } from './Route';
import {
  INTERNAL_SLOT_NAME,
  NATIVE_INTENT_FILE_REGEX,
  NOT_FOUND_ROUTE_NAME,
  SITEMAP_ROUTE_NAME,
} from './constants';
import type { State } from './fork/getPathFromState';
import { stripBaseUrl } from './fork/getStateFromPath-forks';
import { getReactNavigationConfig } from './getReactNavigationConfig';
import { applyPageRewrites, resolveIncomingRedirect } from './getRoutesRedirects';
import type { StoreRedirects } from './global-state/types';
import { getInitialURL, getPathFromState, getStateFromPath, subscribe } from './link/linking';
import type { LinkingOptions } from './react-navigation/native';
import type { NativeIntent, RequireContext } from './types';

export function getNavigationConfig(
  routes: RouteNode,
  metaOnly: boolean,
  { sitemap, notFound }: { sitemap: boolean; notFound: boolean }
) {
  const config = getReactNavigationConfig(routes, metaOnly);
  const sitemapRoute = (() => {
    const path = '_sitemap';
    if (sitemap === false || isPathInRootConfig(config, path)) {
      return {};
    }
    return generateLinkingPathInRoot(SITEMAP_ROUTE_NAME, path, metaOnly);
  })();

  const notFoundRoute = (() => {
    const path = '*not-found';
    if (notFound === false || isPathInRootConfig(config, path)) {
      return {};
    }
    return generateLinkingPathInRoot(NOT_FOUND_ROUTE_NAME, path, metaOnly);
  })();

  return {
    screens: {
      [INTERNAL_SLOT_NAME]: {
        path: '',
        ...config,
      },
      ...sitemapRoute,
      ...notFoundRoute,
    },
  };
}

export type ExpoLinkingOptions<T extends object = Record<string, unknown>> = LinkingOptions<T> & {
  getPathFromState: typeof getPathFromState;
  getStateFromPath: typeof getStateFromPath;
  openInitialExternalRedirect: () => void;
  /** Web only: the initial URL when a server rewrite changed it, so the address bar can keep it. */
  initialRewriteSource?: string;
  /** Web only: the path the server renders for a page request, when a rewrite changes it. */
  rewritePagePath?: (url: string) => string | undefined;
};

export type LinkingConfigOptions = {
  metaOnly?: boolean;
  serverUrl?: string;
  getInitialURL?: typeof getInitialURL;
  redirects?: StoreRedirects[];
  /** Rewrites that the server applies to page requests. Only web page URLs use them. */
  pageRewrites?: StoreRedirects[];
};

interface RouterOptions {
  skipGenerated: boolean;
  sitemap: boolean;
  notFound: boolean;
}

export function getLinkingConfig(
  routes: RouteNode,
  context: RequireContext,
  {
    metaOnly = true,
    serverUrl,
    redirects,
    pageRewrites,
    skipGenerated,
    sitemap,
    notFound,
  }: LinkingConfigOptions & RouterOptions
): ExpoLinkingOptions {
  // Returning `undefined` / `null` from `getInitialURL` are valid values, so we need to track if it's been called.
  let hasCachedInitialUrl = false;
  let initialUrl: ReturnType<typeof getInitialURL> | undefined;
  let initialExternalHref: string | undefined;

  const nativeLinkingKey = context.keys().find((key) => NATIVE_INTENT_FILE_REGEX.test(key));
  const nativeLinking: NativeIntent | undefined = nativeLinkingKey
    ? context(nativeLinkingKey)
    : undefined;

  function stageInitialExternalRedirect(
    href: ReturnType<typeof resolveIncomingRedirect>
  ): href is { externalHref: string } {
    if (href && typeof href !== 'string') {
      initialExternalHref = href.externalHref;
      return true;
    }
    return false;
  }

  function redirectInitialUrl(url: string | null | undefined) {
    const href = resolveIncomingRedirect(url, redirects);
    if (stageInitialExternalRedirect(href)) {
      return '/';
    }
    if (href && typeof nativeLinking?.redirectSystemPath === 'function') {
      const rewritten = nativeLinking.redirectSystemPath({ path: href, initial: true });
      return rewritten instanceof Promise
        ? rewritten.then(checkRewrittenPath)
        : checkRewrittenPath(rewritten);
    }
    return checkRewrittenPath(href);
  }

  // The server renders the rewrite destination for a page request, so the app must render it too.
  function rewritePagePath(url: string) {
    const path = stripBaseUrl(url);
    const href = applyPageRewrites(path, pageRewrites ?? []);
    return href === path ? undefined : href;
  }
  const initialRewrite =
    process.env.EXPO_OS === 'web' && serverUrl !== undefined
      ? rewritePagePath(serverUrl)
      : undefined;

  function checkRewrittenPath(path: string | null | undefined) {
    const href = resolveIncomingRedirect(path, redirects, true);
    return stageInitialExternalRedirect(href) ? '/' : href;
  }

  const config = getNavigationConfig(routes, metaOnly, {
    sitemap: skipGenerated ? false : sitemap,
    notFound: skipGenerated ? false : notFound,
  });

  return {
    prefixes: [],
    config,
    // A custom getInitialURL is used on native to ensure the app always starts at
    // the root path if it's launched from something other than a deep link.
    // This helps keep the native functionality working like the web functionality.
    // For example, if you had a root navigator where the first screen was `/settings` and the second was `/index`
    // then `/index` would be used on web and `/settings` would be used on native.
    getInitialURL() {
      // Expo Router calls `getInitialURL` twice, which may confuse the user if they provide a custom `getInitialURL`.
      // Therefore we memoize the result.
      if (!hasCachedInitialUrl) {
        if (process.env.EXPO_OS === 'web') {
          initialUrl = initialRewrite ?? serverUrl ?? getInitialURL();
        } else {
          initialUrl = serverUrl ?? getInitialURL();

          if (typeof initialUrl === 'string') {
            initialUrl = redirectInitialUrl(initialUrl);
          } else if (initialUrl) {
            initialUrl = initialUrl.then(redirectInitialUrl);
          }
        }
        hasCachedInitialUrl = true;
      }
      return initialUrl;
    },
    initialRewriteSource: initialRewrite === undefined ? undefined : serverUrl,
    rewritePagePath: process.env.EXPO_OS === 'web' ? rewritePagePath : undefined,
    openInitialExternalRedirect() {
      if (initialExternalHref) {
        const href = initialExternalHref;
        initialExternalHref = undefined;
        Linking.openURL(href);
      }
    },
    subscribe: subscribe(nativeLinking, redirects),
    getStateFromPath,
    getPathFromState(state: State, options: Parameters<typeof getPathFromState>[1]) {
      return (
        getPathFromState(state, {
          ...config,
          ...options,
          screens: config.screens ?? options?.screens ?? {},
        }) ?? '/'
      );
    },
  };
}

function isPathInRootConfig(
  config: ReturnType<typeof getReactNavigationConfig>,
  path: string
): boolean {
  return Object.values(config.screens).some((screenConfig) =>
    typeof screenConfig === 'string' ? screenConfig === path : screenConfig.path === path
  );
}

function generateLinkingPathInRoot(name: string, path: string, metaOnly: boolean) {
  if (metaOnly) {
    return { [name]: path };
  }
  return {
    [name]: { path },
  };
}
