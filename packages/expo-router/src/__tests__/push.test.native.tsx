import { act, fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { router, useLocalSearchParams } from '../exports';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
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

it('creates a new index visit in an inactive tab stack', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="alpha" />
          <Tabs.Screen name="beta" />
        </Tabs>
      ),
      'alpha/_layout': () => <Stack />,
      'alpha/index': function Alpha() {
        const [label, setLabel] = useState('Alpha');
        return (
          <Button
            accessibilityLabel={label}
            title={label}
            onPress={() => setLabel('Alpha draft')}
          />
        );
      },
      beta: () => <Text>Beta</Text>,
    },
    { initialUrl: '/alpha' }
  );

  await fireEvent.press(screen.getByLabelText('Alpha'));
  await act(() => router.push('/beta'));
  await act(() => router.push('/alpha'));
  expect(screen.getByLabelText('Alpha')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByLabelText('Alpha draft')).toBeVisible();
});

it('applies the singular identity to a push into an inactive tab stack', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="alpha" />
          <Tabs.Screen name="beta" />
        </Tabs>
      ),
      'alpha/_layout': () => <Stack />,
      'alpha/(users)/_layout': () => <Stack />,
      'alpha/(users)/index': () => <Text>List</Text>,
      'alpha/(users)/users/[id]': function User() {
        const { id } = useLocalSearchParams();
        return <Text>User {id}</Text>;
      },
      beta: () => <Text>Beta</Text>,
    },
    { initialUrl: '/alpha' }
  );

  await act(() => router.push('/alpha/users/1?bucket=team'));
  await act(() => router.push('/alpha/users/2?bucket=solo'));
  await act(() => router.push('/beta'));
  await act(() =>
    router.push('/alpha/users/3?bucket=team', {
      dangerouslySingular: (_name, { bucket }) => String(bucket),
    })
  );
  expect(screen.getByText('User 3')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('User 2')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('List')).toBeVisible();
});
