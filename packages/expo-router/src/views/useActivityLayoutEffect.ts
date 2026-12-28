import { useInsertionEffect, useRef } from 'react';

import { useSafeLayoutEffect } from './useSafeLayoutEffect';

/**
 * A layout effect that also runs while an `Activity` hides the route. Memoize `effect`, which runs
 * again when its identity changes.
 */
export function useActivityLayoutEffect(effect: () => void | (() => void)) {
  const isShown = useRef(false);

  // React runs insertion effects, and no layout effects, in a route that an `Activity` hides.
  useInsertionEffect(() => {
    let isCurrent = true;
    let cleanup: void | (() => void);
    // React rejects state updates scheduled inside an insertion effect, so `effect` runs after it.
    queueMicrotask(() => {
      if (isCurrent && !isShown.current) {
        cleanup = effect();
      }
    });
    return () => {
      isCurrent = false;
      if (cleanup && !isShown.current) {
        queueMicrotask(cleanup);
      }
    };
  }, [effect]);

  useSafeLayoutEffect(() => {
    isShown.current = true;
    const cleanup = effect();
    return () => {
      isShown.current = false;
      cleanup?.();
    };
  }, [effect]);
}
