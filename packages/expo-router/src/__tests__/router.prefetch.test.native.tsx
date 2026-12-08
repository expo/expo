import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('ignores a bare parent href during prefetch', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/index': () => <Text>Catalog</Text>,
    'catalog/items/current': () => <Text>Current</Text>,
  });

  await act(() => router.push('/catalog/items/current'));
  await act(() => router.prefetch('..'));
  expect(screen.getByText('Current')).toBeVisible();
  expect(screen.queryByText('Catalog', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('ignores a bare parent href with a trailing slash during prefetch', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'catalog/index': () => <Text>Catalog</Text>,
    'catalog/items/current': () => <Text>Current</Text>,
  });

  await act(() => router.push('/catalog/items/current'));
  await act(() => router.prefetch('../'));
  expect(screen.getByText('Current')).toBeVisible();
  expect(screen.queryByText('Catalog', { includeHiddenElements: true })).toBeNull();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});
