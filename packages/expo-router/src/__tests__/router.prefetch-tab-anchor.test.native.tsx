import { act, fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { renderRouter } from '../testing-library';

it('opens prefetched details as the first screen of the tab', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="search" options={{ tabBarAccessibilityLabel: 'Search tab button' }} />
      </Tabs>
    ),
    '(tabs)/index': () => <Text>Home tab</Text>,
    '(tabs)/search/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    '(tabs)/search/index': () => <Text>Search index</Text>,
    '(tabs)/search/details': () => <Text>Search details</Text>,
  });

  await act(() => router.prefetch('/search/details'));

  expect(screen.getByText('Home tab')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Search tab button'));
  expect(screen.getByText('Search details')).toBeVisible();
  expect(screen).toHavePathname('/search/details');

  await act(() => router.back());
  expect(screen.getByText('Home tab')).toBeVisible();
  expect(screen).toHavePathname('/');
});

it('keeps the anchor below prefetched details when withAnchor is set', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    '(tabs)/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="search" options={{ tabBarAccessibilityLabel: 'Search tab button' }} />
      </Tabs>
    ),
    '(tabs)/index': () => <Text>Home tab</Text>,
    '(tabs)/search/_layout': { default: () => <Stack />, unstable_settings: { anchor: 'index' } },
    '(tabs)/search/index': () => <Text>Search index</Text>,
    '(tabs)/search/details': () => <Text>Search details</Text>,
  });

  await act(() => router.prefetch('/search/details', { withAnchor: true }));

  expect(screen.getByText('Home tab')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Search tab button'));
  expect(screen.getByText('Search details')).toBeVisible();
  expect(screen).toHavePathname('/search/details');

  await act(() => router.back());
  expect(screen.getByText('Search index')).toBeVisible();
  expect(screen).toHavePathname('/search');
});
