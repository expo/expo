import { act, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { useRouter } from '../hooks/useRouter';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { Tabs } from '../layouts/Tabs';
import { renderRouter } from '../testing-library';

it('drops hook prefetches inside a preloaded stack screen until it opens', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'prepared/_layout': () => (
      <Tabs>
        <Tabs.Screen name="index" />
      </Tabs>
    ),
    'prepared/index': function Prepared() {
      const router = useRouter();

      useEffect(() => {
        router.prefetch('/mount-only');
        // Use the router from the initial render to verify this call is dropped.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      useEffect(() => {
        router.prefetch('/on-router-change');
      }, [router]);

      return <Text>Prepared</Text>;
    },
    'mount-only': () => <Text>Mount only</Text>,
    'on-router-change': () => <Text>On router change</Text>,
  });

  await act(() => router.prefetch('/prepared'));

  expect(screen.getByText('Prepared', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Mount only', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('On router change', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/prepared'));

  expect(screen.getByText('Prepared')).toBeVisible();
  expect(screen.queryByText('Mount only', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('On router change', { includeHiddenElements: true })).not.toBeVisible();
});

it('drops hook prefetches inside a preloaded tab screen until it opens', async () => {
  await renderRouter({
    _layout: () => (
      <Tabs>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="prepared" />
        <Tabs.Screen name="mount-only" />
        <Tabs.Screen name="on-router-change" />
      </Tabs>
    ),
    index: () => <Text>Home</Text>,
    prepared: function Prepared() {
      const router = useRouter();

      useEffect(() => {
        router.prefetch('/mount-only');
        // Use the router from the initial render to verify this call is dropped.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      useEffect(() => {
        router.prefetch('/on-router-change');
      }, [router]);

      return <Text>Prepared</Text>;
    },
    'mount-only': () => <Text>Mount only</Text>,
    'on-router-change': () => <Text>On router change</Text>,
  });

  await act(() => router.prefetch('/prepared'));

  expect(screen.getByText('Prepared', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByText('Mount only', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByText('On router change', { includeHiddenElements: true })).toBeNull();

  await act(() => router.push('/prepared'));

  expect(screen.getByText('Prepared')).toBeVisible();
  expect(screen.queryByText('Mount only', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByText('On router change', { includeHiddenElements: true })).not.toBeVisible();
});
