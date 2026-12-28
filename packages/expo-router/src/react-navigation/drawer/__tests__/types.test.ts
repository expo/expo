import type { ComponentProps } from 'react';

import type {
  Drawer,
  DrawerContentComponentProps as PublicDrawerContentComponentProps,
  DrawerHeaderProps as PublicDrawerHeaderProps,
  DrawerNavigationEventMap as PublicDrawerNavigationEventMap,
  DrawerNavigationOptions as PublicDrawerNavigationOptions,
  DrawerNavigationProp as PublicDrawerNavigationProp,
  DrawerNavigatorProps,
  DrawerOptionsArgs as PublicDrawerOptionsArgs,
  DrawerScreenProps as PublicDrawerScreenProps,
  getDrawerStatusFromState,
} from '../../../layouts/Drawer';
import type {
  DescriptorRouteProp,
  DrawerNavigationState,
  DrawerStatus,
  ParamListBase,
} from '../../native';
import type { DrawerNavigatorContentProps } from '../navigators/createDrawerNavigator';
import type {
  DrawerContentComponentProps,
  DrawerHeaderProps,
  DrawerNavigationEventMap,
  DrawerNavigationHelpers,
  DrawerNavigationOptions,
  DrawerNavigationProp,
  DrawerOptionsArgs,
  DrawerScreenProps,
} from '../types';

type Expect<T extends true> = T;
type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

type DrawerProps = ComponentProps<typeof Drawer>;

export type _OptionsRouteIsDescriptorRoute = Expect<
  Equal<DrawerOptionsArgs<ParamListBase>['route'], DescriptorRouteProp<ParamListBase>>
>;
export type _OptionsRouteKeyMayBeUndefined = Expect<
  Equal<DrawerOptionsArgs<ParamListBase>['route']['key'], string | undefined>
>;
export type _PublicPropsMatchDrawer = Expect<Equal<DrawerNavigatorProps, DrawerProps>>;
export type _PublicDrawerContentComponentProps = Expect<
  Equal<PublicDrawerContentComponentProps, DrawerContentComponentProps>
>;
export type _PublicDrawerHeaderProps = Expect<Equal<PublicDrawerHeaderProps, DrawerHeaderProps>>;
export type _PublicDrawerNavigationEventMap = Expect<
  Equal<PublicDrawerNavigationEventMap, DrawerNavigationEventMap>
>;
export type _PublicDrawerNavigationOptions = Expect<
  Equal<PublicDrawerNavigationOptions, DrawerNavigationOptions>
>;
export type _PublicDrawerNavigationProp = Expect<
  Equal<PublicDrawerNavigationProp<ParamListBase>, DrawerNavigationProp<ParamListBase>>
>;
export type _PublicDrawerOptionsArgs = Expect<
  Equal<PublicDrawerOptionsArgs<ParamListBase>, DrawerOptionsArgs<ParamListBase>>
>;
export type _PublicDrawerScreenProps = Expect<
  Equal<PublicDrawerScreenProps<ParamListBase>, DrawerScreenProps<ParamListBase>>
>;
export type _GetDrawerStatusRequiresDefault = Expect<
  Equal<
    Parameters<typeof getDrawerStatusFromState>,
    [DrawerNavigationState<ParamListBase>, DrawerStatus]
  >
>;
export type _DrawerStateIsNotPublic = Expect<
  Equal<'drawerState' extends keyof DrawerProps ? true : false, false>
>;
export type _NavigationIsNotPublic = Expect<
  Equal<'navigation' extends keyof DrawerProps ? true : false, false>
>;
export type _DefaultStatusIsPublic = Expect<
  Equal<DrawerProps['defaultStatus'], 'open' | 'closed' | undefined>
>;
export type _ContentRequiresDrawerState = Expect<
  Equal<DrawerNavigatorContentProps['drawerState'], DrawerNavigationState<ParamListBase>>
>;
export type _ContentRequiresNavigation = Expect<
  Equal<DrawerNavigatorContentProps['navigation'], DrawerNavigationHelpers>
>;

describe('drawer types', () => {
  it('type-checks', () => {
    expect(true).toBe(true);
  });
});
