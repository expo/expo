import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router, useLocalSearchParams } from '../../exports';
import { Stack } from '../../layouts/Stack';
import { Tabs } from '../../layouts/Tabs';
import { renderRouter } from '../../testing-library';

it('applies singular navigation inside a visited inactive tab stack', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="feed" />
          <Tabs.Screen name="search" />
        </Tabs>
      ),
      'feed/_layout': () => <Stack />,
      'feed/index': () => <Text>Feed index</Text>,
      'feed/users/[id]': function User() {
        const { id } = useLocalSearchParams();
        return <Text>User {id}</Text>;
      },
      'feed/settings': () => <Text>Feed settings</Text>,
      search: () => <Text>Search results</Text>,
    },
    { initialUrl: '/feed' }
  );

  await act(() => router.push('/feed/users/42'));
  await act(() => router.push('/feed/users/42'));
  await act(() => router.push('/feed/users/7'));
  await act(() => router.push('/feed/settings'));
  await act(() => router.push('/search'));
  expect(screen.getByText('Search results')).toBeVisible();

  await act(() => router.navigate('/feed/users/42', { dangerouslySingular: true }));
  expect(screen.getByText('User 42')).toBeVisible();

  await act(() => router.back());
  expect(screen.getByText('Feed settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('User 7')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Feed index')).toBeVisible();
});

it('uses the layout identity when navigating to a nested screen with a singular callback', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="workspaces/[id]" dangerouslySingular />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    'workspaces/[id]/_layout': () => <Stack />,
    'workspaces/[id]/(project)/_layout': () => <Stack />,
    'workspaces/[id]/(project)/index': function Workspace() {
      const { id } = useLocalSearchParams();
      return <Text>Workspace {id}</Text>;
    },
    'workspaces/[id]/(project)/details': () => <Text>Details</Text>,
    settings: () => <Text>Settings</Text>,
  });

  await act(() => router.push('/workspaces/1'));
  await act(() => router.push('/workspaces/2'));
  await act(() => router.push('/settings'));
  const getIdentity = jest.fn((_name: string) => 'shared');

  await act(() => router.navigate('/workspaces/1/details', { dangerouslySingular: getIdentity }));
  expect(screen.getByText('Details')).toBeVisible();
  expect(getIdentity).toHaveBeenCalledWith('details', { id: '1' });
  expect(getIdentity).not.toHaveBeenCalledWith('workspaces/[id]', expect.anything());
  expect(getIdentity).not.toHaveBeenCalledWith('(project)', expect.anything());

  await act(() => router.back());
  expect(screen.getByText('Workspace 1')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Settings')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Workspace 2')).toBeVisible();
});
