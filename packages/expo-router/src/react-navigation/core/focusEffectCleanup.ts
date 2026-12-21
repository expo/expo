'use client';
import { use, useCallback, useEffect } from 'react';

import { NavigationContext } from './NavigationContext';

export const registerFocusEffectCleanup = Symbol('registerFocusEffectCleanup');

type CleanupOwner = object & {
  [registerFocusEffectCleanup]?: (cleanup: () => void) => () => void;
};

export function addFocusEffectCleanup(navigation: CleanupOwner, cleanup: () => void) {
  return navigation[registerFocusEffectCleanup]?.(cleanup);
}

export function useFocusedRouteCleanup(
  focusedRouteKey: string | undefined,
  runFocusEffectCleanups: (target: string) => void
) {
  const parentNavigation = use(NavigationContext);

  const cleanup = useCallback(() => {
    if (focusedRouteKey !== undefined) {
      runFocusEffectCleanups(focusedRouteKey);
    }
  }, [focusedRouteKey, runFocusEffectCleanups]);

  // Suspense can preserve the old passive effects. Clean them up before passive setup.
  useEffect(() => cleanup, [cleanup]);

  useEffect(() => {
    // A suspended child navigator can still have active effects when its parent loses focus.
    return parentNavigation && addFocusEffectCleanup(parentNavigation, cleanup);
  }, [parentNavigation, cleanup]);
}
