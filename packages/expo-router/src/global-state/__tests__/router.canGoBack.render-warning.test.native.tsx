import { act, cleanup, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router, useLocalSearchParams, useRouter } from '../../exports';
import Stack from '../../layouts/Stack';
import { renderRouter } from '../../testing-library';

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('warns once when a screen calls useRouter().canGoBack() during render', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: () => <Stack />,
      'nested/_layout': () => <Stack />,
      'nested/index': function Index() {
        useRouter().canGoBack();
        const { value } = useLocalSearchParams();
        return <Text>Nested: {value}</Text>;
      },
      'nested/detail': function Detail() {
        useRouter().canGoBack();
        return <Text>Detail</Text>;
      },
    },
    { initialUrl: '/nested?value=before' }
  );

  expect(screen.getByText('Nested: before')).toBeVisible();
  expect(warn.mock.calls).toEqual([
    [
      'router.canGoBack() was called during render, which can return a stale value. Use the useCanGoBack() hook to read it during render, or call router.canGoBack() in an effect or event handler.',
    ],
  ]);

  await act(() => router.setParams({ value: 'after' }));

  expect(screen.getByText('Nested: after')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);

  await act(() => router.push('/nested/detail'));

  expect(screen.getByText('Detail')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);
});
