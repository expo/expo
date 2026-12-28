import { isLiquidGlassAvailable } from 'expo-glass-effect';
import * as React from 'react';
import { createStandardNavigator } from 'standard-navigation';

import { useClearGuardedRoutes } from '../../layouts/useClearGuardedRoutes';
import { useDevReloadFormSheetRoutes } from '../../link/devReload';
import {
  INTERNAL_EXPO_ROUTER_GESTURE_ENABLED_OPTION_NAME,
  type InternalNavigationOptions,
} from '../../navigationParams';
import {
  NativeStackView,
  type NativeStackDescriptorMap,
  type NativeStackNavigationEventMap,
  type NativeStackNavigationOptions,
} from '../../react-navigation/native-stack';
import type { NativeStackNavigationConfig } from '../../react-navigation/native-stack/types';
import type { NavigatorContentProps } from '../../standard-navigation';
import { getOverlayRouteKeys } from '../../utils/overlayRouteKeys';
import useLatestCallback from '../../utils/useLatestCallback';
import { OverlayRouteKeysContext } from '../../views/NavigationActivityContext';
import { CompositionContext, mergeOptions, useCompositionRegistry } from './composition-options';
import { DescriptorsContext } from './descriptors-context';
import { usePreviewTransition } from './usePreviewTransition';

const GLASS = isLiquidGlassAvailable();

type NativeStackNavigationOptionsWithInternal = NativeStackNavigationOptions &
  InternalNavigationOptions;

export interface NativeStackNavigatorCreateProps {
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
  /** Registers pop-to-top on parent tab press, or returns undefined without a tab parent. */
  subscribePopToTopOnParentTabPress: () => (() => void) | undefined;
}

export type StandardNativeStackEventMap = {
  [Event in keyof NativeStackNavigationEventMap]: NativeStackNavigationEventMap[Event] & {
    canPreventDefault: false;
  };
};

type ContentArgs = NavigatorContentProps<
  NativeStackNavigationOptions,
  StandardNativeStackEventMap,
  NativeStackNavigationConfig,
  NativeStackNavigatorCreateProps
>;

function NativeStackNavigatorContent({
  state,
  descriptors,
  emitter,
  isPreloaded,
  isRemovalPrevented,
  pop,
  removeRoutes,
  subscribePopToTopOnParentTabPress,
  unstable_nativeProps,
}: ContentArgs) {
  const fullDescriptors = descriptors as unknown as NativeStackDescriptorMap;
  // The createProps factory can return a new pop callback for each state.
  const latestPop = useLatestCallback(pop);

  const {
    computedState,
    emit,
    isPreloaded: isComputedRoutePreloaded,
  } = usePreviewTransition(state, emitter.emit, isPreloaded);

  useClearGuardedRoutes(removeRoutes);
  React.useEffect(() => subscribePopToTopOnParentTabPress(), [subscribePopToTopOnParentTabPress]);

  // Map internal gesture option to React Navigation's gestureEnabled option
  // This allows Expo Router to override gesture behavior without affecting user settings
  const finalDescriptors = React.useMemo(() => {
    let needsNewMap = false;
    const result: NativeStackDescriptorMap = {};
    for (const key of Object.keys(fullDescriptors)) {
      const descriptor = fullDescriptors[key]!;
      const options = descriptor.options as NativeStackNavigationOptionsWithInternal;
      const internalGestureEnabled = options?.[INTERNAL_EXPO_ROUTER_GESTURE_ENABLED_OPTION_NAME];
      const needsGestureFix = internalGestureEnabled !== undefined;
      const needsGlassFix = GLASS && options?.presentation === 'formSheet';

      if (needsGestureFix || needsGlassFix) {
        needsNewMap = true;
        const newOptions = { ...options };
        if (needsGestureFix) {
          newOptions.gestureEnabled = internalGestureEnabled;
        }
        if (needsGlassFix) {
          newOptions.headerTransparent ??= true;
          newOptions.contentStyle ??= { backgroundColor: 'transparent' };
          newOptions.headerShadowVisible ??= false;
          newOptions.headerLargeTitleShadowVisible ??= false;
        }
        result[key] = { ...descriptor, options: newOptions };
      } else {
        result[key] = descriptor;
      }
    }
    return needsNewMap ? result : fullDescriptors;
  }, [fullDescriptors]);
  const { registry, contextValue } = useCompositionRegistry(computedState.routes);

  const mergedDescriptors = React.useMemo(
    () => mergeOptions(finalDescriptors, registry, computedState),
    [finalDescriptors, computedState, registry]
  );
  useDevReloadFormSheetRoutes(computedState.routes, mergedDescriptors);

  // Native can push a preloaded screen on its own (link preview commit), so it must not animate.
  // The screen gets its animation back when JS pushes it, which also keeps the pop animated.
  const stackDescriptors = React.useMemo(() => {
    const preloadedKeys = computedState.routes
      .map((route) => route.key)
      .filter(isComputedRoutePreloaded);
    if (preloadedKeys.length === 0) {
      return mergedDescriptors;
    }
    const result = { ...mergedDescriptors };
    for (const key of preloadedKeys) {
      const descriptor = result[key];
      if (descriptor) {
        result[key] = { ...descriptor, options: { ...descriptor.options, animation: 'none' } };
      }
    }
    return result;
  }, [mergedDescriptors, computedState, isComputedRoutePreloaded]);

  const overlayRouteKeys = React.useMemo(
    () => getOverlayRouteKeys(computedState, mergedDescriptors),
    [computedState, mergedDescriptors]
  );

  return (
    <DescriptorsContext value={fullDescriptors}>
      <CompositionContext value={contextValue}>
        <OverlayRouteKeysContext value={overlayRouteKeys}>
          <NativeStackView
            state={computedState}
            descriptors={stackDescriptors}
            emit={emit}
            isPreloaded={isComputedRoutePreloaded}
            isRemovalPrevented={isRemovalPrevented}
            pop={latestPop}
            unstable_nativeProps={unstable_nativeProps}
          />
        </OverlayRouteKeysContext>
      </CompositionContext>
    </DescriptorsContext>
  );
}

export const createStandardNativeStackNavigator = createStandardNavigator<
  NativeStackNavigationOptions,
  StandardNativeStackEventMap,
  NativeStackNavigatorCreateProps
>(NativeStackNavigatorContent);
