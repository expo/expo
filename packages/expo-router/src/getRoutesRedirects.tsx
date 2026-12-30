import * as Linking from 'expo-linking';
import { createElement, useEffect, useRef } from 'react';

import { extractExpoPathFromURL } from './fork/extractPathFromURL';
import { cleanPath } from './fork/getStateFromPath-forks';
import type { RedirectConfig } from './getRoutesCore';
import type { StoreRedirects } from './global-state/types';
import { matchDynamicName, matchGroupName } from './matchers';
import { escapeStringRegexp } from './utils/escapeStringRegexp';
import { hasUrlProtocolPrefix, shouldLinkExternally } from './utils/url';

// Matches the whole path, like the server. `cleanPath` output has no leading slash and one trailing slash.
export function getRedirectSourceRegex(source: string) {
  const pattern = source
    .split('/')
    .filter((segment) => segment && segment !== 'index')
    .map((segment) => {
      const dynamicName = matchDynamicName(segment);
      if (dynamicName?.deep) {
        return '.+\\/';
      } else if (dynamicName) {
        return '[^/]+\\/';
      } else if (matchGroupName(segment)) {
        return `(?:${escapeStringRegexp(segment)}\\/)?`;
      }
      return `${escapeStringRegexp(segment)}\\/`;
    })
    .join('');
  // `cleanPath('/')` returns `/`, so the root source needs a slash.
  return new RegExp(`^${pattern || '\\/'}$`);
}

export function applyRedirects(
  url: string | null | undefined,
  redirects: StoreRedirects[] | undefined
): string | undefined | null {
  const resolved = resolveIncomingRedirect(url, redirects);
  if (resolved && typeof resolved !== 'string') {
    Linking.openURL(resolved.externalHref);
    return null;
  }
  return resolved;
}

export function resolveIncomingRedirect(
  url: string | null | undefined,
  redirects: StoreRedirects[] | undefined,
  resolveInternal = false
): string | { externalHref: string } | undefined | null {
  if (typeof url !== 'string' || !redirects?.length) {
    return url;
  }

  if (hasUrlProtocolPrefix(url)) {
    try {
      const path = extractExpoPathFromURL([], url);
      const resolved = resolveRedirects(path, redirects);
      if (typeof resolved !== 'string' || (resolveInternal && resolved !== path)) {
        return resolved;
      }
    } catch {
      // The native intent hook can still handle an invalid URL or a path with a redirect loop.
    }
  }
  return resolveRedirects(url, redirects);
}

export function resolveRedirects(
  url: string,
  redirects: StoreRedirects[] | undefined,
  visitedPaths = new Set<string>()
): string | { externalHref: string } {
  if (!redirects) {
    return url;
  }

  const nextUrl = cleanPath(url);
  const redirect = redirects.find(([regex]) => regex.test(nextUrl));

  if (!redirect) {
    return url;
  }

  if (visitedPaths.has(nextUrl)) {
    throw new Error(
      `Redirect loop: "${url}" redirects back to itself through the redirects and rewrites. Change a "source" or "destination" in the "expo-router" config plugin options so that the redirects end on a route.`
    );
  }
  visitedPaths.add(nextUrl);

  if (redirect[2]) {
    let href = redirect[1].destination;

    if (href.startsWith('//') && process.env.EXPO_OS !== 'web') {
      href = `https:${href}`;
    }

    return { externalHref: href };
  }

  return resolveRedirects(convertRedirect(url, redirect[1]), redirects, visitedPaths);
}

export function getRedirectModule(redirectConfig: RedirectConfig) {
  return {
    default: function RedirectComponent() {
      const path = require('./hooks').useRouteInfo().pathnameWithParams;
      const isPreview = require('./link/preview/PreviewRouteContext').useIsPreview();
      const opened = useRef(false);
      const isExternal = shouldLinkExternally(redirectConfig.destination);
      const href = isExternal ? redirectConfig.destination : convertRedirect(path, redirectConfig);
      const externalHref = process.env.EXPO_OS !== 'web' && isExternal ? href : undefined;

      useEffect(() => {
        if (!externalHref || isPreview || opened.current) {
          return;
        }

        // Strict Mode can replay the effect for the same visit.
        opened.current = true;
        Linking.openURL(externalHref.startsWith('//') ? `https:${externalHref}` : externalHref);
      }, [externalHref, isPreview]);

      if (externalHref) {
        return null;
      }

      return createElement(require('./link/Link').Redirect, {
        href,
      });
    },
  };
}

