'use client';
import { use, useCallback, useEffect } from 'react';

import { NavigationContext } from './NavigationContext';

export const focusEffectCleanupRegistration = Symbol('focusEffectCleanupRegistration');

export type FocusEffectCleanupRegistration = {
  target: string;
  addCleanup: (target: string, cleanup: () => void) => () => void;
};

type CleanupOwner = object & {
  [focusEffectCleanupRegistration]?: FocusEffectCleanupRegistration;
};

export function addFocusEffectCleanup(navigation: CleanupOwner, cleanup: () => void) {
  const registration = navigation[focusEffectCleanupRegistration];
  return registration?.addCleanup(registration.target, cleanup);
}

export function useFocusedRouteCleanup(
  focusedRouteKey: string | undefined,
  runFocusEffectCleanups: (target: string) => void
) {
  const parentNavigation: CleanupOwner | undefined = use(NavigationContext);
  const { target, addCleanup } = parentNavigation?.[focusEffectCleanupRegistration] ?? {};

  const cleanup = useCallback(() => {
    if (focusedRouteKey !== undefined) {
      runFocusEffectCleanups(focusedRouteKey);
    }
  }, [focusedRouteKey, runFocusEffectCleanups]);

  // Suspense can preserve the old passive effects. Clean them up before passive setup.
  useEffect(() => cleanup, [cleanup]);

  // Keep the child subscribed when preload promotion replaces the parent navigation object.
  useEffect(() => {
    if (target !== undefined) {
      return addCleanup?.(target, cleanup);
    }
    return undefined;
  }, [target, addCleanup, cleanup]);
}
