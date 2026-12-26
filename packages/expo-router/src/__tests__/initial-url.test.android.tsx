import { act, screen } from '@testing-library/react-native';
import { Linking, Text } from 'react-native';

import Stack from '../layouts/Stack';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('opens the linked route when the initial URL takes a second to arrive', async () => {
  jest
    .spyOn(Linking, 'getInitialURL')
    .mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve('yourscheme://linked'), 1000))
    );

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      linked: () => <Text>Linked</Text>,
    },
    { initialUrl: null }
  );
  await act(() => jest.advanceTimersByTimeAsync(1000));

  expect(screen.getByText('Linked')).toBeVisible();
  expect(screen).toHavePathname('/linked');
});

it('opens the home route when the app starts without a URL', async () => {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);

  await renderRouter(
    {
      _layout: () => <Stack />,
      index: () => <Text>Home</Text>,
      linked: () => <Text>Linked</Text>,
    },
    { initialUrl: null }
  );

  expect(screen.getByText('Home')).toBeVisible();
  expect(screen).toHavePathname('/');
});
