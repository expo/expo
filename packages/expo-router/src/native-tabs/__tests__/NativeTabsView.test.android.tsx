import { act, fireEvent, screen } from '@testing-library/react-native';
import React from 'react';
import { Button, Text, View } from 'react-native';
import { Tabs, type TabsHostProps, type TabsScreenProps } from 'react-native-screens';

import { renderRouter } from '../../testing-library';
import { NativeTabs } from '../NativeTabs';
import type { NativeTabsProps } from '../types';

const mockTabsHostMount = jest.fn();
const mockTabsHostUnmount = jest.fn();
const mockScreenMount = jest.fn();
const mockScreenUnmount = jest.fn();

jest.mock('react-native-screens', () => {
  const React: typeof import('react') = jest.requireActual('react');
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const actualModule = jest.requireActual(
    'react-native-screens'
  ) as typeof import('react-native-screens');
  return {
    ...actualModule,
    Tabs: {
      ...actualModule.Tabs,
      Host: jest.fn(({ children }) => {
        React.useEffect(() => {
          mockTabsHostMount();
          return () => mockTabsHostUnmount();
        }, []);
        return <View testID="TabsHost">{children}</View>;
      }),
      Screen: jest.fn(({ children }) => <View testID="TabsScreen">{children}</View>),
    },
  };
});

// `Tabs` is mocked by `jest.mock` above; cast to read `.mock` with the props type.
const TabsHost = Tabs.Host as jest.MockedFunction<(props: TabsHostProps) => React.ReactNode>;
const TabsScreen = Tabs.Screen as jest.MockedFunction<(props: TabsScreenProps) => React.ReactNode>;

afterEach(() => {
  jest.useRealTimers();
});

it('preloads inactive Android tabs after the deep-linked screen without remounting', async () => {
  function TrackedScreen({ name }: { name: string }) {
    React.useEffect(() => {
      mockScreenMount(name);
      return () => mockScreenUnmount(name);
    }, [name]);
    return <View testID={name} />;
  }

  await renderRouter(
    {
      _layout: () => (
        <NativeTabs>
          <NativeTabs.Trigger name="test-suite" />
          <NativeTabs.Trigger name="playground" />
          <NativeTabs.Trigger name="apis" />
          <NativeTabs.Trigger name="components" />
        </NativeTabs>
      ),
      'test-suite': () => <TrackedScreen name="test-suite" />,
      playground: () => <TrackedScreen name="playground" />,
      apis: () => <TrackedScreen name="apis" />,
      components: () => <TrackedScreen name="components" />,
    },
    { initialUrl: '/apis' }
  );

  expect(mockTabsHostMount).toHaveBeenCalledTimes(1);
  expect(mockTabsHostUnmount).not.toHaveBeenCalled();
  expect(mockScreenMount.mock.calls.map(([name]) => name)).toEqual([
    // The deep-linked route has real content before the other tabs finish preloading.
    'apis',
    'test-suite',
    'playground',
    'components',
  ]);
  expect(mockScreenUnmount).not.toHaveBeenCalled();
});

