/** @jest-environment jsdom */

import { act, cleanup, waitFor } from '@testing-library/react-native';
import { createElement } from 'react';

import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { renderRouter, screen } from '../testing-library';

// Testing Library's visibility matcher needs React Native Web's StyleSheet.
jest.mock('react-native', () => jest.requireActual('react-native-web'));

afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});

it('replaces the browser entry when Back leaves a pushed tab for the first tab', async () => {
  const pushState = jest.spyOn(window.history, 'pushState');
  const replaceState = jest.spyOn(window.history, 'replaceState');
  const go = jest.spyOn(window.history, 'go');
  const result = await renderRouter({
    index: () => null,
    'tabs/_layout': () => (
      <Tabs
        backBehavior="firstRoute"
        screenOptions={{ headerShown: false, tabBarButton: () => null }}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="second" />
      </Tabs>
    ),
    'tabs/index': () => null,
    'tabs/second': () => null,
  });

  try {
    await act(() => router.push('/tabs/second'));
    await act(async () => {
      router.back();
      await jest.runAllTimersAsync();
    });

    expect(screen).toHavePathname('/tabs');
    expect(pushState.mock.calls.map(([, , path]) => path)).toEqual(['/tabs/second']);
    expect(go).not.toHaveBeenCalled();
    // The tabs write their back history once after mounting, which refreshes the current entry.
    expect(replaceState.mock.calls.map(([, , path]) => path)).toEqual([
      '/',
      '/tabs/second',
      '/tabs',
    ]);
  } finally {
    await result.unmount();
    jest.useRealTimers();
    pushState.mockRestore();
    replaceState.mockRestore();
    go.mockRestore();
  }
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

it('keeps the previous browser visit when going back to an unvisited first tab', async () => {
  window.history.replaceState(null, '', '/');
  await renderRouter({
    _layout: () => <Stack screenOptions={{ headerShown: false }} />,
    index: () => createElement('Text', null, 'Home'),
    library: () => createElement('Text', null, 'Library'),
    'workspace/_layout': {
      unstable_settings: { anchor: 'feed' },
      default: () => (
        <Tabs
          backBehavior="initialRoute"
          screenOptions={{ headerShown: false, tabBarButton: () => null }}>
          <Tabs.Screen name="feed" />
          <Tabs.Screen name="settings" />
          <Tabs.Screen name="other" />
        </Tabs>
      ),
    },
    'workspace/feed': () => createElement('Text', null, 'Workspace feed'),
    'workspace/settings': () => createElement('Text', null, 'Workspace settings'),
    'workspace/other': () => createElement('Text', null, 'Other tab'),
  });
  jest.useRealTimers();

  await act(() => router.push('/library'));
  await act(() => router.push('/workspace/settings', { withAnchor: true }));
  expect(window.location.pathname).toBe('/workspace/settings');
  await act(() => router.navigate('/workspace/other'));
  expect(window.location.pathname).toBe('/workspace/other');

  await act(() => router.back());
  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/workspace/feed');
      expect(screen.getByText('Workspace feed')).toBeVisible();
    },
    { timeout: 4000 }
  );
  await act(() => window.history.back());
  await waitFor(
    () => {
      expect(window.location.pathname).toBe('/library');
      expect(screen.getByText('Library')).toBeVisible();
    },
    { timeout: 4000 }
  );
});
