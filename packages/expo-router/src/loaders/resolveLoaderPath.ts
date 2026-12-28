import { encodeURISegment } from '../fork/getPathFromState-forks';
import type { UrlObject } from '../global-state/getRouteInfoFromState';
import { getSingularId } from '../utils/getSingularId';

/** Resolves the route context and current route info to the loader request/store key. */
export function resolveLoaderPath(contextKey: string, routeInfo: UrlObject | undefined): string {
  const contextPath = contextKey.startsWith('/') ? contextKey.slice(1) : contextKey;
  const params = encodeParams(routeInfo?.params);
  const resolvedPathname = `/${getSingularId(contextPath, { params })}`;
  const searchString = routeInfo?.searchParams?.toString() || '';

  return searchString ? `${resolvedPathname}?${searchString}` : resolvedPathname;
}

function encodeParams(params: UrlObject['params'] = {}) {
  return Object.fromEntries(
    Object.entries(params).map(([key, value]) => [
      key,
      Array.isArray(value)
        ? value.map((segment) => encodeURISegment(segment))
        : typeof value === 'string'
          ? encodeURISegment(value)
          : value,
    ])
  );
}
