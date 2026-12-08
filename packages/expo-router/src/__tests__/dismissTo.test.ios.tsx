import { screen, act, fireEvent } from '@testing-library/react-native';
import { type PropsWithChildren, useState } from 'react';
import { Button, Pressable, Text } from 'react-native';

import { router } from '../imperative-api';
import Drawer, { useDrawerStatus } from '../layouts/Drawer';
import JSStack from '../layouts/JSStack';
import Stack from '../layouts/Stack';
import Tabs from '../layouts/Tabs';
import { renderRouter } from '../testing-library';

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

it('should go back to a previous route in the same stack', async () => {
  await renderRouter({
    index: () => null,
    '1/_layout': () => <Stack />,
    '1/a': () => null,
    '1/b': () => null,
    '1/c': () => null,
  });

  await act(() => router.push('/1/a'));
  await act(() => router.push('/1/b'));
  await act(() => router.push('/1/c'));

  expect(screen).toHavePathname('/1/c');
  expect(screen).toHaveRouterState({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 1,
          key: expect.any(String),
          routeNames: ['index', '1'],
          routes: [
            {
              key: expect.any(String),
              name: 'index',
              path: '/',
            },
            {
              key: expect.any(String),
              name: '1',
              params: {},
              path: undefined,
              state: {
                index: 2,
                key: expect.any(String),
                routeNames: ['a', 'b', 'c'],
                routes: [
                  {
                    key: expect.any(String),
                    name: 'a',
                    params: {},
                    path: '/1/a',
                  },
                  {
                    key: expect.any(String),
                    name: 'b',
                    params: {},
                    path: undefined,
                  },
                  {
                    key: expect.any(String),
                    name: 'c',
                    params: {},
                    path: undefined,
                  },
                ],
                stale: false,
                routeKeySeq: expect.any(Number),
                type: 'stack',
              },
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });

  await act(() => router.dismissTo('/1/a'));
  expect(screen).toHavePathname('/1/a');
  expect(screen).toHaveRouterState({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 1,
          key: expect.any(String),
          routeNames: ['index', '1'],
          routes: [
            {
              key: expect.any(String),
              name: 'index',
              path: '/',
            },
            {
              key: expect.any(String),
              name: '1',
              params: {},
              path: undefined,
              state: {
                index: 0,
                key: expect.any(String),
                routeNames: ['a', 'b', 'c'],
                routes: [
                  {
                    key: expect.any(String),
                    name: 'a',
                    params: {},
                    path: '/1/a',
                  },
                ],
                stale: false,
                routeKeySeq: expect.any(Number),
                type: 'stack',
              },
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });
});

it('should go back to a previous route in different stacks', async () => {
  await renderRouter({
    index: () => null,
    '1/_layout': () => <Stack />,
    '1/a': () => null,
    '1/b': () => null,
    '1/2/_layout': () => <Stack />,
    '1/2/c': () => null,
    '1/2/d': () => null,
    '1/2/3/_layout': () => <Stack />,
    '1/2/3/e': () => null,
    '1/2/3/d': () => null,
  });

  await act(() => router.push('/1/a'));
  await act(() => router.push('/1/2/c'));
  await act(() => router.push('/1/2/3/e'));

  expect(screen).toHavePathname('/1/2/3/e');
  expect(screen).toHaveRouterState({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 1,
          key: expect.any(String),
          routeNames: ['index', '1'],
          routes: [
            {
              key: expect.any(String),
              name: 'index',
              path: '/',
            },
            {
              key: expect.any(String),
              name: '1',
              params: {},
              path: undefined,
              state: {
                index: 1,
                key: expect.any(String),
                routeNames: ['a', 'b', '2'],
                routes: [
                  {
                    key: expect.any(String),
                    name: 'a',
                    params: {},
                    path: '/1/a',
                  },
                  {
                    key: expect.any(String),
                    name: '2',
                    params: {},
                    path: undefined,
                    state: {
                      index: 1,
                      key: expect.any(String),
                      routeNames: ['c', 'd', '3'],
                      routes: [
                        {
                          key: expect.any(String),
                          name: 'c',
                          params: {},
                          path: '/1/2/c',
                        },
                        {
                          key: expect.any(String),
                          name: '3',
                          params: {},
                          path: undefined,
                          state: {
                            index: 0,
                            key: expect.any(String),
                            routeNames: ['e', 'd'],
                            routes: [
                              {
                                key: expect.any(String),
                                name: 'e',
                                params: {},
                                path: '/1/2/3/e',
                              },
                            ],
                            stale: false,
                            routeKeySeq: expect.any(Number),
                          },
                        },
                      ],
                      stale: false,
                      routeKeySeq: expect.any(Number),
                      type: 'stack',
                    },
                  },
                ],
                stale: false,
                routeKeySeq: expect.any(Number),
                type: 'stack',
              },
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });

  await act(() => router.dismissTo('/1/a'));
  expect(screen).toHavePathname('/1/a');
  expect(screen).toHaveRouterState({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 1,
          key: expect.any(String),
          routeNames: ['index', '1'],
          routes: [
            {
              key: expect.any(String),
              name: 'index',
              path: '/',
            },
            {
              key: expect.any(String),
              name: '1',
              params: {},
              path: undefined,
              state: {
                index: 0,
                key: expect.any(String),
                routeNames: ['a', 'b', '2'],
                routes: [
                  {
                    key: expect.any(String),
                    name: 'a',
                    params: {},
                    path: '/1/a',
                  },
                ],
                stale: false,
                routeKeySeq: expect.any(Number),
                type: 'stack',
              },
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });
});

it('will replace the route if the provided href is not in the history', async () => {
  await renderRouter({
    index: () => null,
    '1/_layout': () => <Stack />,
    '1/a': () => null,
    '1/b': () => null,
    '1/2/_layout': () => <Stack />,
    '1/2/c': () => null,
    '1/2/d': () => null,
    '1/2/3/_layout': () => <Stack />,
    '1/2/3/e': () => null,
    '1/2/3/d': () => null,
  });

  await act(() => router.push('/1/a'));
  await act(() => router.push('/1/2/c'));

  await act(() => router.dismissTo('/1/2/3/e'));

  expect(screen).toHavePathname('/1/2/3/e');
  expect(screen).toHaveRouterState({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 1,
          key: expect.any(String),
          routeNames: ['index', '1'],
          routes: [
            {
              key: expect.any(String),
              name: 'index',
              path: '/',
            },
            {
              key: expect.any(String),
              name: '1',
              params: {},
              path: undefined,
              state: {
                index: 1,
                key: expect.any(String),
                routeNames: ['a', 'b', '2'],
                routes: [
                  {
                    key: expect.any(String),
                    name: 'a',
                    params: {},
                    path: '/1/a',
                  },
                  {
                    key: expect.any(String),
                    name: '2',
                    params: {},
                    path: undefined,
                    state: {
                      index: 0,
                      key: expect.any(String),
                      routeNames: ['c', 'd', '3'],
                      routes: [
                        {
                          key: expect.any(String),
                          name: '3',
                          params: {},
                          state: {
                            index: 0,
                            key: expect.any(String),
                            routeNames: ['e', 'd'],
                            routes: [
                              {
                                key: expect.any(String),
                                name: 'e',
                                params: {},
                                path: '/1/2/3/e',
                              },
                            ],
                            stale: false,
                            routeKeySeq: expect.any(Number),
                          },
                        },
                      ],
                      stale: false,
                      routeKeySeq: expect.any(Number),
                      type: 'stack',
                    },
                  },
                ],
                stale: false,
                routeKeySeq: expect.any(Number),
                type: 'stack',
              },
            },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });
});

it('collapses a nested history down to a sibling when the target was never visited', async () => {
  await renderRouter({
    index: () => null,
    'b/_layout': () => <Stack />,
    'b/c': () => null,
    d: () => null,
  });

  await act(() => router.push('/b/c'));
  expect(screen).toHavePathname('/b/c');

  await act(() => router.dismissTo('/d'));

  expect(screen).toHavePathname('/d');
  expect(screen).toHaveRouterState({
    index: 0,
    key: expect.any(String),
    routeNames: ['__root', '+not-found', '_sitemap'],
    routes: [
      {
        key: expect.any(String),
        name: '__root',
        state: {
          index: 1,
          key: expect.any(String),
          routeNames: ['index', 'd', 'b'],
          routes: [
            { key: expect.any(String), name: 'index', path: '/' },
            { key: expect.any(String), name: 'd', params: {} },
          ],
          stale: false,
          routeKeySeq: expect.any(Number),
          type: 'stack',
        },
      },
    ],
    stale: false,
    routeKeySeq: expect.any(Number),
    type: 'stack',
  });
});

it('should go back to a previous route in a nested stack when a screen above that stack is focused', async () => {
  const result = await renderRouter({
    _layout: () => <Stack />,
    '(group)/_layout': () => <Stack />,
    '(group)/index': () => null,
    '(group)/details': () => null,
    modal: () => null,
  });

  await act(() => router.push('/details'));
  await act(() => router.push('/modal'));
  expect(screen).toHavePathname('/modal');

  await act(() => router.dismissTo('/'));

  expect(screen).toHavePathname('/');
  const rootStack = result.getRouterState()!.routes[0]!.state!;
  expect(rootStack.routes.map((route) => route.name)).toEqual(['(group)']);
  const groupStack = rootStack.routes[0]!.state!;
  expect(groupStack.routes.map((route) => route.name)).toEqual(['index']);
  expect(groupStack.index).toBe(0);
});

it('pushes a dynamic route with different params in a nested stack when a screen above that stack is focused', async () => {
  const result = await renderRouter({
    _layout: () => <Stack />,
    '(group)/_layout': () => <Stack />,
    '(group)/index': () => null,
    '(group)/[id]': () => null,
    modal: () => null,
  });

  await act(() => router.push('/1'));
  await act(() => router.push('/modal'));
  expect(screen).toHavePathname('/modal');

  await act(() => router.dismissTo('/2'));

  expect(screen).toHavePathname('/2');
  const rootStack = result.getRouterState()!.routes[0]!.state!;
  expect(rootStack.routes.map((route) => route.name)).toEqual(['(group)']);
  const groupStack = rootStack.routes[0]!.state!;
  expect(groupStack.routes.map((route) => route.name)).toEqual(['index', '[id]', '[id]']);
  expect(groupStack.routes[1]!.params).toEqual({ id: '1' });
  expect(groupStack.routes[2]!.params).toEqual({ id: '2' });
  expect(groupStack.index).toBe(2);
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
