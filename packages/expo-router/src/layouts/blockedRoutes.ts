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
  return getRedirect(action, routeNames, replacements) === null;
}

export function warnRejectedNavigation(href: string) {
  if (process.env.NODE_ENV !== 'production') {
    console.warn(
      `Expo Router did not navigate to "${href}" because a \`Protected\` guard blocks the route and no \`redirectTo\` leads to a route that is not protected. ` +
        'Set `redirectTo` on the guard to a route that is not protected, or do not navigate to the route while the guard fails.'
    );
  }
}

// Returns the action to run instead of a navigation to a blocked route, or `null` for a rejected
// navigation. `null` keeps a parent navigator from taking the action and showing the blocked
// route. Other actions are returned unchanged.
export function redirectBlockedNavigation(
  action: NavigationAction,
  routeNames: string[],
  replacements: Replacements
): NavigationAction | null {
  const redirect = getRedirect(action, routeNames, replacements);
  if (!redirect) {
    return redirect === null ? null : action;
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
    payload: { ...payload, name: redirect.name, params: redirect.params },
  };
}

// The `redirectTo` route of a navigation to a blocked route, `null` for a rejected navigation, or
// `undefined` when the action does not open a blocked route.
function getRedirect(
  action: NavigationAction,
  routeNames: string[],
  replacements: Replacements
): RouteReplacement | null | undefined {
  const name = getNavigationRouteName(action);
  if (name === undefined || routeNames.includes(name) || !replacements?.has(name)) {
    return undefined;
  }
  const replacement = replacements.get(name);
  return action.type !== 'PRELOAD' && replacement?.redirect ? replacement : null;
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
