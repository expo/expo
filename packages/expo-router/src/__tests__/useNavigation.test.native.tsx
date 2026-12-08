import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { type PropsWithChildren, useEffect, useState } from 'react';
import { Button, Text } from 'react-native';

import { ExpoRoot, router, Stack, Tabs, useNavigation } from '../index';
import { Drawer, type DrawerNavigationProp, useDrawerStatus } from '../layouts/Drawer';
import type { BottomTabNavigationProp } from '../react-navigation/bottom-tabs';
import { CommonActions, type ParamListBase } from '../react-navigation/native';
import type { NativeStackNavigationProp } from '../react-navigation/native-stack';
import { getMockContext, renderRouter } from '../testing-library';

jest.mock('react-native-drawer-layout', () => {
  const { View }: typeof import('react-native') = jest.requireActual('react-native');
  const actual: typeof import('react-native-drawer-layout') = jest.requireActual(
    'react-native-drawer-layout'
  );
  const Drawer: typeof actual.Drawer = ({ open, renderDrawerContent, children }) => (
    <>
      <View style={{ display: open ? 'flex' : 'none' }}>{renderDrawerContent()}</View>
      {children}
    </>
  );
  return { ...actual, Drawer };
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('reads the active screen from the implicit navigator', async () => {
  const readRoute = jest.fn();

  await renderRouter({
    index: function Home() {
      const navigation = useNavigation();
      return (
        <Button
          title="Read Home route"
          onPress={() => {
            const state = navigation.getState();
            readRoute(state?.routes[state.index]?.name);
          }}
        />
      );
    },
    second: function Second() {
      const navigation = useNavigation();
      return (
        <Button
          title="Read Second route"
          onPress={() => {
            const state = navigation.getState();
            readRoute(state?.routes[state.index]?.name);
          }}
        />
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: /^Read Home route$/i }));
  expect(readRoute.mock.calls).toEqual([['index']]);

  await act(() => router.push('/second'));

  await fireEvent.press(screen.getByRole('button', { name: /^Read Second route$/i }));
  expect(readRoute.mock.calls).toEqual([['index'], ['second']]);
});

it('opens and closes the current nested drawer through the default lookup', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    '(menu)/_layout': () => (
      <Drawer screenOptions={{ headerShown: false }}>
        <Drawer.Screen name="index" />
      </Drawer>
    ),
    '(menu)/index': function Home() {
      const navigation = useNavigation<DrawerNavigationProp<ParamListBase>>();
      const status = useDrawerStatus();
      return (
        <>
          <Text>Home drawer {status}</Text>
          <Button title="Open drawer" onPress={() => navigation.openDrawer()} />
          <Button title="Close drawer" onPress={() => navigation.closeDrawer()} />
        </>
      );
    },
  });

  expect(screen.getByText('Home drawer closed')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Open drawer$/i }));
  expect(screen.getByText('Home drawer open')).toBeVisible();

  await fireEvent.press(screen.getByRole('button', { name: /^Close drawer$/i }));
  expect(screen.getByText('Home drawer closed')).toBeVisible();
});

it('resolves the root layout from nested screens with "/"', async () => {
  const readRootRoute = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/index': function Menu() {
        const root = useNavigation('/');
        return (
          <Button
            title="Read root from Menu"
            onPress={() => {
              const state = root.getState();
              readRootRoute(state?.routes[state.index]?.name);
            }}
          />
        );
      },
      'orders/menu/detail': function Detail() {
        const root = useNavigation('/');
        return (
          <Button
            title="Read root from Detail"
            onPress={() => {
              const state = root.getState();
              readRootRoute(state?.routes[state.index]?.name);
            }}
          />
        );
      },
    },
    { initialUrl: '/orders/menu' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read root from Menu$/i }));
  expect(readRootRoute.mock.calls).toEqual([['orders']]);

  await act(() => router.push('/orders/menu/detail'));

  await fireEvent.press(screen.getByRole('button', { name: /^Read root from Detail$/i }));
  expect(readRootRoute.mock.calls).toEqual([['orders'], ['orders']]);
});

