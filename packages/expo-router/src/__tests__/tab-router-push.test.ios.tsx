import { act, fireEvent, screen } from '@testing-library/react-native';
import { Button, View } from 'react-native';
import { Drawer as DrawerLayout } from 'react-native-drawer-layout';

import { router } from '../imperative-api';
import { Drawer } from '../layouts/Drawer';
import { Stack } from '../layouts/Stack';
import { Tabs } from '../layouts/Tabs';
import { NativeTabs } from '../native-tabs/NativeTabs';
import { INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME } from '../navigationParams';
import { DrawerActions } from '../react-navigation/native';
import { renderRouter } from '../testing-library';
import { useNavigation } from '../useNavigation';

jest.mock('react-native-drawer-layout', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const actual = jest.requireActual(
    'react-native-drawer-layout'
  ) as typeof import('react-native-drawer-layout');
  return {
    ...actual,
    Drawer: jest.fn(({ children, ...props }) => (
      <View testID="drawer" {...props}>
        {children}
      </View>
    )),
  };
});

jest.mock('react-native-screens', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const actual = jest.requireActual(
    'react-native-screens'
  ) as typeof import('react-native-screens');
  return {
    ...actual,
    ScreenStackItem: jest.fn(({ children }) => <View>{children}</View>),
    Tabs: {
      ...actual.Tabs,
      Host: jest.fn(({ children }) => <View>{children}</View>),
      Screen: jest.fn(({ children }) => <View>{children}</View>),
    },
  };
});

const drawerOpen = () =>
  (DrawerLayout as unknown as jest.Mock).mock.calls.at(-1)![0].open as boolean;

let warn: jest.SpyInstance | undefined;

afterEach(() => {
  warn?.mockRestore();
  warn = undefined;
});

it('push closes a drawer when switching routes', async () => {
  function Index() {
    const navigation = useNavigation();
    return (
      <Button
        testID="open-drawer"
        title="Open drawer"
        onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
      />
    );
  }

  await renderRouter({
    _layout: () => (
      <Drawer>
        <Drawer.Screen name="index" />
        <Drawer.Screen name="second" />
      </Drawer>
    ),
    index: Index,
    second: () => null,
  });

  await fireEvent.press(screen.getByTestId('open-drawer'));
  expect(drawerOpen()).toBe(true);

  await act(() => router.push('/second'));
  expect(screen).toHavePathname('/second');
  expect(drawerOpen()).toBe(false);
});

it('push closes a parent drawer when switching nested tabs', async () => {
  function First() {
    const navigation = useNavigation();
    return (
      <Button
        testID="open-parent-drawer"
        title="Open drawer"
        onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
      />
    );
  }

  await renderRouter(
    {
      _layout: () => (
        <Drawer>
          <Drawer.Screen name="(tabs)" />
        </Drawer>
      ),
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="first" />
          <Tabs.Screen name="second" />
        </Tabs>
      ),
      '(tabs)/first': First,
      '(tabs)/second': () => null,
    },
    { initialUrl: '/first' }
  );

  await fireEvent.press(screen.getByTestId('open-parent-drawer'));
  expect(drawerOpen()).toBe(true);

  await act(() => router.push('/second'));
  expect(screen).toHavePathname('/second');
  expect(drawerOpen()).toBe(false);
});

it('push closes a parent drawer when switching a nested stack', async () => {
  function First() {
    const navigation = useNavigation();
    return (
      <Button
        testID="open-parent-drawer"
        title="Open drawer"
        onPress={() => navigation.dispatch(DrawerActions.openDrawer())}
      />
    );
  }

  await renderRouter(
    {
      _layout: () => (
        <Drawer>
          <Drawer.Screen name="(stack)" />
        </Drawer>
      ),
      '(stack)/_layout': () => <Stack />,
      '(stack)/first': First,
      '(stack)/second': () => null,
    },
    { initialUrl: '/first' }
  );

  await fireEvent.press(screen.getByTestId('open-parent-drawer'));
  expect(drawerOpen()).toBe(true);

  await act(() => router.push('/second'));
  expect(screen).toHavePathname('/second');
  expect(drawerOpen()).toBe(false);
});

it('push switches native tabs without warning about a stray zoom source param', async () => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="second" />
      </NativeTabs>
    ),
    index: () => <View />,
    second: () => <View />,
  });

  // An imperative push cannot carry a zoom transition. A zoom source id in the href is an ordinary
  // param, so it never triggers the between-tabs zoom warning.
  await act(() =>
    router.push({
      pathname: '/second',
      params: {
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'source-id',
      },
    })
  );

  expect(screen).toHavePathname('/second');
  expect(warn).not.toHaveBeenCalledWith(
    'Apple Zoom requires the source and destination to be in the same native tab. Use a standard Link to switch tabs.'
  );
});
