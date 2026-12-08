import { Text } from 'react-native';

import { ExpoRoot } from '../ExpoRoot';
import { router } from '../exports';
import { RoutingQueueProvider } from '../global-state/routingQueueContext';
import { Stack } from '../layouts/Stack';
import { NativeStackView } from '../react-navigation/native-stack/views/NativeStackView';
import { act, renderRouter, screen } from '../testing-library';

jest.mock('../ExpoRoot', () => {
  const actual = jest.requireActual<typeof import('../ExpoRoot')>('../ExpoRoot');
  return { ...actual, ExpoRoot: jest.fn(actual.ExpoRoot) };
});

jest.mock('../global-state/routingQueueContext', () => {
  const actual = jest.requireActual<typeof import('../global-state/routingQueueContext')>(
    '../global-state/routingQueueContext'
  );
  return { ...actual, RoutingQueueProvider: jest.fn(actual.RoutingQueueProvider) };
});

jest.mock('../react-navigation/native-stack/views/NativeStackView', () => {
  const actual = jest.requireActual<
    typeof import('../react-navigation/native-stack/views/NativeStackView')
  >('../react-navigation/native-stack/views/NativeStackView');
  return { ...actual, NativeStackView: jest.fn(actual.NativeStackView) };
});

const expoRootRender = jest.mocked(ExpoRoot);
const queueRender = jest.mocked(RoutingQueueProvider);
const stackRender = jest.mocked(NativeStackView);

it('renders the queue and stack view while keeping the app root and plain background screen stable', async () => {
  const rootLayoutRender = jest.fn();
  const indexRender = jest.fn();
  const secondRender = jest.fn();

  await renderRouter({
    _layout: function RootLayout() {
      rootLayoutRender();
      return <Stack />;
    },
    index: function Index() {
      indexRender();
      return <Text>Index</Text>;
    },
    second: function Second() {
      secondRender();
      return <Text>Second</Text>;
    },
  });

  expect(screen).toHavePathname('/');
  expect(expoRootRender).toHaveBeenCalledTimes(1);
  expect(queueRender).toHaveBeenCalledTimes(1);
  expect(stackRender).toHaveBeenCalledTimes(1);
  expect(rootLayoutRender).toHaveBeenCalledTimes(1);
  expect(indexRender).toHaveBeenCalledTimes(1);
  expect(secondRender).not.toHaveBeenCalled();

  jest.clearAllMocks();
  await act(() => router.push('/second'));

  expect(screen).toHavePathname('/second');
  expect(expoRootRender).not.toHaveBeenCalled();
  // One render when the navigation enters the queue and one when the queue drains.
  expect(queueRender).toHaveBeenCalledTimes(2);
  expect(stackRender).toHaveBeenCalledTimes(1);
  expect(rootLayoutRender).not.toHaveBeenCalled();
  expect(indexRender).not.toHaveBeenCalled();
  expect(secondRender).toHaveBeenCalledTimes(1);

  jest.clearAllMocks();
  await act(() => router.setParams({ q: '1' }));

  expect(screen).toHavePathnameWithParams('/second?q=1');
  expect(expoRootRender).not.toHaveBeenCalled();
  expect(queueRender).toHaveBeenCalledTimes(2);
  expect(stackRender).toHaveBeenCalledTimes(1);
  expect(rootLayoutRender).not.toHaveBeenCalled();
  expect(indexRender).not.toHaveBeenCalled();
  expect(secondRender).toHaveBeenCalledTimes(1);

  jest.clearAllMocks();
  await act(() => router.back());

  expect(screen).toHavePathname('/');
  expect(expoRootRender).not.toHaveBeenCalled();
  expect(queueRender).toHaveBeenCalledTimes(2);
  expect(stackRender).toHaveBeenCalledTimes(1);
  expect(rootLayoutRender).not.toHaveBeenCalled();
  expect(indexRender).not.toHaveBeenCalled();
  expect(secondRender).not.toHaveBeenCalled();
});
