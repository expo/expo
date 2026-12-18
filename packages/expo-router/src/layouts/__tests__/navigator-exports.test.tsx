import * as RouterEntry from '../../exports';
import * as VendoredTabs from '../../react-navigation/bottom-tabs';
import { DrawerContentScrollView, DrawerView } from '../../react-navigation/drawer';
import * as VendoredTopTabs from '../../react-navigation/material-top-tabs';
import * as NativeStackEntry from '../../react-navigation/native-stack';
import * as VendoredStack from '../../react-navigation/stack';
import { Screen } from '../../views/Screen';
import * as DrawerEntry from '../Drawer';
import * as JSStackEntry from '../JSStack';
import * as TabsEntry from '../Tabs';
import * as TopTabsEntry from '../TopTabs';

describe('expo-router/js-stack re-exports', () => {
  it('re-exports every value from ../react-navigation/stack', () => {
    const missing = Object.keys(VendoredStack).filter((key) => !(key in JSStackEntry));
    expect(missing).toEqual([]);
  });

  it('exports the Stack navigator with its static components', () => {
    expect(JSStackEntry.Stack).toBeDefined();
    expect(JSStackEntry.default).toBe(JSStackEntry.Stack);
    expect(JSStackEntry.Stack.Screen).toBeDefined();
    expect(JSStackEntry.Stack.Protected).toBeDefined();
  });

  it('exports navigator props helpers', () => {
    expect(RouterEntry.createBaseStackProps).toBeDefined();
    expect(RouterEntry.createBaseTabProps).toBeDefined();
    expect(RouterEntry.createNativeStackProps).toBeDefined();
    expect(JSStackEntry.createJSStackProps).toBeDefined();
    expect(JSStackEntry.unstable_createStandardStackNavigator).toBeDefined();
    expect('unstable_createPropsForJSStack' in JSStackEntry).toBe(false);
    expect('createPropsForJSStack' in JSStackEntry).toBe(false);
    expect('createStandardStackNavigator' in JSStackEntry).toBe(false);
    expect('makeRestoreRouteAction' in JSStackEntry).toBe(false);
    expect('makePopAction' in NativeStackEntry).toBe(false);
    expect('subscribePopToTopOnParentTabPress' in RouterEntry).toBe(false);
  });

  it('forwards the canonical removal-prevention callback', () => {
    const isRemovalPrevented = jest.fn(() => false);
    const props = JSStackEntry.createJSStackProps({
      dispatch: jest.fn(),
      dispatchSync: jest.fn(),
      isPreloaded: jest.fn(() => false),
      isRemovalPrevented,
      // The adapter only captures navigation in a callback that this test does not invoke.
      navigation: {} as never,
      state: {
        stale: false,
        type: 'stack',
        key: 'stack',
        index: 0,
        routeKeySeq: 0,
        routeNames: [],
        routes: [],
      },
    });

    expect(props.isRemovalPrevented).toBe(isRemovalPrevented);
  });
});

describe('expo-router/js-tabs re-exports', () => {
  it('re-exports every value from ../react-navigation/bottom-tabs', () => {
    const missing = Object.keys(VendoredTabs).filter((key) => !(key in TabsEntry));
    expect(missing).toEqual([]);
  });

  it('exports the Tabs navigator with its static components', () => {
    expect(RouterEntry.Tabs).toBe(TabsEntry.Tabs);
    expect(TabsEntry.default).toBe(TabsEntry.Tabs);
    expect(TabsEntry.Tabs.Screen).toBe(Screen);
    expect(TabsEntry.Tabs.Protected).toBeDefined();
  });

  it('exports the JS tabs props helper', () => {
    expect(TabsEntry.createJSTabsProps).toBeDefined();
  });

  it('resolves transition easing lazily', () => {
    expect(TabsEntry.TransitionSpecs.FadeSpec.config).toMatchObject({
      duration: 150,
      easing: expect.any(Function),
    });
    expect(TabsEntry.TransitionSpecs.ShiftSpec.config).toMatchObject({
      duration: 150,
      easing: expect.any(Function),
    });
  });
});

describe('expo-router/js-top-tabs re-exports', () => {
  it('re-exports every value from ../react-navigation/material-top-tabs', () => {
    const missing = Object.keys(VendoredTopTabs).filter((key) => !(key in TopTabsEntry));
    expect(missing).toEqual([]);
  });

  it('exports the TopTabs navigator with its static components', () => {
    expect(TopTabsEntry.TopTabs).toBeDefined();
    expect(TopTabsEntry.default).toBe(TopTabsEntry.TopTabs);
    expect(TopTabsEntry.TopTabs.Screen).toBeDefined();
    expect(TopTabsEntry.TopTabs.Protected).toBeDefined();
  });

  it('exports the JS top tabs props helper', () => {
    expect(TopTabsEntry.createJSTopTabsProps).toBeDefined();
  });
});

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
