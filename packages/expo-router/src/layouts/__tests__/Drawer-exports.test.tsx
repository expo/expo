import { DrawerContentScrollView, DrawerView } from '../../react-navigation/drawer';
import * as DrawerEntry from '../Drawer';

describe('expo-router/drawer re-exports', () => {
  it('exports the same Drawer as a named and default export', () => {
    expect(DrawerEntry.Drawer).toBeDefined();
    expect(DrawerEntry.default).toBe(DrawerEntry.Drawer);
  });

  it('exports the public drawer components, helper, and hooks', () => {
    expect(Object.keys(DrawerEntry).sort()).toEqual([
      'Drawer',
      'DrawerContent',
      'DrawerContentScrollView',
      'DrawerItem',
      'DrawerItemList',
      'DrawerToggleButton',
      'DrawerView',
      'default',
      'getDrawerStatusFromState',
      'useDrawerProgress',
      'useDrawerStatus',
    ]);
    expect(DrawerEntry.DrawerContentScrollView).toBe(DrawerContentScrollView);
    expect(DrawerEntry.DrawerView).toBe(DrawerView);
  });
});
