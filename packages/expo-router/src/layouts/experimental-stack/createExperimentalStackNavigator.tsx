'use client';
import * as React from 'react';
import { useMemo } from 'react';
import { createStandardNavigator } from 'standard-navigation';

import {
  CompositionContext,
  mergeOptions,
  useCompositionRegistry,
} from '../../fork/native-stack/composition-options';
import type { NavigatorContentProps } from '../../standard-navigation';
import { useClearGuardedRoutes } from '../useClearGuardedRoutes';
import { ExperimentalStackView } from './ExperimentalStackView';
import type {
  ExperimentalStackNavigationEventMap,
  ExperimentalStackNavigationOptions,
} from './types';

export interface ExperimentalStackNavigatorCreateProps {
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
  subscribePopToTopOnParentTabPress: () => (() => void) | undefined;
}

export type StandardExperimentalStackNavigationEventMap = {
  [Event in keyof ExperimentalStackNavigationEventMap]: ExperimentalStackNavigationEventMap[Event] & {
    canPreventDefault: false;
  };
};

type ExperimentalStackNavigatorContentProps = NavigatorContentProps<
  ExperimentalStackNavigationOptions,
  StandardExperimentalStackNavigationEventMap,
  object,
  ExperimentalStackNavigatorCreateProps
>;

function ExperimentalStackNavigatorContent({
  state,
  descriptors,
  emitter,
  isPreloaded,
  isRemovalPrevented,
  pop,
  removeRoutes,
  subscribePopToTopOnParentTabPress,
}: ExperimentalStackNavigatorContentProps) {
  const { registry, contextValue } = useCompositionRegistry(state.routes);

  const mergedDescriptors = useMemo(
    () => mergeOptions(descriptors, registry, state),
    [descriptors, registry, state]
  );

  useClearGuardedRoutes(removeRoutes);
  React.useEffect(() => subscribePopToTopOnParentTabPress(), [subscribePopToTopOnParentTabPress]);

  return (
    <CompositionContext value={contextValue}>
      <ExperimentalStackView
        state={state}
        emit={emitter.emit}
        isPreloaded={isPreloaded}
        isRemovalPrevented={isRemovalPrevented}
        pop={pop}
        descriptors={mergedDescriptors}
      />
    </CompositionContext>
  );
}

export const createStandardExperimentalStackNavigator = createStandardNavigator<
  ExperimentalStackNavigationOptions,
  StandardExperimentalStackNavigationEventMap,
  ExperimentalStackNavigatorCreateProps
>(ExperimentalStackNavigatorContent);
