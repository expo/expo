import { screen, act, fireEvent } from '@testing-library/react-native';
import { type PropsWithChildren, useState } from 'react';
import { Button, Pressable, Text } from 'react-native';

import { useLocalSearchParams } from '../hooks';
import { router } from '../imperative-api';
import Drawer, { useDrawerStatus } from '../layouts/Drawer';
import JSStack from '../layouts/JSStack';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { renderRouter } from '../testing-library';
import { useIsFocused } from '../useIsFocused';

jest.mock('react-native-drawer-layout', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const actual = jest.requireActual<typeof import('react-native-drawer-layout')>(
    'react-native-drawer-layout'
  );
  return {
    ...actual,
    Drawer: ({ children }: PropsWithChildren) => <View>{children}</View>,
  };
});

it('returns to the same screen instance in a stack', async () => {
  await renderRouter({
    index: () => <Text testID="home" />,
    '1/_layout': () => <Stack />,
    '1/a': function A() {
      const [marker, setMarker] = useState('a');
      return <Button testID={marker} title="Mark A" onPress={() => setMarker('marked-a')} />;
    },
    '1/b': () => <Text testID="b" />,
    '1/c': () => <Text testID="c" />,
  });

  await act(() => router.push('/1/a'));
  await act(() => fireEvent.press(screen.getByTestId('a')));
  await act(() => router.push('/1/b'));
  await act(() => router.push('/1/c'));
  expect(screen.getByTestId('c')).toBeVisible();
  expect(screen.getByTestId('marked-a', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('b', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismissTo('/1/a'));

  expect(screen.getByTestId('marked-a')).toBeVisible();
  expect(screen.queryByTestId('b', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('c', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('returns to a previous screen in an ancestor stack', async () => {
  await renderRouter({
    index: () => <Text testID="home" />,
    '1/_layout': () => <Stack />,
    '1/a': () => <Text testID="a" />,
    '1/2/_layout': () => <Stack />,
    '1/2/c': () => <Text testID="c" />,
    '1/2/3/_layout': () => <Stack />,
    '1/2/3/e': () => <Text testID="e" />,
  });

  await act(() => router.push('/1/a'));
  await act(() => router.push('/1/2/c'));
  await act(() => router.push('/1/2/3/e'));
  expect(screen.getByTestId('e')).toBeVisible();
  expect(screen.getByTestId('a', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('c', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismissTo('/1/a'));

  expect(screen.getByTestId('a')).toBeVisible();
  expect(screen.queryByTestId('c', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('e', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces the current screen with the unvisited child stack', async () => {
  await renderRouter({
    index: () => <Text testID="home" />,
    '1/_layout': () => <Stack />,
    '1/a': () => <Text testID="a" />,
    '1/2/_layout': () => <Stack />,
    '1/2/c': () => <Text testID="c" />,
    '1/2/3/_layout': () => <Stack />,
    '1/2/3/e': () => <Text testID="e" />,
  });

  await act(() => router.push('/1/a'));
  await act(() => router.push('/1/2/c'));
  expect(screen.getByTestId('c')).toBeVisible();

  await act(() => router.dismissTo('/1/2/3/e'));

  expect(screen.getByTestId('e')).toBeVisible();
  expect(screen.queryByTestId('c', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByTestId('a', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('a')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces a nested stack with an unvisited sibling in the default root layout', async () => {
  await renderRouter({
    index: () => <Text testID="home" />,
    'b/_layout': () => <Stack />,
    'b/c': () => <Text testID="c" />,
    d: () => <Text testID="d" />,
  });

  await act(() => router.push('/b/c'));
  expect(screen.getByTestId('c')).toBeVisible();

  await act(() => router.dismissTo('/d'));

  expect(screen.getByTestId('d')).toBeVisible();
  expect(screen.queryByTestId('c', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces a nested stack with an unvisited prefetched sibling', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="home" />,
    mid: () => <Text testID="mid" />,
    'b/_layout': () => <Stack />,
    'b/c': () => <Text testID="c" />,
    d: function Destination() {
      const focused = useIsFocused();
      const [focusedOnMount] = useState(focused);
      return <Text testID={`d-focused-on-mount-${focusedOnMount}`} />;
    },
    spare: () => <Text testID="spare" />,
  });

  await act(() => router.push('/mid'));
  await act(() => router.push('/b/c'));
  await act(() => router.prefetch('/d'));
  await act(() => router.prefetch('/spare'));
  expect(screen.getByTestId('c')).toBeVisible();
  expect(
    screen.getByTestId('d-focused-on-mount-false', { includeHiddenElements: true })
  ).not.toBeVisible();
  expect(screen.getByTestId('spare', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismissTo('/d'));

  expect(screen.getByTestId('d-focused-on-mount-false')).toBeVisible();
  expect(screen.queryByTestId('c', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByTestId('mid', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('spare', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('mid')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('returns to a previous screen in the stack beneath a modal', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    '(group)/_layout': () => <Stack />,
    '(group)/index': () => <Text testID="home" />,
    '(group)/details': () => <Text testID="details" />,
    modal: () => <Text testID="modal" />,
  });

  await act(() => router.push('/details'));
  await act(() => router.push('/modal'));
  expect(screen.getByTestId('modal')).toBeVisible();
  expect(screen.getByTestId('details', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismissTo('/'));

  expect(screen.getByTestId('home')).toBeVisible();
  expect(screen.queryByTestId('details', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('modal', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
});

it('opens an unvisited dynamic route above the previous ID beneath a modal', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    '(group)/_layout': () => <Stack />,
    '(group)/index': () => <Text testID="home" />,
    '(group)/[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text testID={`user-${id}`} />;
    },
    modal: () => <Text testID="modal" />,
  });

  await act(() => router.push('/1'));
  await act(() => router.push('/modal'));
  expect(screen.getByTestId('modal')).toBeVisible();

  await act(() => router.dismissTo('/2'));

  expect(screen.getByTestId('user-2')).toBeVisible();
  expect(screen.queryByTestId('modal', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByTestId('user-1', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('user-1')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('opens a prefetched screen above the previous screen beneath a modal', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    '(group)/_layout': () => <Stack />,
    '(group)/index': () => <Text testID="home" />,
    '(group)/details': () => <Text testID="details" />,
    '(group)/cached': () => <Text testID="cached" />,
    modal: () => <Text testID="modal" />,
  });

  await act(() => router.push('/details'));
  await act(() => router.prefetch('/cached'));
  expect(screen.getByTestId('details')).toBeVisible();
  expect(screen.getByTestId('cached', { includeHiddenElements: true })).not.toBeVisible();
  await act(() => router.push('/modal'));
  expect(screen.getByTestId('modal')).toBeVisible();

  await act(() => router.dismissTo('/cached'));

  expect(screen.getByTestId('cached', { includeHiddenElements: true })).toBeVisible();
  expect(screen.queryByTestId('modal', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByTestId('details', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('details')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses into one tab stack and preserves the other tab stack and tab history', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Stack>
          <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
        </Stack>
      ),
      '(tabs)/_layout': () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      '(tabs)/a/_layout': () => <Stack />,
      '(tabs)/a/index': () => <Text testID="a-index" />,
      '(tabs)/a/detail': () => <Text testID="a-detail" />,
      '(tabs)/b/_layout': () => <Stack />,
      '(tabs)/b/index': () => <Text testID="b-index" />,
      '(tabs)/b/detail': () => <Text testID="b-detail" />,
      modal: () => <Text testID="modal" />,
    },
    { initialUrl: '/a' }
  );

  expect(screen.getByTestId('a-index')).toBeVisible();
  await act(() => router.push('/a/detail'));
  expect(screen.getByTestId('a-detail')).toBeVisible();
  await act(() => router.navigate('/b'));
  expect(screen.getByTestId('b-index')).toBeVisible();
  await act(() => router.push('/b/detail'));
  expect(screen.getByTestId('b-detail')).toBeVisible();
  await act(() => router.push('/modal'));
  expect(screen.getByTestId('modal')).toBeVisible();

  await act(() => router.dismissTo('/a'));

  expect(screen.getByTestId('a-index')).toBeVisible();
  expect(screen.queryByTestId('a-detail', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('modal', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByTestId('b-detail', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('b-detail')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('b-index')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('dismisses directly from one tab stack to a previous screen in another tab', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs backBehavior="history">
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      'a/_layout': () => <Stack />,
      'a/index': () => <Text testID="a-index" />,
      'a/detail': () => <Text testID="a-detail" />,
      'b/_layout': () => <Stack />,
      'b/index': () => <Text testID="b-index" />,
      'b/detail': () => <Text testID="b-detail" />,
    },
    { initialUrl: '/a' }
  );

  await act(() => router.push('/a/detail'));
  expect(screen.getByTestId('a-detail')).toBeVisible();
  await act(() => router.navigate('/b'));
  await act(() => router.push('/b/detail'));
  expect(screen.getByTestId('b-detail')).toBeVisible();

  await act(() => router.dismissTo('/a'));

  expect(screen.getByTestId('a-index')).toBeVisible();
  expect(screen.queryByTestId('a-detail', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByTestId('b-detail', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('b-detail')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('b-index')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('keeps the current screen instance when dismissTo targets it repeatedly', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: function Home() {
      const [marker, setMarker] = useState('home');
      return <Button testID={marker} title="Mark Home" onPress={() => setMarker('marked-home')} />;
    },
  });

  await act(() => fireEvent.press(screen.getByTestId('home')));
  await act(() => router.dismissTo('/'));
  expect(screen.getByTestId('marked-home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.dismissTo('/'));
  expect(screen.getByTestId('marked-home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('returns to the most recent visit when a static screen was pushed twice', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="home" />,
    card: function Card() {
      const [marker, setMarker] = useState('card');
      return (
        <>
          <Text testID={marker} />
          <Button testID="mark-first" title="Mark first" onPress={() => setMarker('first-card')} />
          <Button
            testID="mark-second"
            title="Mark second"
            onPress={() => setMarker('second-card')}
          />
        </>
      );
    },
    divider: () => <Text testID="divider" />,
    settings: () => <Text testID="settings" />,
  });

  await act(() => router.push('/card'));
  await act(() => fireEvent.press(screen.getByTestId('mark-first')));
  await act(() => router.push('/divider'));
  await act(() => router.push('/card'));
  expect(screen.getByTestId('card')).toBeVisible();
  await act(() => fireEvent.press(screen.getByTestId('mark-second')));
  await act(() => router.push('/settings'));
  expect(screen.getByTestId('settings')).toBeVisible();

  await act(() => router.dismissTo('/card'));

  expect(screen.getByTestId('second-card')).toBeVisible();
  expect(screen.getByTestId('first-card', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByTestId('settings', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('divider')).toBeVisible();
  expect(screen.queryByTestId('second-card', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('first-card')).toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('replaces the only screen in the root stack when the target was never visited', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text testID="home" />,
    '[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text testID={`user-${id}`} />;
    },
  });

  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);

  await act(() => router.dismissTo('/42'));

  expect(screen.getByTestId('user-42')).toBeVisible();
  expect(screen.queryByTestId('home', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
});

it('returns to the same dynamic screen instance beneath a modal', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
      </Stack>
    ),
    '(group)/_layout': () => <Stack />,
    '(group)/index': () => <Text testID="home" />,
    '(group)/[id]': function User() {
      const { id } = useLocalSearchParams();
      const [marker, setMarker] = useState('user');
      return (
        <Button
          testID={`${marker}-${id}`}
          title="Mark user"
          onPress={() => setMarker('marked-user')}
        />
      );
    },
    modal: () => <Text testID="modal" />,
  });

  await act(() => router.push('/1'));
  await act(() => fireEvent.press(screen.getByTestId('user-1')));
  await act(() => router.push('/modal'));
  expect(screen.getByTestId('modal')).toBeVisible();
  expect(screen.getByTestId('marked-user-1', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismissTo('/1'));

  expect(screen.getByTestId('marked-user-1')).toBeVisible();
  expect(screen.queryByTestId('modal', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it('matches singular dynamic IDs across visited and prefetched routes', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="[id]" dangerouslySingular />
      </Stack>
    ),
    index: () => <Text testID="home" />,
    '[id]': function User() {
      const { id } = useLocalSearchParams();
      return <Text testID={`user-${id}`} />;
    },
    settings: () => <Text testID="settings" />,
  });

  await act(() => router.push('/1'));
  await act(() => router.push('/settings'));
  await act(() => router.prefetch('/2'));
  await act(() => router.prefetch('/3'));
  expect(screen.getByTestId('settings')).toBeVisible();
  expect(screen.getByTestId('user-1', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('user-2', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.getByTestId('user-3', { includeHiddenElements: true })).not.toBeVisible();

  await act(() => router.dismissTo('/1'));

  expect(screen.getByTestId('user-1')).toBeVisible();
  expect(screen.getByTestId('user-2', { includeHiddenElements: true })).not.toBeVisible();
  expect(screen.queryByTestId('settings', { includeHiddenElements: true })).toBeNull();

  await act(() => router.dismissTo('/2'));

  expect(screen.getByTestId('user-2', { includeHiddenElements: true })).toBeVisible();
  expect(screen.queryByTestId('user-1', { includeHiddenElements: true })).toBeNull();
  expect(screen.getByTestId('user-3', { includeHiddenElements: true })).not.toBeVisible();
  expect(router.canGoBack()).toBe(true);
  await act(() => router.back());
  expect(screen.getByTestId('home')).toBeVisible();
  expect(router.canGoBack()).toBe(false);
});

it.each<[string, typeof Tabs | typeof Drawer]>([
  ['tab', Tabs],
  ['drawer', Drawer],
])('dismisses to a previous screen in another %s route', async (_name, Navigator) => {
  await renderRouter(
    {
      _layout: () => (
        <Navigator>
          <Navigator.Screen name="a" />
          <Navigator.Screen name="b" />
        </Navigator>
      ),
      'a/_layout': () => <Stack />,
      'a/index': function A() {
        const [marker, setMarker] = useState('a');
        return <Button testID={marker} title="Mark A" onPress={() => setMarker('marked-a')} />;
      },
      'a/detail': () => <Text testID="a-detail" />,
      b: () => <Text testID="b" />,
    },
    { initialUrl: '/a' }
  );

  await act(() => fireEvent.press(screen.getByTestId('a')));
  await act(() => router.push('/a/detail'));
  expect(screen.getByTestId('a-detail')).toBeVisible();

  await act(() => router.navigate('/b'));
  expect(screen.getByTestId('b')).toBeVisible();

  await act(() => router.dismissTo('/a'));

  expect(screen.getByTestId('marked-a')).toBeVisible();
  expect(screen.queryByTestId('a-detail', { includeHiddenElements: true })).toBeNull();
});

it('closes the parent drawer when dismissTo switches tabs inside it', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Drawer defaultStatus="open">
          <Drawer.Screen name="tabs" />
        </Drawer>
      ),
      'tabs/_layout': () => (
        <Tabs>
          <Tabs.Screen name="a" />
          <Tabs.Screen name="b" />
        </Tabs>
      ),
      'tabs/a': function A() {
        return <Text testID="drawer-status">{useDrawerStatus()}</Text>;
      },
      'tabs/b': function B() {
        return <Text testID="drawer-status">{useDrawerStatus()}</Text>;
      },
    },
    { initialUrl: '/tabs/a' }
  );

  expect(screen.getByTestId('drawer-status')).toHaveTextContent('open');

  await act(() => router.dismissTo('/tabs/b'));

  expect(screen).toHavePathname('/tabs/b');
  expect(screen.getByTestId('drawer-status')).toHaveTextContent('closed');
});

describe('JS stack', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps the revealed screen touchable after dismissTo closes the screens above it at once', async () => {
    // Runs the card transitions on the JS thread, so the card progress listeners fire.
    const { default: NativeAnimatedHelper } = jest.requireMock<{
      default: { shouldUseNativeDriver: (config: object) => boolean };
    }>('react-native/src/private/animated/NativeAnimatedHelper');
    jest.spyOn(NativeAnimatedHelper, 'shouldUseNativeDriver').mockReturnValue(false);

    function Home() {
      const [taps, setTaps] = useState(0);
      return (
        <Pressable testID="counter" onPress={() => setTaps((value) => value + 1)}>
          <Text>Taps: {taps}</Text>
        </Pressable>
      );
    }
    const finishTransition = () => act(async () => jest.advanceTimersByTime(1000));

    await renderRouter({
      _layout: () => (
        <JSStack>
          <JSStack.Screen name="index" />
          <JSStack.Screen name="details" />
          <JSStack.Screen name="modal" options={{ presentation: 'transparentModal' }} />
        </JSStack>
      ),
      index: Home,
      details: () => null,
      modal: () => null,
    });

    await act(() => router.push('/details'));
    await finishTransition();
    await act(() => router.push('/modal'));
    await finishTransition();
    await act(() => router.dismissTo('/'));
    await finishTransition();

    expect(screen).toHavePathname('/');
    await act(() => fireEvent.press(screen.getByTestId('counter')));
    expect(screen.getByText('Taps: 1')).toBeVisible();
  });
});