it('resolves the implicit root navigator from a nested screen with "/"', async () => {
  const readRootRoute = jest.fn();

  await renderRouter(
    {
      'orders/_layout': () => <Stack />,
      'orders/index': function Index() {
        const root = useNavigation('/');
        return (
          <Button
            title="Read root from Orders"
            onPress={() => {
              const state = root.getState();
              readRootRoute(state?.routes[state.index]?.name);
            }}
          />
        );
      },
    },
    { initialUrl: '/orders' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read root from Orders$/i }));
  expect(readRootRoute).toHaveBeenCalledWith('orders');
});

it('resolves the same root layout with "/" and with no argument on root screens', async () => {
  const readRoutes = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const current = useNavigation();
      const root = useNavigation('/');
      return (
        <Button
          title="Read Home routes"
          onPress={() => {
            const currentState = current.getState();
            const rootState = root.getState();
            readRoutes(
              currentState?.routes[currentState.index]?.name,
              rootState?.routes[rootState.index]?.name
            );
          }}
        />
      );
    },
    detail: function Detail() {
      const current = useNavigation();
      const root = useNavigation('/');
      return (
        <Button
          title="Read Detail routes"
          onPress={() => {
            const currentState = current.getState();
            const rootState = root.getState();
            readRoutes(
              currentState?.routes[currentState.index]?.name,
              rootState?.routes[rootState.index]?.name
            );
          }}
        />
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: /^Read Home routes$/i }));
  expect(readRoutes.mock.calls).toEqual([['index', 'index']]);

  await act(() => router.push('/detail'));

  await fireEvent.press(screen.getByRole('button', { name: /^Read Detail routes$/i }));
  expect(readRoutes.mock.calls).toEqual([
    ['index', 'index'],
    ['detail', 'detail'],
  ]);
});

it('jumps to a sibling tab through an absolute group layout lookup', async () => {
  const readId = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      '(tabs)/_layout': () => (
        <Tabs>
          <Tabs.Screen name="feed" />
          <Tabs.Screen name="settings" />
        </Tabs>
      ),
      '(tabs)/feed/_layout': () => <Stack />,
      '(tabs)/feed/index': function Feed() {
        const tabs =
          useNavigation<BottomTabNavigationProp<{ feed: undefined; settings: undefined }>>(
            '/(tabs)'
          );
        return (
          <Button
            title="Jump to Settings"
            onPress={() => {
              readId(tabs.getId());
              tabs.jumpTo('settings');
            }}
          />
        );
      },
      '(tabs)/settings': () => <Text>Settings screen</Text>,
    },
    { initialUrl: '/feed' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Jump to Settings$/i }));

  expect(readId).toHaveBeenCalledWith('/(tabs)');
  expect(screen.getByText('Settings screen')).toBeVisible();
});

it('updates only the current screen options through its absolute layout path', async () => {
  const readIds = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => (
        <Stack screenOptions={{ header: ({ options }) => <Text>{options.title}</Text> }}>
          <Stack.Screen name="index" options={{ title: 'Menu title' }} />
          <Stack.Screen name="detail" options={{ title: 'Detail title' }} />
        </Stack>
      ),
      'orders/menu/index': function Menu() {
        const current = useNavigation();
        const named = useNavigation('/orders/menu');
        return (
          <Button title="Read layout IDs" onPress={() => readIds(current.getId(), named.getId())} />
        );
      },
      'orders/menu/detail': function Detail() {
        const named = useNavigation<NativeStackNavigationProp<ParamListBase>>('/orders/menu');
        return (
          <Button
            title="Rename Detail"
            onPress={() => named.setOptions({ title: 'Renamed Detail' })}
          />
        );
      },
    },
    { initialUrl: '/orders/menu' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read layout IDs$/i }));
  expect(readIds).toHaveBeenCalledWith('/orders/menu', '/orders/menu');

  await act(() => router.push('/orders/menu/detail'));

  expect(screen.getByText('Detail title')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Rename Detail$/i }));
  expect(screen.getByText('Renamed Detail')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Menu title')).toBeVisible();
});

