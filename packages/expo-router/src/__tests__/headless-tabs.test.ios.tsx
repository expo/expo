import { act, fireEvent, screen, userEvent } from '@testing-library/react-native';
import React, { act as reactAct } from 'react';
import { Text, View } from 'react-native';

import { unstable_useIsNavigating } from '../exports';
import { internalNavigationEvents } from '../global-state/internalNavigationEvents';
import { router } from '../imperative-api';
import { useResolvedGuard } from '../layouts/GuardContext';
import { Stack } from '../layouts/Stack';
import { Tabs as JSTabs } from '../layouts/Tabs';
import { Link, Redirect } from '../link/Link';
import { renderRouter, waitFor } from '../testing-library';
import { TabList, TabSlot, TabTrigger, Tabs } from '../ui';

afterEach(() => {
  router.setTransitionMode('preload-only');
  jest.useRealTimers();
});

function createDeferred() {
  let resolve!: (value: string) => void;
  const promise = new Promise<string>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

it('keeps the current tab visible while a queued tab switch suspends', async () => {
  const deferred = createDeferred();

  function Layout() {
    const isNavigating = unstable_useIsNavigating();
    return (
      <>
        <Text testID="is-navigating">{String(isNavigating)}</Text>
        <Tabs>
          <TabList>
            <TabTrigger name="index" href="/" testID="goto-index" />
            <TabTrigger name="slow" href="/slow" testID="goto-slow" />
          </TabList>
          <TabSlot />
        </Tabs>
      </>
    );
  }

  function SlowScreen() {
    return <Text testID="slow">{React.use(deferred.promise)}</Text>;
  }

  await renderRouter({
    _layout: Layout,
    index: () => <Text testID="index">Index</Text>,
    slow: {
      default: SlowScreen,
      SuspenseFallback: () => <Text testID="fallback">Fallback</Text>,
    },
  });

  await act(() => router.setTransitionMode('always'));

  const navigationAct = reactAct(() => {
    screen.getByTestId('goto-slow').props.onClick();
  });

  expect(screen.getByTestId('is-navigating')).toHaveTextContent('true');
  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen.queryByTestId('fallback')).toBeNull();

  deferred.resolve('Slow');
  await navigationAct;

  await waitFor(() => expect(screen.getByTestId('is-navigating')).toHaveTextContent('false'));
  expect(screen.getByTestId('slow')).toBeVisible();
});

it('redirects router.push from a filesystem route without a trigger', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="index" testID="goto-index" href="/" />
          <TabTrigger name="visible" testID="goto-visible" href="/visible" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text testID="index">Index</Text>,
    visible: () => <Text testID="visible">Visible</Text>,
    hidden: () => <Text testID="hidden">Hidden</Text>,
  });

  await act(() => router.push('/hidden'));
  expect(screen).toHavePathname('/');
  expect(screen.queryByTestId('hidden')).toBeNull();
  expect(screen.getByTestId('goto-index')).toHaveProp('isFocused', true);
});

it('removes a redirected filesystem route from tab history', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs options={{ backBehavior: 'history' }}>
        <TabList>
          <TabTrigger name="index" href="/" />
          <TabTrigger name="visible" testID="goto-visible" href="/visible" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => null,
    visible: () => null,
    hidden: () => null,
  });

  await fireEvent.press(screen.getByTestId('goto-visible'));
  await act(() => router.push('/hidden'));
  expect(screen).toHavePathname('/');

  await act(() => router.back());
  expect(screen).toHavePathname('/visible');
});

it('redirects a Link from a filesystem route without a trigger', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="index" href="/" />
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Link testID="hidden-link" href="/hidden" />,
    hidden: () => <Text testID="hidden">Hidden</Text>,
  });

  await fireEvent.press(screen.getByTestId('hidden-link'));
  expect(screen).toHavePathname('/');
  expect(screen.queryByTestId('hidden')).toBeNull();
});

