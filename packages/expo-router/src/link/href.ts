import type { UrlObject } from '../global-state/getRouteInfoFromState';
import type { LinkToOptions } from '../global-state/routing';
import type { Href } from '../types';
import { stringifySearchParams } from '../utils/queryParams';

/** Resolve an href object into a fully qualified, relative href. */
export const resolveHref = (href: Href | string): string => {
  return typeof href === 'string' ? href : resolveHrefObject(href, createQueryParams);
};

export function resolveHrefWithRepeatedParams(href: Exclude<Href, string>): string {
  return resolveHrefObject(href, stringifySearchParams);
}

function resolveHrefObject(
  href: Exclude<Href, string>,
  stringifyQuery: (params: Record<string, unknown>) => string
): string {
  const path = href.pathname ?? '';
  if (!href?.params) {
    return path;
  }
  const { pathname, params } = createQualifiedPathname(path, {
    ...href.params,
  });
  const { '#': fragment, ...query } = params;
  const paramsString = stringifyQuery(query);
  return (
    pathname +
    (paramsString ? `?${paramsString}` : '') +
    (fragment == null ? '' : `#${encodeURIComponent(fragment.toString())}`)
  );
}

export function resolveHrefStringWithSegments(
  href: string,
  { segments = [], params = {} }: Partial<UrlObject> = {},
  { relativeToDirectory }: LinkToOptions = {}
) {
  if (href.startsWith('.')) {
    // Resolve base path by merging the current segments with the params
    let base =
      segments
        ?.map((segment) => {
          if (!segment.startsWith('[')) return segment;

          if (segment.startsWith('[...')) {
            segment = segment.slice(4, -1);
            const param = params[segment];
            const parts = Array.isArray(param) ? param : param?.split(',');
            return parts?.map((part) => encodeURIComponent(part ?? '')).join('/') ?? '';
          } else {
            segment = segment.slice(1, -1);
            return encodeURIComponent(String(params[segment] ?? ''));
          }
        })
        .filter(Boolean)
        .join('/') ?? '/';

    if (relativeToDirectory) {
      base = `${base}/`;
    }

    const url = new URL(href, `http://hostname/${base}`);
    href = `${url.pathname}${url.search}${url.hash}`;
  }

  // Collapse leading slashes so a scheme-relative `//host/...` href — whether
  // smuggled in directly or produced by URL resolution above — cannot route
  // navigation cross-origin.
  return href.replace(/^\/+/, '/');
}

function createQualifiedPathname(
  pathname: string,
  params: Record<string, any>
): { pathname: string; params: any } {
  for (const [key, value] of Object.entries(params)) {
    const dynamicKey = `[${key}]`;
    const deepDynamicKey = `[...${key}]`;
    if (pathname.includes(dynamicKey)) {
      pathname = pathname.replace(dynamicKey, encodeParam(value));
    } else if (pathname.includes(deepDynamicKey)) {
      pathname = pathname.replace(deepDynamicKey, encodeParam(value));
    } else {
      continue;
    }

    delete params[key];
  }
  return { pathname, params };
}

function encodeParam(param: any): string {
  if (Array.isArray(param)) {
    return param.map((p) => encodeParam(p)).join('/');
  }

  return encodeURIComponent((param ?? '').toString());
}

function createQueryParams(params: Record<string, any>): string {
  return (
    Object.entries(params)
      // Allow nullish params
      .filter(([, value]) => value != null)
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value.toString())}`)
      .join('&')
  );
}
