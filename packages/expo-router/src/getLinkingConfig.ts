import { Platform } from 'expo';
import * as Linking from 'expo-linking';

import type { RouteNode } from './Route';
import { INTERNAL_SLOT_NAME, NOT_FOUND_ROUTE_NAME, SITEMAP_ROUTE_NAME } from './constants';
import type { State } from './fork/getPathFromState';
import { getReactNavigationConfig } from './getReactNavigationConfig';
import { resolveIncomingRedirect } from './getRoutesRedirects';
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
};

export type LinkingConfigOptions = {
  metaOnly?: boolean;
  serverUrl?: string;
  getInitialURL?: typeof getInitialURL;
  redirects?: StoreRedirects[];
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
    skipGenerated,
    sitemap,
    notFound,
  }: LinkingConfigOptions & RouterOptions,
  compiledConfig?: ReturnType<typeof getNavigationConfig>
): ExpoLinkingOptions {
  // Returning `undefined` / `null` from `getInitialURL` are valid values, so we need to track if it's been called.
  let hasCachedInitialUrl = false;
  let initialUrl: ReturnType<typeof getInitialURL> | undefined;
  let initialExternalHref: string | undefined;

  const nativeLinkingKey = compiledConfig
    ? undefined
    : context.keys().find((key) => key.match(/^\.\/\+native-intent\.[tj]sx?$/));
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

  function checkRewrittenPath(path: string | null | undefined) {
    const href = resolveIncomingRedirect(path, redirects, true);
    return stageInitialExternalRedirect(href) ? '/' : href;
  }

  const config =
    (metaOnly ? compiledConfig : undefined) ??
    getNavigationConfig(routes, metaOnly, {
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
        if (Platform.OS === 'web') {
          initialUrl = serverUrl ?? getInitialURL();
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
