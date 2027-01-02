'use client';

import { createContext, use, type ReactNode } from 'react';

import { NavigatorStateContext } from '../react-navigation/core/useNavigationState';
import type { NavigationState } from '../react-navigation/routers';

const ActivityThresholdContext = createContext<number | undefined>(undefined);
// `undefined` when no ancestor navigator can hide the route.
export const AncestorHiddenContext = createContext<boolean | undefined>(undefined);

export const OverlayRouteKeysContext = createContext<readonly string[]>([]);
export const IsUncoveredContext = createContext(true);

export function countScreensAbove(
  state: NavigationState,
  routeKey: string,
  overlayRouteKeys: readonly string[]
) {
  const ownIndex = state.routes.findIndex(({ key }) => key === routeKey);

  if (state.type !== 'stack' || ownIndex < 0) {
    return 0;
  }

  return state.routes
    .slice(ownIndex + 1, state.index + 1)
    .filter(({ key }) => !overlayRouteKeys.includes(key)).length;
}

function useIsRouteUncovered(routeKey: string) {
  const isParentUncovered = use(IsUncoveredContext);
  const overlayRouteKeys = use(OverlayRouteKeysContext);
  const state = use(NavigatorStateContext);

  if (!isParentUncovered || !state) {
    return false;
  }

  const isFocused = state.routes[state.index]?.key === routeKey;
  const isBelowFocusedRoute =
    state.type === 'stack' &&
    state.routes.slice(0, state.index).some(({ key }) => key === routeKey);

  return (
    isFocused || (isBelowFocusedRoute && countScreensAbove(state, routeKey, overlayRouteKeys) === 0)
  );
}

export function NavigationActivityProvider({
  routeKey,
  activityThreshold,
  activityDisabled,
  children,
}: {
  routeKey: string;
  activityThreshold: number | undefined;
  activityDisabled: boolean;
  children: ReactNode;
}) {
  const ancestorHidden = use(AncestorHiddenContext);
  const isUncovered = useIsRouteUncovered(routeKey);

  return (
    <AncestorHiddenContext value={activityDisabled ? undefined : ancestorHidden}>
      <IsUncoveredContext value={isUncovered}>
        <ActivityThresholdContext value={activityThreshold}>{children}</ActivityThresholdContext>
      </IsUncoveredContext>
    </AncestorHiddenContext>
  );
}

export function useActivityThreshold() {
  return use(ActivityThresholdContext);
}
