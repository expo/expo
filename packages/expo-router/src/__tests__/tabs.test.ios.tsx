import { fireEvent, act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { router } from '../exports';
import { useSegments } from '../hooks';
import { Stack } from '../layouts/Stack';
import { Tabs } from '../layouts/Tabs';
import { renderRouter } from '../testing-library';

afterEach(() => {
  jest.useRealTimers();
});

it('has correct routeInfo when switching tabs as a nested navigator - using api', async () => {
  const layoutCalls = jest.fn();
  const indexCalls = jest.fn();
  const exploreCalls = jest.fn();

  /**
   * In this instance, React Navigation fires the state update before the screen is rendered.
   */
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(tabs)/_layout': function Layout() {
        layoutCalls(useSegments());
        return (
          <Tabs>
            <Tabs.Screen name="index" />
            <Tabs.Screen name="explore" />
          </Tabs>
        );
      },
      '(tabs)/index': function Index() {
        indexCalls(useSegments());
        return <Text testID="index">Index</Text>;
      },
      '(tabs)/explore': function Explore() {
        exploreCalls(useSegments());
        return <Text testID="explore">Explore</Text>;
      },
    },
    {
      initialUrl: '/?test=123',
    }
  );

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenNthCalledWith(1, ['(tabs)']);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith(['(tabs)']);

  expect(exploreCalls).not.toHaveBeenCalled();

  jest.clearAllMocks();
  await act(() => router.push('/explore'));

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenNthCalledWith(1, ['(tabs)', 'explore']);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith(['(tabs)', 'explore']);

  expect(exploreCalls).toHaveBeenCalledTimes(1);
  expect(exploreCalls).toHaveBeenCalledWith(['(tabs)', 'explore']);

  jest.clearAllMocks();
  await act(() => router.push('/'));

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenNthCalledWith(1, ['(tabs)']);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith(['(tabs)']);

  expect(exploreCalls).toHaveBeenCalledTimes(1);
  expect(exploreCalls).toHaveBeenCalledWith(['(tabs)']);
});

it('has correct routeInfo when switching tabs as a nested navigator - using press', async () => {
  /**
   * This test exists because there are inconsistencies when using press vs the API.
   * This is due to how React Navigation fires events on press (inconsistent) vs API calls (consistent).
   */
  const layoutCalls = jest.fn();
  const indexCalls = jest.fn();
  const exploreCalls = jest.fn();

  /**
   * In this instance, React Navigation fires the state update before the screen is rendered.
   */
  await renderRouter(
    {
      _layout: () => <Stack />,
      '(tabs)/_layout': function Layout() {
        layoutCalls(useSegments());
        return (
          <Tabs>
            <Tabs.Screen name="index" />
            <Tabs.Screen name="explore" />
          </Tabs>
        );
      },
      '(tabs)/index': function Index() {
        indexCalls(useSegments());
        return <Text testID="index">Index</Text>;
      },
      '(tabs)/explore': function Explore() {
        exploreCalls(useSegments());
        return <Text testID="explore">Explore</Text>;
      },
    },
    {
      initialUrl: '/?test=123',
    }
  );

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenCalledWith(['(tabs)']);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith(['(tabs)']);

  expect(exploreCalls).toHaveBeenCalledTimes(0);

  jest.clearAllMocks();
  await fireEvent.press(screen.getByLabelText('explore, tab, 2 of 2'));

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenCalledWith(['(tabs)', 'explore']);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith(['(tabs)', 'explore']);

  expect(exploreCalls).toHaveBeenCalledTimes(1);
  expect(exploreCalls).toHaveBeenCalledWith(['(tabs)', 'explore']);

  jest.clearAllMocks();
  await fireEvent.press(screen.getByLabelText('index, tab, 1 of 2'));

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenNthCalledWith(1, ['(tabs)']);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith(['(tabs)']);

  expect(exploreCalls).toHaveBeenCalledTimes(1);
  expect(exploreCalls).toHaveBeenCalledWith(['(tabs)']);

  jest.clearAllMocks();
  await fireEvent.press(screen.getByLabelText('explore, tab, 2 of 2'));

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenNthCalledWith(1, ['(tabs)', 'explore']);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith(['(tabs)', 'explore']);

  expect(exploreCalls).toHaveBeenCalledTimes(1);
  expect(exploreCalls).toHaveBeenCalledWith(['(tabs)', 'explore']);
});

