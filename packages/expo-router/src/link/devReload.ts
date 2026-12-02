import { use, useEffect } from 'react';

import { NavigationStateContext } from '../react-navigation/core/NavigationStateContext';
import type { NavigationState } from '../react-navigation/native';

const DEV_RELOAD_STATE_KEY = 'expo-router.state';

const formSheetRouteKeys = new Set<string>();

/**
 * Returns the navigation state recorded before the last reload of the app in development.
 */
export function getDevReloadNavigationState(): NavigationState | null {
  if (process.env.NODE_ENV !== 'development') {
    return null;
  }
  const state = globalThis.expo?.getDevReloadState?.(DEV_RELOAD_STATE_KEY);
  return state ? JSON.parse(state) : null;
}

/**
 * Marks a stack's form sheet routes, which a reload leaves out: a form sheet in the initial state
 * is not always presented.
 */
export function useDevReloadFormSheetRoutes(
  routes: { key: string }[],
  descriptors: Record<string, { options: { presentation?: string } } | undefined>
) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') {
      return;
    }
    const routeKeys = routes
      .map((route) => route.key)
      .filter((key) => descriptors[key]?.options.presentation === 'formSheet');
    routeKeys.forEach((key) => formSheetRouteKeys.add(key));
    return () => routeKeys.forEach((key) => formSheetRouteKeys.delete(key));
  }, [routes, descriptors]);
}

export function DevReloadStateRecorder() {
  const { state } = use(NavigationStateContext);

  useEffect(() => {
    if (state) {
      globalThis.expo?.setDevReloadState?.(
        DEV_RELOAD_STATE_KEY,
        JSON.stringify(withoutFormSheetRoutes(state as NavigationState))
      );
    }
  }, [state]);

  return null;
}

function withoutFormSheetRoutes(state: NavigationState): NavigationState {
  const sheetIndex = state.routes.findIndex(
    (route, index) => index > 0 && formSheetRouteKeys.has(route.key)
  );
  const routes = (sheetIndex === -1 ? state.routes : state.routes.slice(0, sheetIndex)).map(
    (route) =>
      route.state
        ? { ...route, state: withoutFormSheetRoutes(route.state as NavigationState) }
        : route
  );
  return { ...state, routes, index: Math.min(state.index, routes.length - 1) };
}