describe('unstable_nativeProps', () => {
  it('forwards top-level raw props to Tabs.Host', async () => {
    await renderRouter({
      _layout: () => (
        <NativeTabs unstable_nativeProps={{ colorScheme: 'dark', direction: 'rtl' }}>
          <NativeTabs.Trigger name="index" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(TabsHost).toHaveBeenCalledTimes(1);
    expect(TabsHost.mock.calls[0]![0].colorScheme).toBe('dark');
    expect(TabsHost.mock.calls[0]![0].direction).toBe('rtl');
  });

  it('forwards android raw props to Tabs.Host', async () => {
    await renderRouter({
      _layout: () => (
        <NativeTabs unstable_nativeProps={{ android: { tabBarRespectsIMEInsets: true } }}>
          <NativeTabs.Trigger name="index" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(TabsHost).toHaveBeenCalledTimes(1);
    expect(TabsHost.mock.calls[0]![0].android).toMatchObject({
      tabBarRespectsIMEInsets: true,
    });
  });

  it('lets top-level raw props override expo-router-managed props', async () => {
    await renderRouter({
      _layout: () => (
        <NativeTabs hidden unstable_nativeProps={{ tabBarHidden: false }}>
          <NativeTabs.Trigger name="index" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(TabsHost).toHaveBeenCalledTimes(1);
    expect(TabsHost.mock.calls[0]![0].tabBarHidden).toBe(false);
  });

  it('does not let raw props override navStateRequest or onTabSelected', async () => {
    const userOnTabSelected = jest.fn();
    const rawProps = {
      navStateRequest: { selectedScreenKey: 'foo', baseProvenance: 999 },
      onTabSelected: userOnTabSelected,
    } as unknown as NativeTabsProps['unstable_nativeProps'];
    await renderRouter({
      _layout: () => (
        <NativeTabs unstable_nativeProps={rawProps}>
          <NativeTabs.Trigger name="index" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(TabsHost).toHaveBeenCalledTimes(1);
    expect(TabsHost.mock.calls[0]![0].navStateRequest).toEqual({
      selectedScreenKey: expect.not.stringMatching('foo'),
      baseProvenance: 0,
    });
    expect(TabsHost.mock.calls[0]![0].onTabSelected).not.toBe(userOnTabSelected);
    expect(TabsHost.mock.calls[0]![0].onTabSelected).toBeInstanceOf(Function);
  });

  it('wires onTabSelectionPrevented onto Tabs.Host', async () => {
    await renderRouter({
      _layout: () => (
        <NativeTabs>
          <NativeTabs.Trigger name="index" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(TabsHost).toHaveBeenCalledTimes(1);
    expect(TabsHost.mock.calls[0]![0].onTabSelectionPrevented).toBeInstanceOf(Function);
  });

  it('drops ios-only raw props on Android so they do not leak onto Tabs.Host', async () => {
    await renderRouter({
      _layout: () => (
        <NativeTabs unstable_nativeProps={{ ios: { tabBarTintColor: 'blue' }, direction: 'ltr' }}>
          <NativeTabs.Trigger name="index" />
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(TabsHost).toHaveBeenCalledTimes(1);
    // iOS-only raw props should not be forwarded to the Android host.
    expect(TabsHost.mock.calls[0]![0].ios).toBeUndefined();
    expect(TabsHost.mock.calls[0]![0].direction).toBe('ltr');
  });

  it('forwards updated raw props to Tabs.Host on re-render', async () => {
    function Layout() {
      const [direction, setDirection] = React.useState<'ltr' | 'rtl'>('ltr');
      return (
        <>
          <Button testID="toggle" title="Toggle" onPress={() => setDirection('rtl')} />
          <NativeTabs unstable_nativeProps={{ direction }}>
            <NativeTabs.Trigger name="index" />
          </NativeTabs>
        </>
      );
    }

    await renderRouter({
      _layout: Layout,
      index: () => <View testID="index" />,
    });

    expect(TabsHost.mock.calls.at(-1)![0].direction).toBe('ltr');

    await act(async () => {
      await fireEvent.press(screen.getByTestId('toggle'));
    });

    expect(TabsHost.mock.calls.at(-1)![0].direction).toBe('rtl');
  });
});

// TODO: drop this describe block once react-native-screens honors its documented
// fallback where `icon` is reused when `selectedIcon` is not provided.
describe('selectedIcon fallback', () => {
  it('mirrors drawable icon onto selectedIcon when no selected variant is provided', async () => {
    await renderRouter({
      _layout: () => (
        <NativeTabs>
          <NativeTabs.Trigger name="index">
            <NativeTabs.Trigger.Icon drawable="ic_home" />
          </NativeTabs.Trigger>
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(TabsScreen).toHaveBeenCalledTimes(1);
    expect(TabsScreen.mock.calls[0]![0].android?.icon).toEqual({
      type: 'drawableResource',
      name: 'ic_home',
    });
    expect(TabsScreen.mock.calls[0]![0].android?.selectedIcon).toEqual({
      type: 'drawableResource',
      name: 'ic_home',
    });
  });

  it('does not override an explicitly provided selectedIcon', async () => {
    await renderRouter({
      _layout: () => (
        <NativeTabs>
          <NativeTabs.Trigger name="index">
            <NativeTabs.Trigger.Icon
              drawable={{ default: 'ic_home', selected: 'ic_home_filled' }}
            />
          </NativeTabs.Trigger>
        </NativeTabs>
      ),
      index: () => <View testID="index" />,
    });

    expect(screen.getByTestId('index')).toBeVisible();
    expect(TabsScreen).toHaveBeenCalledTimes(1);
    expect(TabsScreen.mock.calls[0]![0].android?.icon).toEqual({
      type: 'drawableResource',
      name: 'ic_home',
    });
    expect(TabsScreen.mock.calls[0]![0].android?.selectedIcon).toEqual({
      type: 'drawableResource',
      name: 'ic_home_filled',
    });
  });
});

it('uses system insets while the Android tab bar is hidden and restores all insets when shown', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [hidden, setHidden] = React.useState(false);
      return (
        <>
          <Button
            title="Toggle bar"
            accessibilityLabel="Toggle bar"
            onPress={() => setHidden(!hidden)}
          />
          <NativeTabs hidden={hidden}>
            <NativeTabs.Trigger name="index" />
          </NativeTabs>
        </>
      );
    },
    index: () => <Text>Home</Text>,
  });

  expect(TabsScreen.mock.lastCall?.[0].children).toMatchObject({
    props: { edges: { bottom: true }, insetType: 'all' },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle bar' }));
  expect(TabsScreen.mock.lastCall?.[0].children).toMatchObject({
    props: { edges: { bottom: true }, insetType: 'system' },
  });

  await fireEvent.press(screen.getByRole('button', { name: 'Toggle bar' }));
  expect(TabsScreen.mock.lastCall?.[0].children).toMatchObject({
    props: { edges: { bottom: true }, insetType: 'all' },
  });
});

it('keeps tab state mounted when disableAutomaticContentInsets changes', async () => {
  function Counter() {
    const [count, setCount] = React.useState(0);
    React.useEffect(() => {
      mockScreenMount('index');
      return () => mockScreenUnmount('index');
    }, []);
    return (
      <>
        <Text>Count: {count}</Text>
        <Button title="Increment" onPress={() => setCount((value) => value + 1)} />
      </>
    );
  }

  await renderRouter({
    _layout: function Layout() {
      const [disabled, setDisabled] = React.useState(false);
      return (
        <>
          <Button title="Toggle insets" onPress={() => setDisabled((value) => !value)} />
          <NativeTabs>
            <NativeTabs.Trigger name="index" disableAutomaticContentInsets={disabled} />
          </NativeTabs>
        </>
      );
    },
    index: Counter,
  });
  await fireEvent.press(screen.getByText('INCREMENT'));
  expect(screen.getByText('Count: 1')).toBeVisible();
  expect(mockScreenMount).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByText('TOGGLE INSETS'));
  expect(screen.getByText('Count: 1')).toBeVisible();
  expect(mockScreenMount).toHaveBeenCalledTimes(1);
  expect(mockScreenUnmount).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText('TOGGLE INSETS'));
  expect(screen.getByText('Count: 1')).toBeVisible();
  expect(mockScreenMount).toHaveBeenCalledTimes(1);
  expect(mockScreenUnmount).not.toHaveBeenCalled();
});