it.skip('resolves an absolute layout path with a trailing slash', async () => {
  const readId = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/index': function Menu() {
        const navigation = useNavigation('/orders/menu/');
        return <Button title="Read Menu ID" onPress={() => readId(navigation.getId())} />;
      },
    },
    { initialUrl: '/orders/menu' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read Menu ID$/i }));
  expect(readId).toHaveBeenCalledWith('/orders/menu');
});

it('resolves a group-qualified ancestor above another group', async () => {
  const readAncestor = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      '(a)/_layout': () => <Stack />,
      '(a)/target/_layout': () => <Stack />,
      '(a)/target/(b)/_layout': () => <Stack />,
      '(a)/target/(b)/index': function Target() {
        const navigation = useNavigation('/(a)/target');
        return (
          <Button
            title="Read Target ancestor"
            onPress={() => {
              const state = navigation.getState();
              readAncestor(navigation.getId(), state?.routes[state.index]?.name);
            }}
          />
        );
      },
    },
    { initialUrl: '/target' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read Target ancestor$/i }));
  expect(readAncestor).toHaveBeenCalledWith('/(a)/target', '(b)');
});

it('resolves one relative level to the enclosing group layout', async () => {
  const readParent = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    '(a)/_layout': () => <Stack />,
    '(a)/(b)/_layout': () => <Stack />,
    '(a)/(b)/index': function Home() {
      const navigation = useNavigation('../');
      return (
        <Button
          title="Read group parent"
          onPress={() => {
            const state = navigation.getState();
            readParent(navigation.getId(), state?.routes[state.index]?.name);
          }}
        />
      );
    },
  });

  await fireEvent.press(screen.getByRole('button', { name: /^Read group parent$/i }));
  expect(readParent).toHaveBeenCalledWith('/(a)', '(b)');
});

it.skip('resolves one relative level to a layout with a multi-segment path', async () => {
  const readParent = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/items/_layout': () => <Stack />,
      'orders/menu/items/index': function Items() {
        const navigation = useNavigation('../');
        return (
          <Button
            title="Read Items parent"
            onPress={() => {
              const state = navigation.getState();
              readParent(navigation.getId(), state?.routes[state.index]?.name);
            }}
          />
        );
      },
    },
    { initialUrl: '/orders/menu/items' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read Items parent$/i }));
  expect(readParent).toHaveBeenCalledWith('/orders/menu', 'items');
});

it('resolves two relative levels to the grandparent layout', async () => {
  const readGrandparent = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/items/_layout': () => <Stack />,
      'orders/menu/items/index': function Items() {
        const navigation = useNavigation('../../');
        return (
          <Button
            title="Read Items grandparent"
            onPress={() => {
              const state = navigation.getState();
              readGrandparent(navigation.getId(), state?.routes[state.index]?.name);
            }}
          />
        );
      },
    },
    { initialUrl: '/orders/menu/items' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read Items grandparent$/i }));
  expect(readGrandparent).toHaveBeenCalledWith('/orders', 'menu');
});

it('skips folders without a layout during relative lookup', async () => {
  const readParent = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      '(a)/_layout': () => <Stack />,
      '(a)/hoisted/(b)/_layout': () => <Stack />,
      '(a)/hoisted/(b)/index': function Hoisted() {
        const navigation = useNavigation('../');
        return (
          <Button
            title="Read Hoisted parent"
            onPress={() => {
              const state = navigation.getState();
              readParent(navigation.getId(), state?.routes[state.index]?.name);
            }}
          />
        );
      },
    },
    { initialUrl: '/hoisted' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read Hoisted parent$/i }));
  expect(readParent).toHaveBeenCalledWith('/(a)', 'hoisted/(b)');
});

it('resolves an ancestor from an Href object', async () => {
  const readAncestor = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/index': function Menu() {
        const navigation = useNavigation({ pathname: '/orders' });
        return (
          <Button
            title="Read Orders ancestor"
            onPress={() => {
              const state = navigation.getState();
              readAncestor(navigation.getId(), state?.routes[state.index]?.name);
            }}
          />
        );
      },
    },
    { initialUrl: '/orders/menu' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read Orders ancestor$/i }));
  expect(readAncestor).toHaveBeenCalledWith('/orders', 'menu');
});

