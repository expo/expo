import { screen, act } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { Link } from '../link';
import {
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME,
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME,
} from '../navigationParams';
import type { ParamListBase, StackNavigationState } from '../react-navigation/native';
import type { NativeStackNavigationOptions } from '../react-navigation/native-stack';
import { renderRouter } from '../testing-library';
import { useNavigation } from '../useNavigation';

type HeaderTitleFunction = Extract<
  NativeStackNavigationOptions['headerTitle'],
  (...args: any) => any
>;

afterEach(() => {
  jest.restoreAllMocks();
});

it('can update <Screen /> options while prefetching in stack', async () => {
  const headerTitle = jest.fn(() => null);
  await renderRouter({
    _layout: () => (
      <Stack screenOptions={{ headerTitle }}>
        <Stack.Screen name="index" options={{ title: 'index' }} />
        <Stack.Screen name="second" options={{ title: 'custom-title' }} />
      </Stack>
    ),
    index: () => <Link href="/second" prefetch />,
    second: () => {
      return (
        <>
          <Stack.Screen options={{ title: 'Updated while preloaded' }} />
          <Text testID="second">Second</Text>
        </>
      );
    },
  });

  expect(headerTitle.mock.calls).toStrictEqual([
    // TODO(@ubax): find out why this is called twice on initial render
    [{ tintColor: 'rgb(0, 122, 255)', children: 'index' }],
    [{ tintColor: 'rgb(0, 122, 255)', children: 'index' }],
    [{ tintColor: 'rgb(0, 122, 255)', children: 'custom-title' }],
    [{ tintColor: 'rgb(0, 122, 255)', children: 'index' }],
    [{ tintColor: 'rgb(0, 122, 255)', children: 'Updated while preloaded' }],
  ]);

  // Check that it actually prefetched the screen
  expect(
    screen.container.queryAll((node) => node.props.title === 'Updated while preloaded')
  ).not.toHaveLength(0);

  headerTitle.mockClear();
  await act(() => router.push('/second'));

  expect(headerTitle.mock.calls).toStrictEqual([
    // Call after navigation
    [{ tintColor: 'rgb(0, 122, 255)', children: 'index' }],
    [{ tintColor: 'rgb(0, 122, 255)', children: 'Updated while preloaded' }],
    // Call from the <Stack.Screen />
    [{ tintColor: 'rgb(0, 122, 255)', children: 'index' }],
    [
      {
        tintColor: 'rgb(0, 122, 255)',
        children: 'Updated while preloaded',
      },
    ],
  ]);
});

it('ignores navigation actions dispatched while prefetching in stack', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="index">Index</Text>,
    second: function Second() {
      const navigation = useNavigation();

      useEffect(() => navigation.goBack(), [navigation]);
      return null;
    },
  });

  await act(() => router.prefetch('/second'));

  expect(warn).toHaveBeenCalledWith(expect.stringContaining("preloaded screen 'second'"));
  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('can still use <Screen /> while prefetching in tabs', async () => {
  const headerTitle = jest.fn((...args: Parameters<HeaderTitleFunction>) => null);
  await renderRouter({
    _layout: () => (
      <Tabs screenOptions={{ headerTitle }}>
        <Tabs.Screen name="index" options={{ title: 'index' }} />
        <Tabs.Screen name="second" options={{ title: 'custom-title' }} />
      </Tabs>
    ),
    index: () => <Link href="/second" prefetch />,
    second: () => {
      return (
        <>
          <Stack.Screen options={{ title: 'Should only change after focus' }} />
          <Text testID="second">Second</Text>
        </>
      );
    },
  });

  expect(headerTitle.mock.calls.map((call) => call[0].children)).toStrictEqual([
    'index',
    'index',
    'custom-title',
    'index',
    'Should only change after focus',
  ]);

  headerTitle.mockClear();
  await act(() => router.push('/second'));

  expect(headerTitle.mock.calls.map((call) => call[0].children)).toStrictEqual([
    'index',
    'Should only change after focus',
    'index',
    'Should only change after focus',
  ]);
});

it('stamps zoom transition screen ID on preloaded route', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => null,
    target: () => null,
  });

  await act(() => {
    router.prefetch({
      pathname: '/target',
      params: {
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'test-source-id',
      },
    });
  });

  const state = (screen as Awaited<ReturnType<typeof renderRouter>>).getRouterState();
  const innerState = state?.routes[0]!.state;
  if (!innerState) {
    throw new Error('Expected a stack navigator');
  }
  // The complete initial state stays typeless until this navigator dispatches an action.
  const stackState = innerState as StackNavigationState<ParamListBase>;
  const preloadedRoute = stackState.routes[stackState.index + 1]!;

  expect(preloadedRoute.name).toBe('target');
  expect(preloadedRoute.params).toHaveProperty(
    INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME,
    preloadedRoute.key
  );
});

it('does not stamp zoom transition screen ID without zoom source param', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => null,
    target: () => null,
  });

  await act(() => {
    router.prefetch('/target');
  });

  const state = (screen as Awaited<ReturnType<typeof renderRouter>>).getRouterState();
  const innerState = state?.routes[0]!.state;
  if (!innerState) {
    throw new Error('Expected a stack navigator');
  }
  // The complete initial state stays typeless until this navigator dispatches an action.
  const stackState = innerState as StackNavigationState<ParamListBase>;
  const preloadedRoute = stackState.routes[stackState.index + 1]!;

  expect(preloadedRoute.name).toBe('target');
  expect(preloadedRoute.params).not.toHaveProperty(
    INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME
  );
});

it('stamps zoom transition screen ID on preloaded route that is navigated to', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => null,
    target: () => <Text testID="target">Target</Text>,
  });

  await act(() => {
    router.prefetch({
      pathname: '/target',
      params: {
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'test-source-id',
      },
    });
  });

  // Navigate to the preloaded route (with zoom params so it goes through the NAVIGATE/PUSH stamping)
  await act(() => {
    router.push({
      pathname: '/target',
      params: {
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'test-source-id',
      },
    });
  });

  const state = (screen as Awaited<ReturnType<typeof renderRouter>>).getRouterState();
  const innerState = state?.routes[0]!.state;
  if (!innerState) {
    throw new Error('Expected a stack navigator');
  }
  const navigatedRoute = innerState.routes[innerState.routes.length - 1]!;

  expect(navigatedRoute.name).toBe('target');
  expect(navigatedRoute.params).toHaveProperty(
    INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME,
    navigatedRoute.key
  );
});
