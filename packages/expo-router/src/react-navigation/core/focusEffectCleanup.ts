'use client';
import { use, useEffect } from 'react';

import { NavigationContext } from './NavigationContext';

const cleanups = new WeakMap<object, Set<() => void>>();

export function addFocusEffectCleanup(navigation: object, cleanup: () => void) {
  let callbacks = cleanups.get(navigation);
  if (!callbacks) {
    callbacks = new Set();
    cleanups.set(navigation, callbacks);
  }
  callbacks.add(cleanup);
  return () => {
    callbacks.delete(cleanup);
  };
}

export function useFocusedRouteCleanup(focusedNavigation: object | undefined) {
  const parentNavigation = use(NavigationContext);

  useEffect(() => {
    if (!focusedNavigation) {
      return;
    }

    const cleanup = () => {
      const callbacks = cleanups.get(focusedNavigation);
      if (callbacks) {
        for (const callback of [...callbacks]) {
          callback();
        }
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
