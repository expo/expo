import { use } from 'react';

import type { RouteNode } from '../Route';
import { createSeededNavigationState } from '../global-state/createSeededNavigationState';
import type {
  NavigationAction,
  NavigationState,
  RouteReplacement,
} from '../react-navigation/routers';
import { getChainFromRouteKey } from '../react-navigation/routers/stateKeys';
import { findRouteNodeByName } from '../routeNode';
import { BlockedRoutesContext, type BlockedRoutes } from './BlockedRoutesContext';

type Replacements = BlockedRoutes['replacements'] | undefined;

// The blocked routes of this layout's navigator. A nested navigator ignores the value of its parent.
export function useBlockedReplacements(contextKey: string | undefined): Replacements {
  const blockedRoutes = use(BlockedRoutesContext);
  return blockedRoutes && blockedRoutes.contextKey === contextKey
    ? blockedRoutes.replacements
    : undefined;
}

// The route that takes the place of the focused route when a guard removed it.
export function getFocusedReplacement(
  state: NavigationState,
  routeNames: string[],
  replacements: Replacements
): RouteReplacement | undefined {
  const focusedName = state.routes[state.index]?.name;
  return focusedName !== undefined && !routeNames.includes(focusedName)
    ? replacements?.get(focusedName)
    : undefined;
}

// A preload of a blocked route, or a navigation to a blocked route without `redirectTo`.
export function isRejectedNavigation(
  action: NavigationAction,
  routeNames: string[],
  replacements: Replacements
): boolean {
  const blockedNavigation = getBlockedNavigation(action, routeNames, replacements);
  return (
    blockedNavigation !== undefined &&
    (action.type === 'PRELOAD' || !blockedNavigation.replacement?.redirect)
  );
}

// Returns the action to run instead of a navigation to a blocked route, or `null` for a rejected
// navigation. `null` keeps a parent navigator from taking the action and showing the blocked
// route. Other actions are returned unchanged.
export function redirectBlockedNavigation(
  action: NavigationAction,
  routeNames: string[],
  replacements: Replacements
): NavigationAction | null {
  const blockedNavigation = getBlockedNavigation(action, routeNames, replacements);
  if (!blockedNavigation) {
    return action;
  }
  const { replacement } = blockedNavigation;
  if (action.type === 'PRELOAD' || !replacement?.redirect) {
    return null;
  }
  // The same kind of navigation runs on the `redirectTo` route. The nested state and the path of
  // the blocked route do not apply to it. The action names a route, so its payload is an object.
  const {
    state: _blockedState,
    path: _blockedPath,
    ...payload
  } = action.payload as { state?: unknown; path?: unknown };
  return {
    ...action,
    payload: { ...payload, name: replacement.name, params: replacement.params },
  };
}

// The blocked route that a navigation action opens, with the route that takes its place.
function getBlockedNavigation(
  action: NavigationAction,
  routeNames: string[],
  replacements: Replacements
): { replacement: RouteReplacement | undefined } | undefined {
  const name = getNavigationRouteName(action);
  return name !== undefined && !routeNames.includes(name) && replacements?.has(name)
    ? { replacement: replacements.get(name) }
    : undefined;
}

// Actions whose `payload.name` is the route to open. Other actions keep their payload.
const NAVIGATION_ACTION_TYPES = new Set([
  'NAVIGATE',
  'PUSH',
  'REPLACE',
  'JUMP_TO',
  'POP_TO',
  'PRELOAD',
]);

function getNavigationRouteName(action: NavigationAction): string | undefined {
  if (!NAVIGATION_ACTION_TYPES.has(action.type)) {
    return undefined;
  }
  const payload = action.payload;
  return typeof payload === 'object' &&
    payload !== null &&
    'name' in payload &&
    typeof payload.name === 'string'
    ? payload.name
    : undefined;
}

// A route that render adds, such as a fallback route, gets the same nested state that the stored
// state gets when the reducer completes it. Without it, a nested navigator has no state to mount.
export function seedNewRouteStates<State extends NavigationState>(
  state: State,
  committedState: State,
  routeNode: RouteNode | null
): State {
  if (state === committedState || !routeNode) {
    return state;
  }
  const committedKeys = new Set(committedState.routes.map((route) => route.key));
  let seeded = false;
  const routes = state.routes.map((route) => {
    if (committedKeys.has(route.key) || 'state' in route) {
      return route;
    }
    const childNode = findRouteNodeByName(routeNode, route.name);
    if (!childNode?.children.length) {
      return route;
    }
    seeded = true;
    return {
      ...route,
      state: createSeededNavigationState(undefined, childNode, getChainFromRouteKey(route.key)),
    };
  });
  return seeded ? { ...state, routes } : state;
}