it('dispatches only one action when re-tapping active tab with nested stack', async () => {
  const dispatchedActions: string[] = [];

  await renderRouter({
    _layout: () => (
      <Tabs>
        <TabList>
          <TabTrigger name="index" testID="goto-index" href="/">
            <Text>Index</Text>
          </TabTrigger>
          <TabTrigger name="movies" testID="goto-movies" href="/movies">
            <Text>Movies</Text>
          </TabTrigger>
        </TabList>
        <TabSlot />
      </Tabs>
    ),
    index: () => <Text testID="index">Index</Text>,
    'movies/_layout': () => <Stack />,
    'movies/index': () => <Text testID="movies-index">Movies Index</Text>,
    'movies/nested/_layout': () => <Stack />,
    'movies/nested/index': () => <Text testID="movies-nested">Movies Nested</Text>,
    'movies/nested/details': () => (
      <Text testID="movies-nested-details">Movies Nested Details</Text>
    ),
  });

  expect(screen.getByTestId('index')).toBeVisible();

  // Navigate to movies tab
  await userEvent.press(screen.getByTestId('goto-movies'));
  expect(screen.getByTestId('movies-index')).toBeVisible();

  // Navigate deep into nested stacks
  await act(() => router.push('/movies/nested'));
  expect(screen.getByTestId('movies-nested')).toBeVisible();

  await act(() => router.push('/movies/nested/details'));
  expect(screen.getByTestId('movies-nested-details')).toBeVisible();

  // Set up listener to track dispatched actions before re-tapping
  const unsubscribe = internalNavigationEvents.addListener('actionDispatched', (event) =>
    dispatchedActions.push(event.actionType)
  );

  // Re-tap the movies tab
  await userEvent.press(screen.getByTestId('goto-movies'));

  // Wait for navigation to complete
  await waitFor(() => expect(screen.getByTestId('movies-index')).toBeVisible());

  unsubscribe();

  expect(dispatchedActions).toHaveLength(1);

  expect(dispatchedActions[0]).toBe('POP_TO_TOP');
});

it('JSTabs dispatches only one action when re-tapping active tab with nested stack', async () => {
  const dispatchedActions: string[] = [];

  await renderRouter({
    _layout: () => (
      <JSTabs>
        <JSTabs.Screen name="index" />
        <JSTabs.Screen name="movies" />
      </JSTabs>
    ),
    index: () => <Text testID="index">Index</Text>,
    'movies/_layout': () => <Stack />,
    'movies/index': () => <Text testID="movies-index">Movies Index</Text>,
    'movies/nested/_layout': () => <Stack />,
    'movies/nested/index': () => <Text testID="movies-nested">Movies Nested</Text>,
    'movies/nested/details': () => (
      <Text testID="movies-nested-details">Movies Nested Details</Text>
    ),
  });

  expect(screen.getByTestId('index')).toBeVisible();

  // Navigate to movies tab
  await userEvent.press(screen.getByLabelText('movies, tab, 2 of 2'));
  expect(screen.getByTestId('movies-index')).toBeVisible();

  // Navigate deep into nested stacks
  await act(() => router.push('/movies/nested'));
  expect(screen.getByTestId('movies-nested')).toBeVisible();

  await act(() => router.push('/movies/nested/details'));
  expect(screen.getByTestId('movies-nested-details')).toBeVisible();

  // Set up listener to track dispatched actions before re-tapping
  const unsubscribe = internalNavigationEvents.addListener('actionDispatched', (event) =>
    dispatchedActions.push(event.actionType)
  );

  // Re-tap the movies tab
  await userEvent.press(screen.getByLabelText('movies, tab, 2 of 2'));

  // Wait for navigation to complete
  await waitFor(() => expect(screen.getByTestId('movies-index')).toBeVisible());

  unsubscribe();

  expect(dispatchedActions).toHaveLength(1);

  expect(dispatchedActions[0]).toBe('POP_TO_TOP');
});

it('redirects to index when rendering a <Redirect/> inside a tab route', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="index" href="/" testID="goto-index">
              <Text>Index</Text>
            </TabTrigger>
            <TabTrigger name="redirect" href="/redirect" testID="goto-redirect">
              <Text>Redirect</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      index: () => <Text testID="index">Index</Text>,
      redirect: () => <Redirect href="/" />,
    },
    { initialUrl: '/redirect' }
  );

  expect(screen.getByTestId('index')).toBeVisible();
  expect(screen).toHaveSegments([]);
});

