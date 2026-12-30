import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { internalNavigationEvents } from '../global-state/internalNavigationEvents';
import { useLocalSearchParams } from '../hooks';
import { router } from '../imperative-api';
import { Stack } from '../layouts/Stack';
import { Tabs } from '../layouts/Tabs';
import { renderRouter } from '../testing-library';

it('does not report a preload for a matching visit in an inactive tab', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="home" />
          <Tabs.Screen name="other" />
        </Tabs>
      ),
      'home/_layout': () => (
        <Stack>
          <Stack.Screen name="[id]" dangerouslySingular />
        </Stack>
      ),
      'home/index': () => <Text>Home</Text>,
      'home/[id]': function Item() {
        const { mode } = useLocalSearchParams();
        return <Text>Item {mode}</Text>;
      },
      other: () => <Text>Other</Text>,
    },
    { initialUrl: '/home' }
  );

  await act(() => router.push('/home/42?mode=read'));
  expect(screen.getByText('Item read')).toBeVisible();
  await act(() => router.navigate('/other'));
  expect(screen.getByText('Other')).toBeVisible();

  const onPreloaded = jest.fn();
  const unsubscribe = internalNavigationEvents.addListener('routePreloaded', onPreloaded);
  try {
    await act(() => router.prefetch('/home/42?mode=edit'));

    expect(onPreloaded).not.toHaveBeenCalled();
    expect(screen.getByText('Other')).toBeVisible();
    await act(() => router.back());
    expect(screen.getByText('Item read')).toBeVisible();
  } finally {
    unsubscribe();
  }
});

it('preloads a child in a covered layout while preserving the layout and child history', async () => {
  const app = await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="items/[id]" dangerouslySingular={() => 'items'} />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    'items/[id]/_layout': () => <Stack />,
    'items/[id]/index': () => <Text>Items</Text>,
    'items/[id]/current': function Current() {
      const { id } = useLocalSearchParams();
      return <Text>Current {id}</Text>;
    },
    'items/[id]/prepared': () => <Text>Prepared</Text>,
    cover: () => <Text>Cover</Text>,
  });

  await act(() => router.push('/items/42'));
  await act(() => router.push('/items/42/current'));
  await act(() => router.push('/cover'));
  await act(() => router.prefetch('/items/43/prepared'));

  expect(screen.getByText('Cover')).toBeVisible();
  expect(app.getRouterState()?.routes[0]?.state?.routes[1]?.params).toEqual({ id: '42' });
  expect(screen.getByText('Prepared', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.back());
  expect(screen).toHavePathname('/items/42/current');
  expect(screen.getByText('Current 42')).toBeVisible();
  await act(() => router.back());
  expect(screen.getByText('Items')).toBeVisible();
});

it('preloads a separate layout when the focused layout has a different configured ID', async () => {
  const app = await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="settings" dangerouslySingular={(_, params) => params.id?.toString()} />
      </Stack>
    ),
    index: () => <Text>Home</Text>,
    'settings/_layout': () => <Stack />,
    'settings/[id]': function Settings() {
      const { id } = useLocalSearchParams();
      return <Text>Settings {id}</Text>;
    },
  });

  await act(() => router.push('/settings/1'));
  await act(() => router.prefetch('/settings/2'));

  expect(screen.getByText('Settings 1')).toBeVisible();
  const stack = app.getRouterState()?.routes[0]?.state;
  expect(stack?.routes[1]?.state?.routes).toMatchObject([{ name: '[id]', params: { id: '1' } }]);
  expect(stack?.routes[2]).toMatchObject({
    name: 'settings',
    params: { id: '2' },
    isPreloaded: true,
  });
});

it('does not report a preload for a matching visit opened by the initial URL', async () => {
  const app = await renderRouter(
    {
      _layout: () => (
        <Stack>
          <Stack.Screen name="item" dangerouslySingular />
        </Stack>
      ),
      item: () => null,
    },
    { initialUrl: '/item?mode=read' }
  );

  const before = app.getRouterState();
  const onPreloaded = jest.fn();
  const unsubscribe = internalNavigationEvents.addListener('routePreloaded', onPreloaded);
  try {
    await act(() => router.prefetch('/item?mode=edit'));

    expect(onPreloaded).not.toHaveBeenCalled();
    expect(app.getRouterState()).toBe(before);
  } finally {
    unsubscribe();
  }
});