it('reports the available layouts for an unknown nested parent', async () => {
  await expect(
    renderRouter(
      {
        _layout: () => <Stack />,
        'orders/_layout': () => <Stack />,
        'orders/menu/_layout': () => <Stack />,
        'orders/menu/index': function Menu() {
          useNavigation('/non-existent');
          return <Text>Menu</Text>;
        },
      },
      { initialUrl: '/orders/menu' }
    )
  ).rejects.toThrow(
    new Error(
      "Could not find parent navigation with route \"/non-existent\". Available routes are: '/orders/menu', '/orders', '__root'"
    )
  );
});

it.skip('rejects an unknown layout from an explicit root navigator', async () => {
  await expect(
    renderRouter({
      _layout: () => <Stack />,
      index: function Home() {
        useNavigation('/non-existent');
        return <Text>Home</Text>;
      },
    })
  ).rejects.toThrow(
    new Error(
      'Could not find parent navigation with route "/non-existent". Available routes are: \'__root\''
    )
  );
});

it.skip('rejects an unknown layout from an implicit root navigator', async () => {
  await expect(
    renderRouter({
      index: function Home() {
        useNavigation('/non-existent');
        return <Text>Home</Text>;
      },
    })
  ).rejects.toThrow(
    new Error(
      "Could not find parent navigation with route \"/non-existent\". Available routes are: '/expo-router/build/views/Navigator', '__root'"
    )
  );
});

it.skip('rejects an unknown nested parent in production', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/index': function Menu() {
        const [showLookup, setShowLookup] = useState(false);
        return (
          <>
            <Button title="Look up parent" onPress={() => setShowLookup(true)} />
            {showLookup && <UnknownParent />}
          </>
        );
      },
    },
    { initialUrl: '/orders/menu' }
  );

  function UnknownParent() {
    useNavigation('/non-existent');
    return <Text>Unknown parent consumer</Text>;
  }

  jest.replaceProperty(process.env, 'NODE_ENV', 'production');

  await expect(
    fireEvent.press(screen.getByRole('button', { name: /^Look up parent$/i }))
  ).rejects.toThrow(
    new Error(
      "Could not find parent navigation with route \"/non-existent\". Available routes are: '/orders/menu', '/orders', '__root'"
    )
  );
});

it('requires the hook consumer to be inside the app route tree', async () => {
  function Consumer() {
    useNavigation();
    return <Text>Navigation consumer</Text>;
  }

  function Wrapper({ children }: PropsWithChildren) {
    return (
      <>
        <Consumer />
        {children}
      </>
    );
  }

  const context = getMockContext({ _layout: () => <Stack />, index: Consumer });

  await expect(
    render(<ExpoRoot context={context} location="/" wrapper={Wrapper} />)
  ).rejects.toThrow(
    new Error(
      "Couldn't find a navigation object. Make sure the component is rendered inside your app's route tree. This is most likely a bug in expo-router. Please report it at https://github.com/expo/expo/issues."
    )
  );

  await render(<ExpoRoot context={context} location="/" />);
  expect(screen.getByText('Navigation consumer')).toBeVisible();
});

it('gets the immediate parent when getParent has no ID', async () => {
  const readParent = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/index': function Menu() {
        const navigation = useNavigation();
        return (
          <Button
            title="Read immediate parent"
            onPress={() => {
              const parent = navigation.getParent();
              const state = parent?.getState();
              readParent(parent?.getId(), state?.routes[state.index]?.name);
            }}
          />
        );
      },
    },
    { initialUrl: '/orders/menu' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read immediate parent$/i }));
  expect(readParent).toHaveBeenCalledWith('/orders', 'menu');
});

