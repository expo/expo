'use client';
import * as React from 'react';

import type { ListenerMap } from './NavigationBuilderContext';

/**
 * Hook which lets child navigators add action listeners.
 */
export function useChildListeners() {
  const { current: listeners } = React.useRef<{
    [K in keyof ListenerMap]: ListenerMap[K][];
  }>({
    focus: [],
  });
  const { current: registrations } = React.useRef(new Map<ListenerMap['focus'], number>());

  const addListener = React.useCallback(
    <T extends keyof ListenerMap>(type: T, listener: ListenerMap[T]) => {
      const count = registrations.get(listener) ?? 0;
      if (count === 0) {
        listeners[type].push(listener);
      }
      registrations.set(listener, count + 1);

      let removed = false;
      return () => {
        if (removed) {
          return;
        }
        removed = true;
        const remaining = (registrations.get(listener) ?? 1) - 1;
        if (remaining > 0) {
          registrations.set(listener, remaining);
        } else {
          registrations.delete(listener);
          listeners[type].splice(listeners[type].indexOf(listener), 1);
        }
      };
    },
    [listeners, registrations]
  );

  return {
    listeners,
    addListener,
  };
}
