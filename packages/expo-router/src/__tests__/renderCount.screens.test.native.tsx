import { type ComponentProps, useState } from 'react';
import { Text } from 'react-native';
import { Screen, ScreenContainer, ScreenStack, ScreenStackItem } from 'react-native-screens';

import { router } from '../exports';
import { Stack } from '../layouts/Stack';
import { Tabs } from '../layouts/Tabs';
import { getFocusedRouteNameFromRoute, useRoute } from '../react-navigation/native';
import type { NativeStackHeaderProps } from '../react-navigation/native-stack/types';
import { act, fireEvent, renderRouter, screen } from '../testing-library';

// Count renders at the boundary with react-native-screens. State updates inside the real
// components and native rendering are outside this boundary.
jest.mock('react-native-screens', () => {
  const actual = jest.requireActual<typeof import('react-native-screens')>('react-native-screens');
  return {
    ...actual,
    ScreenStack: jest.fn((props: ComponentProps<typeof actual.ScreenStack>) => (
      <actual.ScreenStack {...props} />
    )),
    ScreenStackItem: jest.fn((props: ComponentProps<typeof actual.ScreenStackItem>) => (
      <actual.ScreenStackItem {...props} />
    )),
    ScreenContainer: jest.fn((props: ComponentProps<typeof actual.ScreenContainer>) => (
      <actual.ScreenContainer {...props} />
    )),
    Screen: jest.fn((props: ComponentProps<typeof actual.Screen>) => <actual.Screen {...props} />),
  };
});

const screenStackRender = jest.mocked(ScreenStack);
const stackItemRender = jest.mocked(ScreenStackItem);
const screenContainerRender = jest.mocked(ScreenContainer);
const screenRender = jest.mocked(Screen);

it('counts native stack item renders on push, setParams, and back', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Index</Text>,
    second: () => <Text>Second</Text>,
    third: () => <Text>Third</Text>,
    fourth: () => <Text>Fourth</Text>,
  });

  expect(screen).toHavePathname('/');
  expect(screenStackRender).toHaveBeenCalledTimes(1);
  expect(stackItemRender.mock.calls.map(([props]) => props.screenId)).toEqual(['index:0-0']);

  await act(() => router.push('/second'));
  await act(() => router.push('/third'));
  expect(screen).toHavePathname('/third');

  screenStackRender.mockClear();
  stackItemRender.mockClear();
  await act(() => router.push('/fourth'));

  expect(screen).toHavePathname('/fourth');
  expect(screenStackRender).toHaveBeenCalledTimes(1);
  expect(stackItemRender.mock.calls.map(([props]) => props.screenId)).toEqual([
    'third:0-2',
    'fourth:0-3',
  ]);

  screenStackRender.mockClear();
  stackItemRender.mockClear();
  await act(() => router.setParams({ q: '1' }));

  expect(screen).toHavePathnameWithParams('/fourth?q=1');
  expect(screenStackRender).toHaveBeenCalledTimes(1);
  expect(stackItemRender.mock.calls.map(([props]) => props.screenId)).toEqual(['fourth:0-3']);

  screenStackRender.mockClear();
  stackItemRender.mockClear();
  await act(() => router.back());

  expect(screen).toHavePathname('/third');
  expect(screenStackRender).toHaveBeenCalledTimes(1);
  expect(stackItemRender.mock.calls.map(([props]) => props.screenId)).toEqual(['third:0-2']);
});

it('pushes an inner stack screen and updates the outer header without rendering outer stack items', async () => {
  function OuterHeader({ focusedRouteName }: { focusedRouteName?: string }) {
    return (
      <>
        <Text>Outer header: {focusedRouteName}</Text>
        <Text>Outer route: {getFocusedRouteNameFromRoute(useRoute())}</Text>
      </>
    );
  }
  const outerOptions = {
    header: jest.fn(({ route }: NativeStackHeaderProps) => (
      <OuterHeader focusedRouteName={getFocusedRouteNameFromRoute(route)} />
    )),
  };

  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="inner" options={outerOptions} />
      </Stack>
    ),
    index: () => <Text>Index</Text>,
    'inner/_layout': () => <Stack />,
    'inner/index': () => <Text>Inner index</Text>,
    'inner/detail': () => <Text>Inner detail</Text>,
  });

  await act(() => router.push('/inner'));
  expect(screen).toHavePathname('/inner');
  expect(screen.getByText('Outer header: index')).toBeOnTheScreen();
  expect(screen.getByText('Outer route: index')).toBeOnTheScreen();

  screenStackRender.mockClear();
  stackItemRender.mockClear();
  await act(() => router.push('/inner/detail'));

  expect(screen).toHavePathname('/inner/detail');
  expect(screenStackRender).toHaveBeenCalledTimes(2);
  expect(stackItemRender.mock.calls.map(([props]) => props.screenId)).toEqual([
    'index:0-1-0',
    'detail:0-1-1',
  ]);
  expect(screen.getByText('Outer header: detail')).toBeOnTheScreen();
  expect(screen.getByText('Outer route: detail')).toBeOnTheScreen();
  expect(outerOptions.header.mock.lastCall?.[0].route).toHaveProperty('state.index', 1);
});

it('updates the native header when an option replaces an undefined option', async () => {
  await renderRouter({
    _layout: function Layout() {
      const [hidden, setHidden] = useState(false);
      return (
        <>
          <Text onPress={() => setHidden(true)}>Hide header</Text>
          <Stack>
            <Stack.Screen
              name="index"
              options={hidden ? { headerShown: false } : { headerBackTitle: undefined }}
            />
          </Stack>
        </>
      );
    },
    index: () => <Text>Index</Text>,
  });

  expect(stackItemRender.mock.lastCall?.[0].headerConfig?.hidden).toBe(false);

  await fireEvent.press(screen.getByText('Hide header'));

  expect(stackItemRender.mock.lastCall?.[0].headerConfig?.hidden).toBe(true);
});

it('renders the two native screens when switching tabs', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="one" />
          <Tabs.Screen name="two" />
        </Tabs>
      ),
      one: () => <Text>One</Text>,
      two: () => <Text>Two</Text>,
    },
    { initialUrl: '/one' }
  );

  expect(screen).toHavePathname('/one');
  expect(screenContainerRender).toHaveBeenCalledTimes(1);
  expect(screenRender.mock.calls.map(([props]) => props.activityState)).toEqual([2]);

  screenContainerRender.mockClear();
  screenRender.mockClear();
  await act(() => router.push('/two'));

  expect(screen).toHavePathname('/two');
  expect(screenContainerRender).toHaveBeenCalledTimes(1);
  expect(screenRender.mock.calls.map(([props]) => props.activityState)).toEqual([0, 2]);
});