it('gets a named ancestor or the current screen object with getParent(id)', async () => {
  const readAncestor = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/menu/_layout': () => <Stack />,
      'orders/menu/items/_layout': () => (
        <Stack screenOptions={{ header: ({ options }) => <Text>{options.title}</Text> }}>
          <Stack.Screen name="index" options={{ title: 'Items title' }} />
        </Stack>
      ),
      'orders/menu/items/index': function Items() {
        const navigation = useNavigation();
        return (
          <>
            <Button
              title="Read named ancestor"
              onPress={() => {
                const ancestor = navigation.getParent('/orders');
                const state = ancestor?.getState();
                readAncestor(ancestor?.getId(), state?.routes[state.index]?.name);
              }}
            />
            <Button
              title="Rename Items"
              onPress={() =>
                navigation
                  .getParent<NativeStackNavigationProp<ParamListBase> | undefined>(
                    '/orders/menu/items'
                  )
                  ?.setOptions({ title: 'Renamed Items' })
              }
            />
          </>
        );
      },
    },
    { initialUrl: '/orders/menu/items' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read named ancestor$/i }));
  expect(readAncestor).toHaveBeenCalledWith('/orders', 'menu');

  expect(screen.getByText('Items title')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Rename Items$/i }));
  expect(screen.getByText('Renamed Items')).toBeVisible();
});

it('merges setOptions updates for the current screen', async () => {
  await renderRouter({
    _layout: () => (
      <Stack
        screenOptions={{
          headerTintColor: 'blue',
          header: ({ options }) => (
            <Text>
              {options.title} ({String(options.headerTintColor)})
            </Text>
          ),
        }}>
        <Stack.Screen name="index" options={{ title: 'Home title' }} />
        <Stack.Screen name="detail" options={{ title: 'Detail title' }} />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
      return (
        <>
          <Button
            title="Change title"
            onPress={() => navigation.setOptions({ title: 'Updated Detail' })}
          />
          <Button
            title="Change tint"
            onPress={() => navigation.setOptions({ headerTintColor: 'purple' })}
          />
        </>
      );
    },
  });

  await act(() => router.push('/detail'));

  expect(screen.getByText('Detail title (blue)')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Change title$/i }));
  expect(screen.getByText('Updated Detail (blue)')).toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Change tint$/i }));
  expect(screen.getByText('Updated Detail (purple)')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home title (blue)')).toBeVisible();
});

it.skip('ignores setOptions from a preloaded screen until it becomes active', async () => {
  let preloadedNavigation: NativeStackNavigationProp<ParamListBase> | undefined;

  await renderRouter({
    _layout: () => (
      <Stack
        screenOptions={{
          header: ({ options }) => <Text testID="stack-title">{options.title}</Text>,
        }}>
        <Stack.Screen name="detail" options={{ title: 'Detail title' }} />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
      useEffect(() => {
        preloadedNavigation = navigation;
      }, [navigation]);
      return (
        <Button
          title="Rename active Detail"
          onPress={() => navigation.setOptions({ title: 'Active title' })}
        />
      );
    },
  });

  await act(() => router.prefetch('/detail'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(
    screen.getByRole('button', { name: /^Rename active Detail$/i, includeHiddenElements: true })
  ).not.toBeVisible();
  expect(preloadedNavigation).toBeDefined();

  await act(() => preloadedNavigation?.setOptions({ title: 'Premature title' }));
  await act(() => router.push('/detail'));

  expect(screen.getByTestId('stack-title')).toHaveTextContent(/^Detail title$/);
  await fireEvent.press(screen.getByRole('button', { name: /^Rename active Detail$/i }));
  expect(screen.getByText('Active title')).toBeVisible();
});

it('delivers blur and focus events when leaving and returning to a screen', async () => {
  const onEvent = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const navigation = useNavigation();
      useEffect(() => {
        const unsubscribeFocus = navigation.addListener('focus', () => onEvent('focus'));
        const unsubscribeBlur = navigation.addListener('blur', () => onEvent('blur'));
        return () => {
          unsubscribeFocus();
          unsubscribeBlur();
        };
      }, [navigation]);
      return <Text>Home</Text>;
    },
    detail: () => <Text>Detail</Text>,
  });
  onEvent.mockClear();

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  expect(onEvent.mock.calls).toEqual([['blur']]);

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(onEvent.mock.calls).toEqual([['blur'], ['focus']]);
});

