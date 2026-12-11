import type { ExpoLinkingOptions } from '../getLinkingConfig';
import { resolveRedirects } from '../getRoutesRedirects';
import type { UrlObject } from '../global-state/getRouteInfoFromState';
import type { LinkToOptions, StoreRedirects } from '../global-state/types';
import type { Href } from '../types';
import { resolveHref, resolveHrefStringWithSegments } from './href';

export function getStateForHref(
  href: Href | string,
  routeInfo: Pick<UrlObject, 'segments'>,
  linking: ExpoLinkingOptions | undefined,
  options?: LinkToOptions
) {
  href = resolveHref(href);
  href = resolveHrefStringWithSegments(href, routeInfo, options);
  return linking?.getStateFromPath!(href, linking.config, routeInfo.segments);
}

export function resolveNavigationHref(
  href: string,
  routeInfo: Pick<UrlObject, 'segments' | 'params'>,
  linking: Pick<ExpoLinkingOptions, 'config' | 'getStateFromPath'>,
  redirects: StoreRedirects[] | undefined,
  options?: LinkToOptions
) {
  const resolvedHref = resolveRedirects(
    resolveHrefStringWithSegments(href, routeInfo, options),
    redirects
  );
  if (typeof resolvedHref !== 'string') {
    return resolvedHref;
  }
  return {
    href: resolvedHref,
    state: linking.getStateFromPath(resolvedHref, linking.config, routeInfo.segments),
  };
}
