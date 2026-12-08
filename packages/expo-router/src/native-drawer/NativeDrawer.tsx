'use client';

import { type ComponentProps } from 'react';
import { createStandardNavigator } from 'standard-navigation';

import { createDrawerProps } from '../layouts/createDrawerProps';
import type { DrawerNavigatorCreateProps } from '../react-navigation/drawer/navigators/createDrawerNavigator';
import {
  DrawerRouter,
  type DrawerNavigationState,
  type DrawerRouterOptions,
  type ParamListBase,
} from '../react-navigation/native';
import { integrateWithRouter } from '../standard-navigation';
import {
  appendMissingPlaceholderTabDescriptors,
  appendMissingPlaceholderTabRoutes,
} from '../standard-navigation/appendMissingPlaceholderTabRoutes';
import { NativeDrawerContent } from './NativeDrawerContent';
import type { NativeDrawerConfig, NativeDrawerOptions } from './types';

const NativeDrawerNavigator = integrateWithRouter<
  NativeDrawerOptions,
  DrawerNavigationState<ParamListBase>,
  Record<string, never>,
  NativeDrawerConfig,
  DrawerRouterOptions,
  DrawerNavigatorCreateProps
>(
  createStandardNavigator<
    NativeDrawerOptions,
    Record<string, never>,
    NativeDrawerConfig & DrawerNavigatorCreateProps
  >(NativeDrawerContent),
  DrawerRouter,
  {
    activityDefaultThreshold: 1,
    processDescriptors: appendMissingPlaceholderTabDescriptors,
    processState: appendMissingPlaceholderTabRoutes,
    createProps: createDrawerProps,
  }
);

export type NativeDrawerProps = Omit<
  ComponentProps<typeof NativeDrawerNavigator>,
  'backBehavior' | 'defaultStatus'
>;

/**
 * A layout with a navigation drawer. Each route that the layout declares with
 * `NativeDrawer.Screen` is a drawer item. Selecting an item navigates to its route and closes the
 * drawer. Open and close the drawer with `navigation.openDrawer()`, `navigation.closeDrawer()`, and
 * `navigation.toggleDrawer()`, or with a swipe from the start edge.
 *
 * System Back closes an open drawer. With the drawer closed, Back goes to the anchor route, or to
 * the first route when the layout has no anchor. On that route, Back leaves the layout.
 *
 * On Android, it uses the Material 3 navigation drawer from `@expo/ui`. On iOS and web, it renders
 * the JavaScript drawer from `expo-router/drawer`, which needs `react-native-gesture-handler` and
 * `react-native-reanimated`.
 *
 * @platform android
 */
export const NativeDrawer = Object.assign(
  function NativeDrawer(props: NativeDrawerProps) {
    return <NativeDrawerNavigator {...props} backBehavior="initialRoute" />;
  },
  {
    Screen: NativeDrawerNavigator.Screen,
    Protected: NativeDrawerNavigator.Protected,
  }
);