it('unsubscribes only the focus listener that returned the cleanup', async () => {
  const onFirstFocus = jest.fn();
  const onSecondFocus = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const navigation = useNavigation();
      const [unsubscribeFirst, setUnsubscribeFirst] = useState<() => void>();
      const [unsubscribeSecond, setUnsubscribeSecond] = useState<() => void>();
      useEffect(() => {
        const first = navigation.addListener('focus', onFirstFocus);
        const second = navigation.addListener('focus', onSecondFocus);
        setUnsubscribeFirst(() => first);
        setUnsubscribeSecond(() => second);
        return () => {
          first();
          second();
        };
      }, [navigation]);
      return (
        <>
          <Button title="Unsubscribe first" onPress={unsubscribeFirst} />
          <Button title="Unsubscribe second" onPress={unsubscribeSecond} />
        </>
      );
    },
    detail: () => <Text>Detail</Text>,
  });
  onFirstFocus.mockClear();
  onSecondFocus.mockClear();

  await fireEvent.press(screen.getByRole('button', { name: /^Unsubscribe first$/i }));
  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  await act(() => router.back());

  expect(onFirstFocus).toHaveBeenCalledTimes(0);
  expect(onSecondFocus).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole('button', { name: /^Unsubscribe second$/i }));
  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail')).toBeVisible();
  await act(() => router.back());

  expect(screen.getByRole('button', { name: /^Unsubscribe second$/i })).toBeVisible();
  expect(onFirstFocus).toHaveBeenCalledTimes(0);
  expect(onSecondFocus).toHaveBeenCalledTimes(1);
});

it('reports whether a retained screen is focused when its parent tab changes', async () => {
  const readFocus = jest.fn();
  let feedNavigation: NativeStackNavigationProp<ParamListBase> | undefined;

  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="feed" />
          <Tabs.Screen name="settings" />
        </Tabs>
      ),
      'feed/_layout': () => <Stack />,
      'feed/index': function Feed() {
        const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
        useEffect(() => {
          feedNavigation = navigation;
        }, [navigation]);
        return (
          <Button title="Read focus from Feed" onPress={() => readFocus(navigation.isFocused())} />
        );
      },
      settings: () => (
        <Button
          title="Read Feed focus from Settings"
          onPress={() => readFocus(feedNavigation?.isFocused())}
        />
      ),
    },
    { initialUrl: '/feed' }
  );

  await fireEvent.press(screen.getByRole('button', { name: /^Read focus from Feed$/i }));
  expect(readFocus.mock.calls).toEqual([[true]]);

  await act(() => router.navigate('/settings'));

  expect(
    screen.getByRole('button', { name: /^Read focus from Feed$/i, includeHiddenElements: true })
  ).not.toBeVisible();
  await fireEvent.press(screen.getByRole('button', { name: /^Read Feed focus from Settings$/i }));
  expect(readFocus.mock.calls).toEqual([[true], [false]]);

  await act(() => router.navigate('/feed'));

  await fireEvent.press(screen.getByRole('button', { name: /^Read focus from Feed$/i }));
  expect(readFocus.mock.calls).toEqual([[true], [false], [true]]);
});

it('reports Back availability for the selected navigator', async () => {
  const readBack = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': () => <Stack />,
      'orders/index': function Orders() {
        const navigation = useNavigation();
        return <Button title="Read Orders Back" onPress={() => readBack(navigation.canGoBack())} />;
      },
      'orders/detail': function Detail() {
        const current = useNavigation();
        const root = useNavigation('/');
        return (
          <Button
            title="Read Detail Back"
            onPress={() => readBack(current.canGoBack(), root.canGoBack())}
          />
        );
      },
    },
    { initialUrl: '/orders' }
  );

  await act(() => router.push('/orders/detail'));

  await fireEvent.press(screen.getByRole('button', { name: /^Read Detail Back$/i }));
  expect(readBack.mock.calls).toEqual([[true, false]]);

  await act(() => router.back());

  await fireEvent.press(screen.getByRole('button', { name: /^Read Orders Back$/i }));
  expect(readBack.mock.calls).toEqual([[true, false], [false]]);
});

