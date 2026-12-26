// Match the native app so the router binds during layout.
// @ts-expect-error React Native does not ship types for this internal setup module.
import 'react-native/Libraries/Core/setUpNavigator';
import { useEffect, useLayoutEffect } from 'react';
import { Text } from 'react-native';

import { router, useLocalSearchParams } from '../exports';
import { Stack } from '../layouts/Stack';
import { act, renderRouter, screen } from '../testing-library';

jest.mock('react-native/Libraries/Core/setUpNavigator', () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  return jest.requireActual('react-native/Libraries/Core/setUpNavigator');
});

afterEach(() => {
  jest.useRealTimers();
});

it('sets params on setup and keeps Back history available during layout cleanup', async () => {
  const readBack = jest.fn<void, [boolean]>();
  const { unmount } = await renderRouter(
    {
      _layout: { unstable_settings: { anchor: 'index' }, default: () => <Stack /> },
      index: () => <Text>Home</Text>,
      detail: function Detail() {
        const { tab } = useLocalSearchParams();
        useEffect(() => {
          router.setParams({ tab: 'activity' });
        }, []);
        useLayoutEffect(
          () => () => {
            readBack(router.canGoBack());
          },
          []
        );
        return <Text>Tab: {tab}</Text>;
      },
    },
    { initialUrl: '/detail' }
  );

  expect(screen.getByText('Tab: activity')).toBeVisible();

  await unmount();

  expect(readBack.mock.calls).toEqual([[true]]);
});

it('sets params from the initial effect of a navigator mounted by a push', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'details/_layout': () => <Stack />,
    'details/index': function Details() {
      const { tab } = useLocalSearchParams();
      useEffect(() => {
        router.setParams({ tab: 'activity' });
      }, []);
      return <Text>Tab: {tab}</Text>;
    },
  });

  await act(() => router.push('/details'));

  expect(screen.getByText('Tab: activity')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/details?tab=activity');
});
