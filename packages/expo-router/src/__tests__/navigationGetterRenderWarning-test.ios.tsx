import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router, useLocalSearchParams } from '../exports';
import Stack from '../layouts/Stack';
import { renderRouter } from '../testing-library';
import { useNavigation } from '../useNavigation';

afterEach(() => {
  jest.restoreAllMocks();
});

test('warns once when a screen calls the router singleton canGoBack() during render', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Home</Text>,
    detail: function Detail() {
      router.canGoBack();
      const { value } = useLocalSearchParams();
      return <Text>Detail: {value}</Text>;
    },
  });
  expect(screen.getByText('Home')).toBeVisible();

  await act(() => router.push('/detail?value=before'));
  expect(screen.getByText('Detail: before')).toBeVisible();
  expect(warn.mock.calls).toEqual([
    [
      'router.canGoBack() was called during render, which can return a stale value. Use the useCanGoBack() hook to read it during render, or call router.canGoBack() in an effect or event handler.',
    ],
  ]);

  await act(() => router.setParams({ value: 'after' }));

  expect(screen.getByText('Detail: after')).toBeVisible();
  expect(warn).toHaveBeenCalledTimes(1);
});

test('warns once when navigation.canGoBack() is called during render', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter(
    {
      _layout: () => <Stack />,
      'nested/_layout': () => <Stack />,
      'nested/index': function Index() {
        useNavigation().canGoBack();
        return null;
      },
    },
    { initialUrl: '/nested' }
  );
  // Re-render the screen to check that the warning is not repeated.
  await act(() => router.setParams({ value: '1' }));

  // The nested navigator's `canGoBack()` calls the parent navigator's `canGoBack()` internally.
  expect(warn.mock.calls).toEqual([
    [
      'navigation.canGoBack() was called during render, which can return a stale value. Use the useCanGoBack() hook to read it for the focused screen during render, or call navigation.canGoBack() in an effect or event handler.',
    ],
  ]);
});

test('warns once when navigation.getState() is called during render', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      useNavigation().getState();
      return null;
    },
  });
  // Re-render the screen to check that the warning is not repeated.
  await act(() => router.setParams({ value: '1' }));

  expect(warn.mock.calls).toEqual([
    [
      'navigation.getState() was called during render, which can return a stale value. Use the useNavigationState() hook to read it during render, or call navigation.getState() in an effect or event handler.',
    ],
  ]);
});
