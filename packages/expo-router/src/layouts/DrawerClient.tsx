'use client';

import type { ComponentProps } from 'react';

import {
  createStandardDrawerNavigator,
  type DrawerNavigationOptions,
} from '../react-navigation/drawer';
import type {
  DrawerNavigatorCreateProps,
  DrawerNavigatorConfig,
  StandardDrawerNavigationEventMap,
} from '../react-navigation/drawer/navigators/createDrawerNavigator';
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
import { createDrawerProps } from './createDrawerProps';

export const Drawer = integrateWithRouter<
  DrawerNavigationOptions,
  DrawerNavigationState<ParamListBase>,
  StandardDrawerNavigationEventMap,
  DrawerNavigatorConfig,
  DrawerRouterOptions,
  DrawerNavigatorCreateProps
>(createStandardDrawerNavigator, DrawerRouter, {
  activityDefaultThreshold: 1,
  processDescriptors: appendMissingPlaceholderTabDescriptors,
  processState: appendMissingPlaceholderTabRoutes,
  createProps: createDrawerProps,
});

export type DrawerNavigatorProps = ComponentProps<typeof Drawer>;

export default Drawer;
