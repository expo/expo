import isEqual from '../../vendor/react-fast-compare';
import type { RouteNode } from '../Route';
import { appendBaseUrl } from '../fork/getPathFromState';
import { getRouteInfoFromState } from '../global-state/getRouteInfoFromState';
import type { RouterConfig } from '../global-state/routerConfigContext';
import { resolveNavigationHref } from '../link/getStateForHref';
import { matchDynamicName, matchGroupName } from '../matchers';
import type { FocusedRouteState } from '../react-navigation/core/NavigationFocusedRouteStateContext';
import type { PartialRoute, Route } from '../react-navigation/routers';
import { findRouteNodeByName } from '../routeNode';
import type { ProtectedRedirectRoute } from '../views/Protected';

export function resolveGuardHref(
  href: string,
  source: RouteNode,
  layout: RouteNode,
  ancestry: FocusedRouteState,
  focusedScreen: Pick<Route<string>, 'name' | 'params'> | undefined,
  config: RouterConfig
): ProtectedRedirectRoute | undefined {
  const { linking, redirects } = config;
  // The imperative router treats these two hrefs as Back.
  if (!linking || href === '..' || href === '../') {
    return undefined;
  }

  const isRelative = href.startsWith('.');
  // The focused descendant can affect relative paths and how linking ranks route groups.
  if (source.type === 'layout' && (isRelative || hasGroupedDescendant(source))) {
    return undefined;
  }

  // The focused screen can override layout path params, for example via router.setParams.
  const sourceParams: Record<string, unknown> | undefined =
    isRelative && focusedScreen?.name === source.route && focusedScreen.params
      ? { ...focusedScreen.params }
      : undefined;

  try {
    const { segments: layoutSegments, params } = getRouteInfoFromState(ancestry);
    const segments = [...layoutSegments, ...source.route.split('/')];
    if (segments.at(-1) === 'index') {
      segments.pop();
    }
    if (
      isRelative &&
      (source.dynamic?.length ||
        segments.some((segment) => {
          const dynamic = matchDynamicName(segment);
          return dynamic && params[dynamic.name] == null;
        }))
    ) {
      return undefined;
    }

    const result = resolveNavigationHref(href, { segments, params }, linking, redirects);
    if ('externalHref' in result || !result.state) {
      return undefined;
    }

    let destination: PartialRoute<Route<string>> | undefined;
    let destinationState: typeof result.state | undefined = result.state;
    for (let current: FocusedRouteState | undefined = ancestry; current; ) {
      const currentRoute: FocusedRouteState['routes'][0] = current.routes[0];
      const route: PartialRoute<Route<string>> | undefined =
        destinationState?.routes[destinationState.index ?? destinationState.routes.length - 1];
      if (!route || !matchesLayoutRoute(currentRoute, route, sourceParams)) {
        return undefined;
      }
      current = currentRoute.state;
      destinationState = route.state;
    }
    if (destinationState) {
      destination =
        destinationState.routes[destinationState.index ?? destinationState.routes.length - 1];
    }

    const target = findRouteNodeByName(layout, destination?.name);
    if (target?.type !== 'route' || !destination?.path || destination.state) {
      return undefined;
    }

    // A replacement by name cannot carry the original path that browser history preserves.
    if (
      linking.getPathFromState(result.state, linking.config) !== appendBaseUrl(destination.path)
    ) {
      return undefined;
    }

    return { name: target.route, params: destination.params ?? {} };
  } catch {
    // A speculative parse must leave linking errors to the existing redirect.
    return undefined;
  }
}

function hasGroupedDescendant(node: RouteNode): boolean {
  return node.children.some(
    (child) => child.route.split('/').some(matchGroupName) || hasGroupedDescendant(child)
  );
}

function matchesLayoutRoute(
  current: FocusedRouteState['routes'][0],
  destination: PartialRoute<Route<string>>,
  sourceParams: Record<string, unknown> | undefined
) {
  if (current.name !== destination.name) {
    return false;
  }
  const currentParams: Record<string, unknown> = { ...current.params };
  const destinationParams: Record<string, unknown> = { ...destination.params };
  return current.name.split('/').every((segment) => {
    const dynamic = matchDynamicName(segment);
    if (!dynamic) {
      return true;
    }
    const name = dynamic.name;
    return (
      isEqual(currentParams[name], destinationParams[name]) &&
      (!sourceParams ||
        !Object.hasOwn(sourceParams, name) ||
        isEqual(sourceParams[name], currentParams[name]))
    );
  });
}