it('uses parent stack history to go back from the only screen in a nested stack', async () => {
  const readBack = jest.fn();

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'orders/_layout': () => <Stack />,
    'orders/index': function Orders() {
      const navigation = useNavigation();
      return (
        <Button
          title="Go back from Orders"
          onPress={() => {
            readBack(navigation.canGoBack());
            navigation.goBack();
          }}
        />
      );
    },
  });

  expect(screen.getByText('Home')).toBeVisible();
  await act(() => router.push('/orders'));
  expect(screen.queryByText('Home')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: /^Go back from Orders$/i }));
  expect(readBack).toHaveBeenCalledWith(true);
  expect(screen.getByText('Home')).toBeVisible();
});

it('reads live stack state from a retained screen navigation object', async () => {
  const readState = jest.fn();
  let homeNavigation: NativeStackNavigationProp<ParamListBase> | undefined;

  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
      useEffect(() => {
        homeNavigation ??= navigation;
      }, [navigation]);
      return (
        <Button
          title="Read stack from Home"
          onPress={() => {
            const state = homeNavigation?.getState();
            readState(state?.routes[state.index]?.name, state?.routes.map((route) => route.name));
          }}
        />
      );
    },
    detail: () => (
      <Button
        title="Read stack from Detail"
        onPress={() => {
          const state = homeNavigation?.getState();
          readState(state?.routes[state.index]?.name, state?.routes.map((route) => route.name));
        }}
      />
    ),
  });

  await fireEvent.press(screen.getByRole('button', { name: /^Read stack from Home$/i }));
  expect(readState).toHaveBeenLastCalledWith('index', ['index']);

  await act(() => router.push('/detail'));

  await fireEvent.press(screen.getByRole('button', { name: /^Read stack from Detail$/i }));
  expect(readState).toHaveBeenLastCalledWith('detail', ['index', 'detail']);

  await act(() => router.back());

  await fireEvent.press(screen.getByRole('button', { name: /^Read stack from Home$/i }));
  expect(readState).toHaveBeenLastCalledWith('index', ['index']);
});

it('delivers state events that agree with getState during each nested stack update', async () => {
  const onState = jest.fn();

  await renderRouter(
    {
      _layout: () => <Stack />,
      'orders/_layout': {
        default: () => <Stack />,
        unstable_settings: { anchor: 'index' },
      },
      'orders/index': () => <Text>Orders</Text>,
      'orders/sheet': function Sheet() {
        const navigation = useNavigation();
        useEffect(
          () =>
            navigation.addListener('state', ({ data }) => {
              const current = navigation.getState();
              onState(
                {
                  active: data.state.routes[data.state.index]?.name,
                  routes: data.state.routes.map((route) => route.name),
                },
                {
                  active: current?.routes[current.index]?.name,
                  routes: current?.routes.map((route) => route.name),
                }
              );
            }),
          [navigation]
        );
        return <Text>Sheet</Text>;
      },
      'orders/detail': () => <Text>Detail</Text>,
    },
    { initialUrl: '/orders/sheet' }
  );
  expect(screen.getByText('Sheet')).toBeVisible();
  onState.mockClear();

  await act(() => router.push('/orders/detail'));

  expect(screen.getByText('Detail')).toBeVisible();
  expect(onState.mock.calls).toEqual([
    [
      { active: 'detail', routes: ['index', 'sheet', 'detail'] },
      { active: 'detail', routes: ['index', 'sheet', 'detail'] },
    ],
  ]);

  await act(() => router.back());

  expect(screen.getByText('Sheet')).toBeVisible();
  expect(onState.mock.calls).toEqual([
    [
      { active: 'detail', routes: ['index', 'sheet', 'detail'] },
      { active: 'detail', routes: ['index', 'sheet', 'detail'] },
    ],
    [
      { active: 'sheet', routes: ['index', 'sheet'] },
      { active: 'sheet', routes: ['index', 'sheet'] },
    ],
  ]);
});

it('dispatches a reset that returns to Home and clears Back history', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
      return (
        <Button
          title="Reset to Home"
          onPress={() => {
            const state = navigation.getState();
            navigation.dispatch(
              CommonActions.reset({ ...state, index: 0, routes: state.routes.slice(0, 1) })
            );
          }}
        />
      );
    },
  });

  await act(() => router.push('/detail'));
  expect(router.canGoBack()).toBe(true);

  await fireEvent.press(screen.getByRole('button', { name: /^Reset to Home$/i }));

  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});