it('has correct routeInfo when switching tabs using press', async () => {
  /**
   * This test exists because there are inconsistencies when using press vs the API.
   * This is due to how React Navigation fires events on press (inconsistent) vs API calls (consistent).
   */
  const layoutCalls = jest.fn();
  const indexCalls = jest.fn();
  const exploreCalls = jest.fn();

  /**
   * In this instance, React Navigation fires the state update before the screen is rendered.
   */
  await renderRouter(
    {
      _layout: function Layout() {
        layoutCalls(useSegments());
        return (
          <Tabs>
            <Tabs.Screen name="index" />
            <Tabs.Screen name="explore" />
          </Tabs>
        );
      },
      index: function Index() {
        indexCalls(useSegments());
        return <Text testID="index">Index</Text>;
      },
      explore: function Explore() {
        exploreCalls(useSegments());
        return <Text testID="explore">Explore</Text>;
      },
    },
    {
      initialUrl: '/explore',
    }
  );

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenCalledWith(['explore']);

  expect(exploreCalls).toHaveBeenCalledTimes(1);
  expect(exploreCalls).toHaveBeenCalledWith(['explore']);

  expect(indexCalls).toHaveBeenCalledTimes(0);

  jest.clearAllMocks();
  await fireEvent.press(screen.getByLabelText('index, tab, 1 of 2'));

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenNthCalledWith(1, []);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith([]);

  expect(exploreCalls).toHaveBeenCalledTimes(1);
  expect(exploreCalls).toHaveBeenCalledWith([]);

  jest.clearAllMocks();
  await fireEvent.press(screen.getByLabelText('explore, tab, 2 of 2'));

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenCalledWith(['explore']);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith(['explore']);

  expect(exploreCalls).toHaveBeenCalledTimes(1);
  expect(exploreCalls).toHaveBeenCalledWith(['explore']);

  jest.clearAllMocks();
  await fireEvent.press(screen.getByLabelText('index, tab, 1 of 2'));

  expect(layoutCalls).toHaveBeenCalledTimes(1);
  expect(layoutCalls).toHaveBeenNthCalledWith(1, []);

  expect(indexCalls).toHaveBeenCalledTimes(1);
  expect(indexCalls).toHaveBeenCalledWith([]);

  expect(exploreCalls).toHaveBeenCalledTimes(1);
  expect(exploreCalls).toHaveBeenCalledWith([]);
});

it('does not re-render when navigating to different tab', async () => {
  const onOneRender = jest.fn();
  const onTwoRender = jest.fn();
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="one" />
          <Tabs.Screen name="two" />
        </Tabs>
      ),
      one: function One() {
        onOneRender();
        return <Text testID="one">One</Text>;
      },
      two: function Two() {
        onTwoRender();
        return <Text testID="two">Two</Text>;
      },
    },
    {
      initialUrl: '/one',
    }
  );

  expect(screen.getByTestId('one')).toBeVisible();
  expect(onOneRender).toHaveBeenCalledTimes(1);
  expect(onTwoRender).toHaveBeenCalledTimes(0);

  jest.clearAllMocks();
  await act(() => router.push('/two'));

  expect(screen.getByTestId('two')).toBeVisible();
  expect(onOneRender).toHaveBeenCalledTimes(0);
  expect(onTwoRender).toHaveBeenCalledTimes(1);

  jest.clearAllMocks();
  await act(() => router.push('/one'));

  expect(screen.getByTestId('one')).toBeVisible();
  expect(onOneRender).toHaveBeenCalledTimes(0);
  expect(onTwoRender).toHaveBeenCalledTimes(0);
});

it('warns when the layout uses an anchor', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  try {
    await renderRouter(
      {
        _layout: {
          unstable_settings: { anchor: 'a' },
          default: () => (
            <Tabs>
              <Tabs.Screen name="a" />
              <Tabs.Screen name="b" />
            </Tabs>
          ),
        },
        a: () => null,
        b: () => null,
      },
      { initialUrl: '/b' }
    );

    expect(warn).toHaveBeenCalledWith(
      'The navigator at "./_layout.js" sets the anchor "a", but its `backBehavior` is "firstRoute". Non-stack navigators go back to the anchor only when `backBehavior` is "initialRoute". Set `backBehavior` to "initialRoute", or remove the anchor.'
    );
  } finally {
    warn.mockRestore();
  }
});

it('does not warn when the layout uses an anchor with the initialRoute back behavior', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

  try {
    await renderRouter(
      {
        'inner/_layout': {
          unstable_settings: { anchor: 'a' },
          default: () => (
            <Tabs backBehavior="initialRoute">
              <Tabs.Screen name="a" />
              <Tabs.Screen name="b" />
            </Tabs>
          ),
        },
        'inner/a': () => null,
        'inner/b': () => null,
      },
      { initialUrl: '/inner/b' }
    );

    expect(warn).not.toHaveBeenCalled();
  } finally {
    warn.mockRestore();
  }
});

it('opens a cold link to a shared route in the first alphabetical group', async () => {
  await renderRouter(
    {
      _layout: () => (
        <Tabs>
          <Tabs.Screen name="(alpha)" />
          <Tabs.Screen name="(mid)" />
          <Tabs.Screen name="(z)" />
        </Tabs>
      ),
      '(z,alpha,mid)/_layout': () => <Stack />,
      '(z,alpha,mid)/index': () => <Text testID="index" />,
      '(z,alpha,mid)/users/[id]': () => <Text testID="user" />,
    },
    { initialUrl: '/users/42' }
  );

  expect(screen.getByTestId('user')).toBeVisible();
  expect(screen).toHavePathname('/users/42');
  expect(screen).toHaveSegments(['(alpha)', 'users', '[id]']);
});
