'use client';
import * as React from 'react';
import { createStandardNavigator } from 'standard-navigation';

import { useClearGuardedRoutes } from '../../../layouts/useClearGuardedRoutes';
import type { NavigatorContentProps } from '../../../standard-navigation';
import { getOverlayRouteKeys } from '../../../utils/overlayRouteKeys';
import { OverlayRouteKeysContext } from '../../../views/NavigationActivityContext';
import { type Route, useLocale } from '../../native';
import type {
  StackNavigationEventMap,
  StackNavigationConfig,
  StackNavigationOptions,
} from '../types';
import { StackView } from '../views/Stack/StackView';

export interface StackNavigatorCreateProps {
  isPreloaded: (key: string) => boolean;
  isRemovalPrevented: (key: string) => boolean;
  pop: (count: number, sourceRouteKey: string) => void;
  /**
   * Removes the routes with these names from the stack, except the focused route.
   *
   * @deprecated A failing `Protected` guard without `redirectTo`, or with a route name
   * `redirectTo`, removes its routes in the same render. This prop will be removed in the future.
   */
  removeRoutes: (routeNames: string[]) => void;
  restoreRoute: (route: Route<string>) => boolean;
  subscribePopToTopOnParentTabPress: () => (() => void) | undefined;
}

export type StandardStackNavigationEventMap = {
  [Event in keyof StackNavigationEventMap]: StackNavigationEventMap[Event] & {
    canPreventDefault: false;
  };
};

type StackNavigatorContentProps = NavigatorContentProps<
  StackNavigationOptions,
  StandardStackNavigationEventMap,
  StackNavigationConfig,
  StackNavigatorCreateProps
>;

function StackNavigatorContent({
  state,
  descriptors,
  emitter,
  isPreloaded,
  isRemovalPrevented: _isRemovalPrevented,
  pop,
  removeRoutes,
  restoreRoute,
  subscribePopToTopOnParentTabPress,
  ...rest
}: StackNavigatorContentProps) {
  const { direction } = useLocale();

  useClearGuardedRoutes(removeRoutes);
  React.useEffect(() => subscribePopToTopOnParentTabPress(), [subscribePopToTopOnParentTabPress]);

  const overlayRouteKeys = React.useMemo(
    () => getOverlayRouteKeys(state, descriptors),
    [state, descriptors]
  );

  if (state.routes.length === 0) {
    return null;
  }

  return (
    <OverlayRouteKeysContext value={overlayRouteKeys}>
      <StackView
        {...rest}
        direction={direction}
        state={state}
        descriptors={descriptors}
        emit={emitter.emit}
        isPreloaded={isPreloaded}
        pop={pop}
        restoreRoute={restoreRoute}
      />
    </OverlayRouteKeysContext>
  );
}

/**
 * Creates a JavaScript stack navigator compatible with `standard-navigation`.
 */
export const unstable_createStandardStackNavigator = createStandardNavigator<
  StackNavigationOptions,
  StandardStackNavigationEventMap,
  StackNavigatorCreateProps
>(StackNavigatorContent);
