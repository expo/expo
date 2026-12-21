'use client';
import { use, useEffect } from 'react';

import { NavigationContext } from './NavigationContext';

export const focusEffectCleanups = Symbol('focusEffectCleanups');

type CleanupOwner = object & { [focusEffectCleanups]?: Set<() => void> };

export function addFocusEffectCleanup(navigation: CleanupOwner, cleanup: () => void) {
  const callbacks = navigation[focusEffectCleanups];
  if (!callbacks) {
    return;
  }

  callbacks.add(cleanup);
  return () => {
    callbacks.delete(cleanup);
  };
}

export function useFocusedRouteCleanup(focusedNavigation: CleanupOwner | undefined) {
  const parentNavigation = use(NavigationContext);

  useEffect(() => {
    const callbacks = focusedNavigation?.[focusEffectCleanups];
    if (!callbacks) {
      return;
    }

    const cleanup = () => {
      for (const callback of [...callbacks]) {
        callback();
      }
    };

    // A suspended child navigator can still have active effects when its parent loses focus.
    const unregister = parentNavigation && addFocusEffectCleanup(parentNavigation, cleanup);

    return () => {
      unregister?.();
      // Suspense can preserve the old passive effects. Clean them up before passive setup.
      cleanup();
    };
  }, [focusedNavigation, parentNavigation]);
}
