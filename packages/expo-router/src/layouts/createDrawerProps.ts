import type { DrawerNavigatorCreateProps } from '../react-navigation/drawer/navigators/createDrawerNavigator';
import type { DrawerNavigationHelpers } from '../react-navigation/drawer/types';
import type { DrawerNavigationState, ParamListBase } from '../react-navigation/native';
import type { StandardNavigatorCreatePropsFactoryDeps } from '../standard-navigation/types';

/**
 * The props that the drawer navigators pass to their content.
 */
export function createDrawerProps({
  state,
  navigation,
  dispatch,
  isPreloaded,
  isRemovalPrevented,
}: StandardNavigatorCreatePropsFactoryDeps<
  DrawerNavigationState<ParamListBase>
>): DrawerNavigatorCreateProps {
  return {
    drawerState: state,
    isPreloaded,
    isRemovalPrevented,
    // `createProps` exposes base helpers, but `DrawerRouter` adds drawer action helpers at runtime.
    navigation: navigation as DrawerNavigationHelpers,
    preload: (name) => dispatch({ type: 'PRELOAD', payload: { name } }),
  };
}