export function convertRedirect(path: string, config: RedirectConfig) {
  const params: Record<string, string | string[]> = {};

  const suffixIndex = path.search(/[?#]/);
  const pathname = suffixIndex === -1 ? path : path.slice(0, suffixIndex);
  const suffix = suffixIndex === -1 ? '' : path.slice(suffixIndex);
  const parts = pathname.split('/').filter(Boolean);
  const sourceParts = config.source.split('/').filter(Boolean);

  for (const [index, sourcePart] of sourceParts.entries()) {
    const dynamicName = matchDynamicName(sourcePart);
    if (!dynamicName) {
      continue;
    } else if (!dynamicName.deep) {
      params[dynamicName.name] = parts[index]!;
      continue;
    } else {
      params[dynamicName.name] = parts.slice(index);
      break;
    }
  }

  const destination = `/${mergeVariablesWithPath(config.destination, params)}`;
  const sourceOnlyParams = Object.entries(params);
  if (!sourceOnlyParams.length) {
    return `${destination}${suffix}`;
  }

  // Like `expo-server`, source-only params go first, and an original param with the same name is dropped.
  const hashIndex = suffix.indexOf('#');
  const hash = hashIndex === -1 ? '' : suffix.slice(hashIndex);
  const query = new URLSearchParams(
    sourceOnlyParams.map(([name, value]) => [name, Array.isArray(value) ? value.join('/') : value])
  );
  for (const [name, value] of new URLSearchParams(
    hashIndex === -1 ? suffix : suffix.slice(0, hashIndex)
  )) {
    if (!query.has(name)) {
      query.append(name, value);
    }
  }
  return `${destination}?${query}${hash}`;
}

export function mergeVariablesWithPath(path: string, params: Record<string, string | string[]>) {
  return path
    .split('/')
    .map((part) => {
      const dynamicName = matchDynamicName(part);
      if (!dynamicName) {
        return part;
      } else {
        const param = params[dynamicName.name];
        delete params[dynamicName.name];
        if (!Array.isArray(param)) {
          return param;
        }
        return dynamicName.deep ? param.join('/') : param[0];
      }
    })
    .filter(Boolean)
    .join('/');
}

/**
 * Applies the page rewrites to a path the way `expo-server` does: one pass in rule order. Source
 * params that the destination does not use become query params.
 */
export function applyPageRewrites(path: string, rewrites: StoreRedirects[]): string {
  for (const [regex, rewrite] of rewrites) {
    if (regex.test(cleanPath(path))) {
      path = getRewriteLocation(path, rewrite);
    }
  }
  return path;
}

// Mirrors `getRedirectRewriteLocation` in `expo-server`.
function getRewriteLocation(path: string, rewrite: RedirectConfig) {
  const url = new URL(path, 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean);
  const params: Record<string, string> = {};
  for (const [index, sourcePart] of rewrite.source.split('/').filter(Boolean).entries()) {
    const dynamicName = matchDynamicName(sourcePart);
    if (dynamicName?.deep) {
      params[dynamicName.name] = parts.slice(index).join('/');
      break;
    } else if (dynamicName) {
      params[dynamicName.name] = parts[index]!;
    }
  }

  const pathname = rewrite.destination
    .split('/')
    .map((segment) => {
      const dynamicName = matchDynamicName(segment);
      const value = dynamicName ? params[dynamicName.name] : undefined;
      if (!dynamicName || value === undefined) {
        return segment;
      }
      delete params[dynamicName.name];
      // A single dynamic segment takes only the first segment of a catch-all value.
      return dynamicName.deep ? value : value.split('/')[0];
    })
    .join('/');

  const target = new URL(pathname, 'http://localhost');
  for (const [key, value] of Object.entries(params)) {
    target.searchParams.append(key, value);
  }
  for (const [key, value] of url.searchParams) {
    if (!target.searchParams.has(key)) {
      target.searchParams.append(key, value);
    }
  }
  return `${target.pathname}${target.search}${url.hash}`;
}
