import type { RouteNode } from '../Route';
import { findFocusedRoute } from '../fork/findFocusedRoute';
import type { ExpoLinkingOptions } from '../getLinkingConfig';
import { resolveRedirects } from '../getRoutesRedirects';
import { resolveHrefStringWithSegments } from '../link/href';
import {
  getInternalExpoRouterParams,
  INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME,
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME,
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

  // The href carries the source id on the destination screen only. The navigator that pushes the
  // zoom transition screen can be an ancestor of that screen, so it needs the id as well.
  const zoomTransitionSourceId = getInternalExpoRouterParams(findFocusedRoute(state)?.params)[
    INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME
  ];
  const internalParams: InternalExpoRouterParams = {
    ...(options.__internal__previewId !== undefined
      ? {
          [INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME]: options.__internal__previewId,
        }
      : {}),
    ...(zoomTransitionSourceId !== undefined
      ? { [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: zoomTransitionSourceId }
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
  });

  return action ? { status: 'action', action } : { status: 'rejected' };
}
