/** @jest-environment jsdom */

import { act, cleanup, screen, waitFor } from '@testing-library/react-native';
import { createElement } from 'react';

import { router } from '../exports';
import Tabs from '../layouts/Tabs';
import { renderRouter } from '../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('replaces the browser entry when Back leaves a pushed tab for the first tab', async () => {
  window.history.replaceState(null, '', '/');
  const pushState = jest.spyOn(window.history, 'pushState');
  const replaceState = jest.spyOn(window.history, 'replaceState');
  const go = jest.spyOn(window.history, 'go');
  await renderRouter({
    index: () => createElement('Text', null, 'Home'),
    'tabs/_layout': () => (
      <Tabs
        backBehavior="firstRoute"
        screenOptions={{ headerShown: false, tabBarButton: () => null }}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="second" />
      </Tabs>
    ),
    'tabs/index': () => createElement('Text', null, 'First tab'),
    'tabs/second': () => createElement('Text', null, 'Second tab'),
  });
  // jsdom schedules history traversal on real timers.
  jest.useRealTimers();

  await act(() => router.push('/tabs/second'));
  expect(screen.getByText('Second tab')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('First tab')).toBeVisible();
  expect(window.location.pathname).toBe('/tabs');
  expect(pushState.mock.calls.map(([, , path]) => path)).toEqual(['/tabs/second']);
  expect(go).not.toHaveBeenCalled();
  // The tabs write their back history once after mounting, which refreshes the current entry.
  expect(replaceState.mock.calls.map(([, , path]) => path)).toEqual(['/', '/tabs/second', '/tabs']);

  await act(() => router.back());
  await waitFor(() => {
    expect(screen.getByText('Home')).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });
  expect(go.mock.calls).toEqual([[-1]]);

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(screen.getByText('First tab')).toBeVisible();
    expect(window.location.pathname).toBe('/tabs');
  });
});

it('moves to the earlier matching browser entry when tab history drops a repeated visit', async () => {
  window.history.replaceState(null, '', '/');
  const go = jest.spyOn(window.history, 'go');
  await renderRouter({
    _layout: () => (
      <Tabs backBehavior="history" screenOptions={{ headerShown: false, tabBarButton: () => null }}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="b" />
        <Tabs.Screen name="c" />
      </Tabs>
    ),
    index: () => createElement('Text', null, 'Tab A'),
    b: () => createElement('Text', null, 'Tab B'),
    c: () => createElement('Text', null, 'Tab C'),
  });
  jest.useRealTimers();

  await act(() => router.navigate('/b'));
  await act(() => router.navigate('/c'));
  await act(() => router.navigate('/b'));
  expect(screen.getByText('Tab B')).toBeVisible();

  await act(() => router.back());
  await waitFor(() => {
    expect(screen.getByText('Tab C')).toBeVisible();
    expect(window.location.pathname).toBe('/c');
  });
  expect(go.mock.calls).toEqual([[-1]]);

  await act(() => router.back());
  await waitFor(() => {
    expect(screen.getByText('Tab A')).toBeVisible();
    expect(window.location.pathname).toBe('/');
  });
  // Tab history drops the first B visit, but the browser still has that entry between A and C.
  expect(go.mock.calls).toEqual([[-1], [-2]]);

  await act(() => window.history.forward());
  await waitFor(() => {
    expect(screen.getByText('Tab B')).toBeVisible();
    expect(window.location.pathname).toBe('/b');
  });
});

it('pushes a browser entry when dismissTo revisits a tab', async () => {
  const pushState = jest.spyOn(window.history, 'pushState');
  const result = await renderRouter(
    {
      _layout: () => (
        <Tabs
          backBehavior="history"
          screenOptions={{ headerShown: false, tabBarButton: () => null }}>
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      a: () => null,
      b: () => null,
    },
    { initialUrl: '/a' }
  );

  try {
    await act(() => router.navigate('/b'));
    await act(() => router.dismissTo('/a'));

    expect(screen).toHavePathname('/a');
    expect(pushState.mock.calls.map(([, , path]) => path)).toEqual(['/b', '/a']);
  } finally {
    await result.unmount();
    jest.useRealTimers();
    pushState.mockRestore();
  }
});
