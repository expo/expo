import { act, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { useLocalSearchParams } from '../hooks';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { renderRouter } from '../testing-library';

it('opening another dynamic path does not reuse the prepared draft of a different path', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [draft] = useState(`Draft for ${id}`);
      return (
        <Text>
          User {id}: {draft}
        </Text>
      );
    },
  });

  await act(() => router.prefetch('/users/42'));
  expect(
    screen.getByText('User 42: Draft for 42', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.push('/users/7'));

  expect(screen.getByText('User 7: Draft for 7')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('opens a fresh dynamic visit instead of promoting a prepared screen for another identity', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [originalId] = useState(id);
      return (
        <Text>
          User {id} mounted as {originalId}
        </Text>
      );
    },
  });

  await act(() => router.prefetch('/users/42'));
  expect(
    screen.getByText('User 42 mounted as 42', { includeHiddenElements: true })
  ).not.toBeVisible();

  await act(() => router.navigate('/users/7'));
  expect(screen.getByText('User 7 mounted as 7')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('does not bring a prepared dynamic child into the history of a different path', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/_layout': () => <Stack />,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
  });

  await act(() => router.prefetch('/users/42'));
  expect(screen.getByText('User 42', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.push('/users/7'));
  expect(screen.getByText('User 7')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});

it('keeps the prepared state of a nested dynamic child when the same path opens', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/_layout': () => <Stack />,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [originalId] = useState(id);
      return (
        <Text>
          User {id} mounted as {originalId}
        </Text>
      );
    },
  });

  await act(() => router.prefetch('/users/42'));
  const prepared = screen.getByText('User 42 mounted as 42', { includeHiddenElements: true });
  expect(prepared).not.toBeVisible();

  await act(() => router.push('/users/42'));

  expect(screen.getByText('User 42 mounted as 42')).toBe(prepared);
  expect(prepared).toBeVisible();
});

it('opens a fresh layout for a different static child and keeps the prepared layout', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    'users/_layout': () => <Stack />,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
    'users/settings': () => <Text>Settings</Text>,
  });

  await act(() => router.prefetch('/users/42'));
  await act(() => router.push('/users/settings'));

  expect(screen.getByText('Settings')).toBeVisible();
  expect(screen.getByText('User 42', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
});
