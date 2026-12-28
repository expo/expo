import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useLocalSearchParams } from '../hooks';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { usePreventRemove } from '../react-navigation/native';
import { renderRouter } from '../testing-library';

it('removes every earlier visit matching the replacement href when dangerouslySingular is true', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    'users/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text>User {id}</Text>;
    },
  });

  await act(() => router.push('/users/42'));
  await act(() => router.push('/users/7'));
  await act(() => router.push('/users/42'));
  await act(() => router.push('/edit'));
  await act(() => router.replace('/users/42', { dangerouslySingular: true }));
  expect(screen.getByText('User 42')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText(/^User /)).toHaveTextContent('User 7');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('removes earlier visits that share the replacement custom singular key', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    edit: () => <Text>Edit</Text>,
    'card/[id]': function Card() {
      const { id, group } = useLocalSearchParams();
      return (
        <Text>
          Card {id} in group {group}
        </Text>
      );
    },
  });

  await act(() => router.push('/card/6?group=x'));
  await act(() => router.push('/card/7?group=y'));
  await act(() => router.push('/card/8?group=x'));
  await act(() => router.push('/edit'));
  await act(() =>
    router.replace('/card/9?group=x', {
      dangerouslySingular: (_name, params) => String(params.group),
    })
  );
  expect(screen.getByText('Card 9 in group x')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText(/^Card /)).toHaveTextContent('Card 7 in group y');
  await act(() => router.back());
  expect(screen.getByText('Home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the stack intact when an earlier matching visit prevents removal', async () => {
  const preventRemoval = jest.fn();
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      usePreventRemove(true, preventRemoval);
      return <Text>Detail</Text>;
    },
    edit: () => <Text>Edit</Text>,
  });

  await act(() => router.push('/detail'));
  await act(() => router.push('/edit'));
  await act(() => router.replace('/detail', { dangerouslySingular: true }));

  expect(preventRemoval).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Edit')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Detail')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
});
