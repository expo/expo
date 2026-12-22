'use client';
import * as React from 'react';
import { use } from 'react';

import type { ParamListBase } from '../routers';
import {
  type FocusedNavigationCallback,
  type FocusedNavigationListener,
  NavigationBuilderContext,
} from './NavigationBuilderContext';
import type { NavigationHelpers } from './types';
import { useClientLayoutEffect } from './useClientLayoutEffect';

type Options = {
  navigation: NavigationHelpers<ParamListBase>;
  focusedListeners: FocusedNavigationListener[];
};

/**
 * Hook for passing focus callback to children
 */
export function useFocusedListenersChildrenAdapter({ navigation, focusedListeners }: Options) {
  const { addListener } = use(NavigationBuilderContext);

  const listener = React.useCallback(
    (callback: FocusedNavigationCallback<any>) => {
      if (navigation.isFocused()) {
        for (const listener of focusedListeners) {
          const { handled, result } = listener(callback);

          if (handled) {
            return { handled, result };
          }
        }

        return { handled: true, result: callback(navigation) };
      } else {
        return { handled: false, result: null };
      }
    },
    [focusedListeners, navigation]
  );

  // Register before screen effects and stay registered through layout cleanup.
  useClientLayoutEffect(() => addListener?.('focus', listener), [addListener, listener]);
  React.useEffect(() => addListener?.('focus', listener), [addListener, listener]);
}
