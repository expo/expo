'use client';
import type { ComponentProps } from 'react';
import { Children, useMemo } from 'react';

import { isScreens5 } from '../../optional-libraries/react-native-screens';
import type { ParamListBase, StackNavigationState } from '../../react-navigation/native';
import { StackRouter } from '../../react-navigation/native';
import { IsWithinNativeNavigator, integrateWithRouter } from '../../standard-navigation';
import { isChildOfType } from '../../utils/children';
import { Protected } from '../../views/Protected';
import { stackRouterOverride } from '../stack-router';
import { mapProtectedScreen, StackHeader, StackScreen } from '../stack-utils';
import { createBaseStackProps } from '../stack-utils/createBaseStackProps';
import {
  createStandardExperimentalStackNavigator,
  type ExperimentalStackNavigatorCreateProps,
  type StandardExperimentalStackNavigationEventMap,
} from './createExperimentalStackNavigator';
import type { ExperimentalStackNavigationOptions } from './types';

const RNExperimentalStack = integrateWithRouter<
  ExperimentalStackNavigationOptions,
  StackNavigationState<ParamListBase>,
  StandardExperimentalStackNavigationEventMap,
  object,
  object,
  ExperimentalStackNavigatorCreateProps
>(createStandardExperimentalStackNavigator, StackRouter, {
  activityDefaultThreshold: 2,
  createProps: (args) => ({
    ...createBaseStackProps(args),
    removeRoutes: (routeNames) =>
      args.dispatchSync({ type: 'REMOVE_ROUTES', payload: { routeNames } }),
  }),
});

/**
 * Renders the `Stack` from `react-native-screens` 5.
 *
 * Sibling to `Stack`. Native-only — on web it falls back to the standard `Stack`.
 * On Android and iOS, it requires `react-native-screens` 5.0.0-beta.2 or later and throws
 * an error when it renders with an older version.
 * Opt-in per navigator: replace `<Stack />` with `<ExperimentalStack />` in the
 * specific layout you want to migrate.
 *
 * @experimental
 */
const ExperimentalStack = Object.assign(
  (props: ComponentProps<typeof RNExperimentalStack>) => {
    // Throw while rendering, not on import, so a route error boundary can catch it.
    if (!isScreens5) {
      throw new Error(
        'ExperimentalStack requires react-native-screens 5. The installed version is older and does not have the native stack that ExperimentalStack uses. Install react-native-screens 5.0.0-beta.2 or newer and rebuild the native app, or use Stack.'
      );
    }

    const rnChildren = useMemo(() => {
      const filtered = Children.toArray(props.children).filter(
        (child) => !isChildOfType(child, StackHeader)
      );
      return mapProtectedScreen({ guard: true, children: filtered }).children;
    }, [props.children]);

    return (
      <IsWithinNativeNavigator value>
        <RNExperimentalStack
          {...props}
          children={rnChildren}
          UNSTABLE_router={stackRouterOverride}
        />
      </IsWithinNativeNavigator>
    );
  },
  {
    Screen: StackScreen,
    Protected,
  }
);

export { ExperimentalStack };

export default ExperimentalStack;

export type {
  ExperimentalStackNavigationOptions,
  ExperimentalStackNavigationEventMap,
  ExperimentalStackNavigationProp,
  ExperimentalStackScreenProps,
  ExperimentalStackNavigationHelpers,
} from './types';
