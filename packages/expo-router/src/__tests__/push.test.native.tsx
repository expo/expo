import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router, useLocalSearchParams } from '../exports';
import Stack from '../layouts/Stack';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('keeps a numeric zero parameter in the base of a relative href', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'users/[id]/overview': function Overview() {
        const { id } = useLocalSearchParams();
        return <Text>Overview for {id}</Text>;
      },
      'users/[id]/settings': function Settings() {
        const { id } = useLocalSearchParams();
        return <Text>Settings for {id}</Text>;
      },
      '+not-found': () => <Text>Missing route</Text>,
    },
    { initialUrl: '/users/42/overview' }
  );

  await act(() => router.setParams({ id: 0 }));
  expect(screen.getByText('Overview for 0')).toBeVisible();
  await act(() => router.push('./settings'));
  expect(screen.getByText('Settings for 0')).toBeVisible();
});

it('keeps an escaped slash in a dynamic segment when pushing a relative href', async () => {
  await renderRouter(
    {
      _layout: () => <Stack />,
      'users/[id]/overview': function Overview() {
        const { id } = useLocalSearchParams();
        return <Text>Overview for {id}</Text>;
      },
      'users/[id]/settings': function Settings() {
        const { id } = useLocalSearchParams();
        return <Text>Settings for {id}</Text>;
      },
      '+not-found': () => <Text>Missing route</Text>,
    },
    { initialUrl: '/users/a%2Fb/overview' }
  );

  expect(screen.getByText('Overview for a/b')).toBeVisible();
  await act(() => router.push('./settings'));
  expect(screen.getByText('Settings for a/b')).toBeVisible();
});
