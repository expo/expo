import { act, fireEvent, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Button, Text } from 'react-native';

import { useRouter } from '../hooks';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { Link } from '../link';
import { HrefPreview } from '../link/preview/HrefPreview';
import {
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME,
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME,
} from '../navigationParams';
import type { NativeStackNavigationOptions } from '../react-navigation/native-stack';
import { renderRouter } from '../testing-library';
import { useNavigation } from '../useNavigation';

type HeaderTitleFunction = Extract<
  NativeStackNavigationOptions['headerTitle'],
  (...args: any) => any
>;

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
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

it('stamps the zoom transition screen ID on the preloaded and active route', async () => {
  const result = await renderRouter({
    _layout: () => <Stack />,
    index: () => null,
    target: () => <Text testID="target">Target</Text>,
  });
  const href = {
    pathname: '/target',
    params: {
      [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'test-source-id',
    },
  } as const;

  await act(() => router.prefetch(href));

  const preloadedStack = result.getRouterState()?.routes[0]?.state;
  expect(preloadedStack?.index).toBe(0);
  const preloadedRoute = preloadedStack?.routes[1];
  expect(preloadedRoute?.name).toBe('target');
  expect(preloadedRoute?.params).toHaveProperty(
    INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME,
    preloadedRoute?.key
  );

  await act(() => router.push(href));

  const activeStack = result.getRouterState()?.routes[0]?.state;
  expect(activeStack?.index).toBe(1);
  const activeRoute = activeStack?.routes[1];
  expect(activeRoute?.name).toBe('target');
  expect(activeRoute?.params).toHaveProperty(
    INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME,
    activeRoute?.key
  );
});

it('does not stamp zoom transition screen ID without zoom source param', async () => {
  const result = await renderRouter({
    _layout: () => <Stack />,
    index: () => null,
    target: () => null,
  });

  await act(() => router.prefetch('/target'));

  const stack = result.getRouterState()?.routes[0]?.state;
  expect(stack?.index).toBe(0);
  const preloadedRoute = stack?.routes[1];
  expect(preloadedRoute?.name).toBe('target');
  expect(preloadedRoute?.params).not.toHaveProperty(
    INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME
  );
});

it('warns without preparing a screen when useRouter prefetch is called in a preview', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const router = useRouter();
      return (
        <>
          <Text>Home</Text>
          <HrefPreview href="/preview" />
          <Button title="Prepare from Home" onPress={() => router.prefetch('/details')} />
        </>
      );
    },
    preview: function Preview() {
      const router = useRouter();
      return <Button title="Prepare from preview" onPress={() => router.prefetch('/details')} />;
    },
    details: () => <Text>Details</Text>,
  });

  await fireEvent.press(screen.getByText('Prepare from preview'));

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.queryByText('Details', { includeHiddenElements: true })).toBeNull();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    "router.prefetch should not be used in a previewed screen. To fix this issue, wrap navigation calls with 'if (!isPreview) { ... }'."
  );

  await fireEvent.press(screen.getByText('Prepare from Home'));
  expect(screen.getByText('Home')).toBeVisible();
  expect(screen.getByText('Details', { includeHiddenElements: true })).not.toBeVisible();
});
