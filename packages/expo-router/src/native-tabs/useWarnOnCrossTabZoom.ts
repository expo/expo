import { use, useInsertionEffect, useRef } from 'react';

import { internalNavigationEvents } from '../global-state/internalNavigationEvents';
import { getZoomTransitionSourceId } from '../navigationParams';
import { RootNavigationStateContext } from '../react-navigation/core/RootNavigationStateContext';
import { NavigatorStateContext } from '../react-navigation/core/useNavigationState';
import type { NavigationState } from '../react-navigation/routers';

function getFocusedTab(root: NavigationState, navigatorKey: string): string | undefined {
  let state: NavigationState | undefined = root;
  while (state) {
    const route: NavigationState['routes'][number] | undefined = state.routes[state.index];
    if (state.key === navigatorKey) {
      return route?.name;
    }
    state = route?.state?.stale === false ? route.state : undefined;
  }
  return undefined;
}

export function useWarnOnCrossTabZoom() {
  const rootState = use(RootNavigationStateContext);
  const navigatorKey = use(NavigatorStateContext)?.key;
  const reportedOperations = useRef(new WeakSet<object>());

  // Keep the subscription when Suspense hides the navigator and pauses its layout effects.
  useInsertionEffect(() => {
    if (process.env.NODE_ENV === 'production' || navigatorKey === undefined) {
      return;
    }
    return internalNavigationEvents.addListener('actionDispatched', (event) => {
      if (
        process.env.NODE_ENV === 'production' ||
        (event.previousCommittedState !== rootState && event.committedState !== rootState) ||
        !getZoomTransitionSourceId(event) ||
        reportedOperations.current.has(event.identity)
      ) {
        return;
      }

      // A replay can change the outcome of an operation that already committed.
      reportedOperations.current.add(event.identity);
      const previousTab = getFocusedTab(event.previousCommittedState, navigatorKey);
      const committedTab = getFocusedTab(event.committedState, navigatorKey);
      if (
        previousTab !== undefined &&
        committedTab !== undefined &&
        previousTab !== committedTab &&
        getFocusedTab(event.state, navigatorKey) === committedTab
      ) {
        console.warn(
          'Apple Zoom requires the source and destination to be in the same native tab. Use a standard Link to switch tabs.'
        );
      }
    });
  }, [navigatorKey, rootState]);
}
