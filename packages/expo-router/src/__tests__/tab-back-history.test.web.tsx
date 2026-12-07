/** @jest-environment jsdom */

import { act } from '@testing-library/react-native';

import { router } from '../imperative-api';
import Tabs from '../layouts/Tabs';
import { renderRouter, screen } from '../testing-library';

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
