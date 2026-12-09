import { act, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { useLocalSearchParams } from '../hooks';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { renderRouter } from '../testing-library';

it('shows the replacement query when a matching screen was prepared with another query', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    details: function Details() {
      const { tab } = useLocalSearchParams();
      return <Text>Details: {tab}</Text>;
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.prefetch('/details?tab=overview'));
  expect(screen.getByText('Details: overview', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.replace('/details?tab=activity'));
  const details = screen.getByText(/^Details: /);
  expect(details).toBeVisible();

  expect(details).toHaveTextContent('Details: activity');

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps the mounted screen and clears its query when replacing with the same dynamic ID', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id, tab } = useLocalSearchParams();
      const [initialTab] = useState(tab);
      return <Text>{[id, tab ?? 'no tab', initialTab].join(' / ')}</Text>;
    },
  });

  await act(() => router.prefetch('/users/42?tab=overview'));
  expect(
    screen.getByText('42 / overview / overview', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.replace('/users/42'));
  expect(screen.getByText('42 / no tab / overview')).toBeVisible();
  expect(screen).toHavePathnameWithParams('/users/42');
});

it('applies the destination query when dismissTo replaces with a prepared screen', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    details: function Details() {
      const { tab } = useLocalSearchParams();
      return <Text>Details: {tab}</Text>;
    },
  });

  await act(() => router.push('/edit'));
  await act(() => router.prefetch('/details?tab=overview'));
  await act(() => router.dismissTo('/details?tab=activity'));
  expect(screen.getByText('Details: activity')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});
