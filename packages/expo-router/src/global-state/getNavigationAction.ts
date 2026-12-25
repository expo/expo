import type { RouteNode } from '../Route';
import type { ExpoLinkingOptions } from '../getLinkingConfig';
import { resolveRedirects } from '../getRoutesRedirects';
import { resolveHrefStringWithSegments } from '../link/href';
import {
  INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME,
  type InternalExpoRouterParams,
} from '../navigationParams';
import type { NavigationAction } from '../react-navigation/native';
import type { NavigationState } from '../react-navigation/routers';
import type { SingularOptions } from '../useScreens';
import { getRouteInfoFromState } from './getRouteInfoFromState';
import { resolveNavigationDestination } from './resolveNavigationDestination';
import type { RouterRegistry } from './routerRegistry';
import type { LinkToOptions, StoreRedirects } from './types';

export type NavigationResolution =
  | { status: 'action'; action: NavigationAction }
  | { status: 'external'; href: string }
  | { status: 'invalid'; href: string }
  // A mounted navigator rejects the navigation to a blocked route.
  | { status: 'rejected' };

export type NavigateActionConfig = {
  registry: RouterRegistry;
  routeNode?: RouteNode | null;
  linking?: Pick<ExpoLinkingOptions, 'config' | 'getStateFromPath'>;
  redirects?: StoreRedirects[];
};

export function getNavigateAction(
  baseHref: string,
  options: LinkToOptions,
  config: NavigateActionConfig,
  type: string | undefined,
  withAnchor: boolean | undefined,
  singular: SingularOptions | undefined,
  previewKey: string | undefined,
  navigationState: NavigationState
): NavigationResolution {
  if (!config.linking || !config.routeNode) {
    throw new Error('Attempted to link to route when no routes are present');
  }

  const routeInfo = getRouteInfoFromState(navigationState);
  const href = resolveRedirects(
    resolveHrefStringWithSegments(baseHref, routeInfo, options),
    config.redirects
  );
  if (typeof href !== 'string') {
    return { status: 'external', href: href.externalHref };
  }

  const state = config.linking.getStateFromPath!(href, config.linking.config, routeInfo.segments);
  if (!state || state.routes.length === 0) {
    return { status: 'invalid', href };
  }

  const internalParams: InternalExpoRouterParams = {
    ...(options.__internal__previewId !== undefined
      ? {
          [INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME]: options.__internal__previewId,
        }
      : {}),
  };
  const action = resolveNavigationDestination({
    targetState: state,
    navigationState,
    routeNode: config.routeNode,
    registry: config.registry,
    action: {
      type: type ?? 'NAVIGATE',
      payload: {
        singular,
        __internal__PreviewKey: previewKey,
        ...(options.__internal__popToNavigator ? { pop: true } : undefined),
      },
    },
    withAnchor,
    internalParams,
    // The zoom source id rides as a private option, not in the href, so the resolver can stamp it
    // onto the one presented route instead of propagating it through nested params.
    zoomTransitionSourceId: options.__internal__zoomTransitionSourceId,
  });

  return action ? { status: 'action', action } : { status: 'rejected' };
}