it('Link with replace works in headless tabs', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <TabList>
            <TabTrigger name="index" href="/" testID="goto-index">
              <Text>Index</Text>
            </TabTrigger>
            <TabTrigger name="link" href="/link" testID="goto-link">
              <Text>Link</Text>
            </TabTrigger>
          </TabList>
          <TabSlot />
        </Tabs>
      ),
      index: () => <Text testID="index">Index</Text>,
      link: () => (
        <View>
          <Link testID="replace-link" href="/" replace />
        </View>
      ),
    },
    { initialUrl: '/link' }
  );

  expect(screen.queryByTestId('index')).toBeNull();

  await userEvent.press(screen.getByTestId('replace-link'));

  await waitFor(() => expect(screen.getByTestId('index')).toBeVisible());
  // replace should not leave a back entry
  expect(router.canGoBack()).toBe(false);
});

it('does not use a parent guard redirect for a tab with the same route name', async () => {
  let inheritedGuardRedirect: ReturnType<typeof useResolvedGuard>;
  function TabsLayout() {
    inheritedGuardRedirect = useResolvedGuard({ routeName: 'settings' });
    return (
      <Tabs>
        <TabList>
          <TabTrigger name="index" href="/" testID="goto-index" />
        </TabList>
        <TabSlot />
      </Tabs>
    );
  }

  await renderRouter({
    _layout: {
      unstable_settings: { initialRouteName: '(tabs)' },
      default: () => (
        <Stack>
          <Stack.Screen name="(tabs)" />
          <Stack.Protected guard={false} redirectTo="/login">
            <Stack.Screen name="settings" />
          </Stack.Protected>
        </Stack>
      ),
    },
    '(tabs)/_layout': {
      unstable_settings: { initialRouteName: 'index' },
      default: TabsLayout,
    },
    '(tabs)/index': () => <Text testID="tabs-index">Index</Text>,
    '(tabs)/settings': () => <Text testID="tabs-settings">Settings</Text>,
    settings: () => <Text testID="root-settings">Settings</Text>,
    '(auth)/_layout': () => <Stack />,
    '(auth)/login': () => <Text testID="login">Login</Text>,
  });

  expect(inheritedGuardRedirect).toEqual({ type: 'redirect', href: '/login' });
  await act(() => router.push('/(tabs)/settings'));

  expect(screen).toHavePathname('/');
  expect(screen.getByTestId('tabs-index')).toBeVisible();
  expect(screen.queryByTestId('login')).toBeNull();
});

it('keeps the focused tab when an inherited trigger to a blocked route is pressed', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await renderRouter(
      {
        _layout: () => (
          <Tabs>
            <TabList>
              <TabTrigger name="a" href="/a/b/private" />
            </TabList>
            <TabSlot />
          </Tabs>
        ),
        'a/_layout': () => (
          <Tabs>
            <TabList>
              <TabTrigger name="index" href="/a" />
              <TabTrigger name="b" href="/a/b" />
            </TabList>
            <TabTrigger name="a" testID="inherited-private-trigger" />
            <TabSlot />
          </Tabs>
        ),
        'a/index': () => <Text testID="a-index">A</Text>,
        'a/b/_layout': () => (
          <Stack>
            <Stack.Screen name="index" />
            <Stack.Protected guard={false}>
              <Stack.Screen name="private" />
            </Stack.Protected>
          </Stack>
        ),
        'a/b/index': () => <Text testID="b-index">B</Text>,
        'a/b/private': () => <Text testID="private">Private</Text>,
      },
      { initialUrl: '/a/b' }
    );

    await act(() => router.navigate('/a'));
    await fireEvent.press(screen.getByTestId('inherited-private-trigger'));

    expect(screen.getByTestId('a-index')).toBeVisible();
    expect(screen).toHavePathname('/a');
    expect(warn).toHaveBeenCalledWith(
      'Expo Router did not navigate to "/a/b/private" because a `Protected` guard blocks the route and no `redirectTo` leads to a route that is not protected. ' +
        'Set `redirectTo` on the guard to a route that is not protected, or do not navigate to the route while the guard fails.'
    );
  } finally {
    warn.mockRestore();
  }
});
