import { useMemo } from 'react';

import { useRouteNode } from '../Route';
import {
  INTERNAL_EXPO_ROUTER_REQUIRED_SCREENS_BELOW_OPTION_NAME,
  type InternalNavigationOptions,
} from '../navigationParams';
import { getValidInitialRouteName } from '../routeNode';
import { getPrimaryRouteName } from './router';
import type { PaneLayoutScreenOptions } from './types';

/**
 * Finds the primary route and returns screen options that add it below every other route, for
 * example below a deep-linked route. Throws `missingPrimaryRouteError` when the layout has no
 * anchor and no `index` route.
 */
export function usePaneLayoutScreenOptions(
  screenOptions: PaneLayoutScreenOptions,
  missingPrimaryRouteError: string
): PaneLayoutScreenOptions {
  const routeNode = useRouteNode();
  const anchor = getValidInitialRouteName(routeNode);
  const primaryRouteName = getPrimaryRouteName(anchor);
  if (!anchor && !routeNode?.children.some((child) => child.route === primaryRouteName)) {
    throw new Error(missingPrimaryRouteError);
  }

  return useMemo(
    () => (args) => {
      const options = typeof screenOptions === 'function' ? screenOptions(args) : screenOptions;
      if (args.route.name === primaryRouteName) {
        return options;
      }
      const required: InternalNavigationOptions = {
        [INTERNAL_EXPO_ROUTER_REQUIRED_SCREENS_BELOW_OPTION_NAME]: [primaryRouteName],
      };
      return { ...options, ...required };
    },
    [screenOptions, primaryRouteName]
  );
}
