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
import {
  BlockedRoutesContext,
  type BlockedRoutes,
  type NavigationRejection,
} from './BlockedRoutesContext';

type Replacements = BlockedRoutes['replacements'] | undefined;

// The blocked routes of this layout's navigator. A nested navigator ignores the value of its parent.
export function useBlockedRoutes(contextKey: string | undefined): BlockedRoutes | undefined {
  const blockedRoutes = use(BlockedRoutesContext);
  return blockedRoutes?.contextKey === contextKey ? blockedRoutes : undefined;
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

function warnRejectedNavigation(href: string) {
  if (process.env.NODE_ENV !== 'production') {
    console.warn(
      `Expo Router did not navigate to "${href}" because a \`Protected\` guard blocks the route and no \`redirectTo\` leads to a route that is not protected. ` +
        'Set `redirectTo` on the guard to a route that is not protected, or do not navigate to the route while the guard fails.'
    );
  }
}

// Returns the action to run instead of a navigation to a blocked route, or `null` when the action
// must do nothing. `null` keeps a parent navigator from taking the action and showing the blocked
// route. Other actions are returned unchanged.
export function redirectBlockedNavigation(
  action: NavigationAction,
  routeNames: string[],
  replacements: Replacements
): NavigationAction | null {
  const blockedRouteName = getNavigationRouteName(action);
  if (
    blockedRouteName === undefined ||
    routeNames.includes(blockedRouteName) ||
    !replacements?.has(blockedRouteName)
  ) {
    return action;
  }
  const replacement = replacements.get(blockedRouteName);
  if (action.type === 'PRELOAD' || !replacement?.redirect) {
    return null;
  }
  // The same kind of navigation runs on the replacement. The nested state and the path of the
  // blocked route do not apply to it. The action names a route, so its payload is an object.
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

// The rejection of an action for which `redirectBlockedNavigation` returns `null`.
export function getNavigationRejection(
  action: NavigationAction,
  routeNames: string[],
  blockedRoutes: BlockedRoutes | undefined
): NavigationRejection | undefined {
  const routeName = getNavigationRouteName(action);
  if (
    !blockedRoutes ||
    routeName === undefined ||
    redirectBlockedNavigation(action, routeNames, blockedRoutes.replacements) !== null
  ) {
    return undefined;
  }
  const { getRejectHandlers } = blockedRoutes;
  return {
    rejectedRouteName: routeName.replace(/\/index$/, ''),
    rejectHandlers: getRejectHandlers(),
    getRejectHandlers,
  };
}

// Calls the `onReject` of the guard that blocked the route, or warns when it has none. Call it only
// after a commit, because reducers can run more than once.
export function deliverNavigationRejection(
  { rejectedRouteName, rejectHandlers, getRejectHandlers }: NavigationRejection,
  href: string
) {
  const latestHandlers = getRejectHandlers();
  // The guard can pass in the same commit that rejects the navigation. Its handlers are then gone.
  const onReject = (latestHandlers.has(rejectedRouteName) ? latestHandlers : rejectHandlers).get(
    rejectedRouteName
  );
  if (onReject) {
    onReject({ href });
  } else {
    warnRejectedNavigation(href);
  }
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
