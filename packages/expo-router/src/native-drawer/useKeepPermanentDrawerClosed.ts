import { useEffect } from 'react';

import type { DrawerNavigatorCreateProps } from '../react-navigation/drawer/navigators/createDrawerNavigator';
import { getDrawerStatusFromState } from '../react-navigation/drawer/utils/getDrawerStatusFromState';
import { DrawerActions } from '../react-navigation/native';
import type { NativeDrawerType } from './types';

/**
 * A permanent drawer cannot close, so an open status in the navigation state would only use up the
 * next Back. This closes it in the state, for example after `openDrawer()`.
 */
export function useKeepPermanentDrawerClosed(
  drawerType: NativeDrawerType,
  { drawerState, navigation }: Pick<DrawerNavigatorCreateProps, 'drawerState' | 'navigation'>
) {
  const isOpen = getDrawerStatusFromState(drawerState, 'closed') === 'open';
  useEffect(() => {
    if (drawerType === 'permanent' && isOpen) {
      navigation.dispatch(DrawerActions.closeDrawer());
    }
  }, [drawerType, isOpen, navigation]);
}
