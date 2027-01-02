'use client';

import { createContext, use } from 'react';

import type { RouteNode } from '../Route';
import type { NavigationRejection } from '../layouts/BlockedRoutesContext';
import { useClientLayoutEffect } from '../react-navigation/core/useClientLayoutEffect';
import type {
  NavigationAction,
  NavigationState,
  RouterActionHandling,
  RouterActionResult,
  RouterBrowserHistoryAction,
} from '../react-navigation/routers';

export type RouterRegistryEntry = {
  type?: NavigationState['type'];
  getRouteId?: (name: string, params: object | undefined) => string | undefined;
  reduce: (
    state: NavigationState,
    action: NavigationAction
  ) => RouterActionResult<NavigationState> | RouterActionHandling.Unhandled | null;
  shouldActionChangeFocus?: (action: NavigationAction) => boolean;
  // Set when the action preloads a blocked route, or opens a blocked route with no `redirectTo` route
  // that is not blocked.
  getRejection?: (action: NavigationAction) => NavigationRejection | undefined;
  getStateForRouteFocus?: (state: NavigationState, routeKey: string) => NavigationState;
  getBrowserHistoryForRouteFocus?: (
    previous: NavigationState,
    next: NavigationState,
    childAction?: RouterBrowserHistoryAction
  ) => RouterBrowserHistoryAction | undefined;
  routeNode?: RouteNode;
};

// Entries appear after the first commit and state keys can change when navigation state is reset.
export type RouterRegistry = ReadonlyMap<string, RouterRegistryEntry>;

export type RouterRegistrySetters = {
  register: (stateKey: string, entry: RouterRegistryEntry) => void;
  unregister: (stateKey: string, entry: RouterRegistryEntry) => void;
};

export const RouterRegistrySettersContext = createContext<RouterRegistrySetters | undefined>(
  undefined
);

export function useRegisterRouter(stateKey: string, entry: RouterRegistryEntry): void {
  const setters = use(RouterRegistrySettersContext);

  useClientLayoutEffect(() => {
    if (setters === undefined) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(
          'Router registry is unavailable. This is most likely a bug in expo-router. Please report it at https://github.com/expo/expo/issues.'
        );
      }
      return;
    }

    setters.register(stateKey, entry);
    return () => setters.unregister(stateKey, entry);
  }, [entry, setters, stateKey]);
}
