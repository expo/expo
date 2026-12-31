import type { RouteNode } from './Route';
import { getLayoutAnchor } from './layoutAnchor';
import type { PartialRoute, Route as NavigationRoute } from './react-navigation/routers';
import { sortRoutesWithInitial } from './sortRoutes';

export function findRouteNodeByName(
  node: RouteNode | null | undefined,
  name: string | undefined
): RouteNode | undefined {
  return node?.children.find((child) => child.route === name);
}

export function findRouteNodeAndParamsForState(
  node: RouteNode | null | undefined,
  state: PartialRoute<NavigationRoute<string>>['state']
): { routeNode: RouteNode | undefined; params: Record<string, unknown> } {
  const params: Record<string, unknown> = {};
  if (!state) {
    return { routeNode: undefined, params };
  }
  let routeNode = node ?? undefined;

  while (state) {
    const route: PartialRoute<NavigationRoute<string>> | undefined =
      state.routes[state.index ?? state.routes.length - 1];
    Object.assign(params, route?.params);
    routeNode = findRouteNodeByName(routeNode, route?.name);
    state = route?.state;
  }

  return { routeNode, params };
}

export function getValidInitialRoute(node: RouteNode | null): RouteNode | undefined {
  return node ? findRouteNodeByName(node, getLayoutAnchor(node)) : undefined;
}

export const getValidInitialRouteName = (node: RouteNode | null) =>
  node ? getLayoutAnchor(node) : undefined;

// The cache is keyed by `RouteNode`, so it resets when Fast Refresh builds a new route tree.
const sortedRouteNames = new WeakMap<
  RouteNode,
  { initialRouteName: string | undefined; routeNames: string[] }
>();

/**
 * Returns the names of the node's children, sorted like a mounted navigator sorts them.
 * Every call returns the same array, so do not change it.
 */
export function getSortedRouteNames(node: RouteNode): string[] {
  const initialRouteName = getValidInitialRouteName(node);
  const cached = sortedRouteNames.get(node);
  // A layout that is still loading has no known anchor, so the order can change after it loads.
  if (cached && cached.initialRouteName === initialRouteName) {
    return cached.routeNames;
  }
  const routeNames = [...node.children]
    .sort(sortRoutesWithInitial(initialRouteName))
    .map((child) => child.route);
  sortedRouteNames.set(node, { initialRouteName, routeNames });
  return routeNames;
}
