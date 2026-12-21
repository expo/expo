import type { RouteNode } from '../Route';
import type { ResultState } from '../fork/getStateFromPath';
import type { ExpoLinkingOptions } from '../getLinkingConfig';
import { resolveRedirects } from '../getRoutesRedirects';
import { resolveHrefStringWithSegments } from '../link/href';
import {
  getInternalExpoRouterParams,
  INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME,
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME,
  removeParams,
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

  const parsedState = config.linking.getStateFromPath!(
    href,
    config.linking.config,
    routeInfo.segments
  );
  if (!parsedState || parsedState.routes.length === 0) {
    return { status: 'invalid', href };
  }

  // The href puts the zoom source ID on the focused screen. Move it to the internal params, so
  // the navigator that presents the destination, which can be a nested layout, owns the zoom.
  const { state, zoomSourceId } = takeZoomSourceId(parsedState);
  const internalParams: InternalExpoRouterParams = {
    ...(zoomSourceId !== undefined
      ? { [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: zoomSourceId }
      : {}),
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
  });

  return action ? { status: 'action', action } : { status: 'rejected' };
}

function takeZoomSourceId(state: ResultState): { state: ResultState; zoomSourceId?: unknown } {
  const index = state.index ?? state.routes.length - 1;
  const route = state.routes[index];
  if (!route) {
    return { state };
  }
  if (route.state) {
    // `getStateFromPath` builds every nested state as a `ResultState`.
    const nested = takeZoomSourceId(route.state as ResultState);
    if (nested.zoomSourceId === undefined) {
      return { state };
    }
    return {
      state: { ...state, routes: state.routes.with(index, { ...route, state: nested.state }) },
      zoomSourceId: nested.zoomSourceId,
    };
  }
  const zoomSourceId = getInternalExpoRouterParams(route.params)[
    INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME
  ];
  if (zoomSourceId === undefined) {
    return { state };
  }
  const params = removeParams(route.params, [
    INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME,
  ]);
  return {
    state: { ...state, routes: state.routes.with(index, { ...route, params }) },
    zoomSourceId,
  };
}
