import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ExpoRoot } from '../ExpoRoot';
import { useLocalSearchParams } from '../hooks';
import { router } from '../imperative-api';
import Stack from '../layouts/Stack';
import { getMockContext, renderRouter } from '../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
});

// An Android Activity relaunch mounts the new root before it unmounts the old root.

it('router.push navigates in the new root after the old root unmounts', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const oldRoot = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="index" />,
    second: () => <Text testID="second" />,
  });
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="index" />,
    second: () => <Text testID="second" />,
  });
  await oldRoot.unmount();

  await act(() => router.push('/second'));

  expect(screen.getByTestId('second')).toBeVisible();
});

it('router.canGoBack reads the new root after the old root unmounts', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const oldRoot = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="index" />,
  });
  await renderRouter(
    {
      _layout: {
        unstable_settings: { initialRouteName: 'index' },
        default: () => <Stack />,
      },
      index: () => <Text testID="index" />,
      second: () => <Text testID="second" />,
    },
    { initialUrl: '/second' }
  );
  await oldRoot.unmount();

  expect(router.canGoBack()).toBe(true);
});

it('router.setParams updates the new root when the old root rerenders and unmounts', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const context = getMockContext({
    _layout: () => <Stack />,
    index: () => <Text testID="index" />,
  });
  const oldRoot = await render(<ExpoRoot context={context} location="/" />);
  await renderRouter({
    _layout: () => <Stack />,
    index: function Index() {
      const { q } = useLocalSearchParams();
      return <Text testID="index">{q}</Text>;
    },
  });

  await oldRoot.rerender(<ExpoRoot context={context} location="/" />);
  await act(() => router.setParams({ q: 'active' }));
  expect(screen.getByTestId('index')).toHaveTextContent('active');

  await oldRoot.unmount();

  await act(() => router.setParams({ q: 'new' }));

  expect(screen.getByTestId('index')).toHaveTextContent('new');
});

it('keeps router actions bound to the new root when the old root finishes linking late', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const initialUrl = Promise.withResolvers<string>();
  const oldRoot = await renderRouter({
    '+native-intent': { redirectSystemPath: () => initialUrl.promise },
    _layout: () => <Stack />,
    index: () => <Text testID="old-index" />,
  });
  expect(oldRoot.queryByTestId('old-index')).toBeNull();

  const newRoot = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="index" />,
    second: function Second() {
      const { q } = useLocalSearchParams();
      return <Text testID="second">{q}</Text>;
    },
  });

  await act(async () => initialUrl.resolve('/'));
  expect(oldRoot.getByTestId('old-index')).toBeVisible();

  await act(() => router.push('/second'));
  expect(newRoot.getByTestId('second')).toBeVisible();

  await oldRoot.unmount();
  await act(() => router.setParams({ q: 'new' }));

  expect(newRoot.getByTestId('second')).toHaveTextContent('new');

  const pendingRoot = await renderRouter({
    '+native-intent': { redirectSystemPath: () => new Promise<string>(() => {}) },
    _layout: () => <Stack />,
    index: () => <Text testID="pending-index" />,
  });
  expect(pendingRoot.queryByTestId('pending-index')).toBeNull();

  await act(() => router.setParams({ q: 'still active' }));

  expect(newRoot.getByTestId('second')).toHaveTextContent('still active');
});

it('binds router actions when a pending root finishes linking after the active root unmounts', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const initialUrl = Promise.withResolvers<string>();
  const pendingRoot = await renderRouter({
    '+native-intent': { redirectSystemPath: () => initialUrl.promise },
    _layout: () => <Stack />,
    index: () => <Text testID="index" />,
    second: function Second() {
      const { q } = useLocalSearchParams();
      return <Text testID="second">{q}</Text>;
    },
  });
  expect(pendingRoot.queryByTestId('index')).toBeNull();

  const activeRoot = await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="index" />,
  });
  await activeRoot.unmount();
  await act(async () => initialUrl.resolve('/'));

  await act(() => router.push('/second'));
  await act(() => router.setParams({ q: 'ready' }));

  expect(pendingRoot.getByTestId('second')).toHaveTextContent('ready');
});

it('warns in development when a second root mounts', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const error = jest.spyOn(console, 'error');
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="index" />,
  });
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="index" />,
  });

  expect(warn).toHaveBeenCalledTimes(2);
  // The router bridge uses a layout effect, so its warning comes before the linking warning.
  expect(warn).toHaveBeenNthCalledWith(
    1,
    'Your app mounted a second time while the first instance was still running. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  expect(warn).toHaveBeenNthCalledWith(
    2,
    'Your app mounted a second time while the first instance was still handling deep links. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
  );
  expect(error).not.toHaveBeenCalled();
});
