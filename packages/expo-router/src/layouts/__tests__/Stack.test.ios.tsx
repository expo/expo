import { act, fireEvent } from '@testing-library/react-native';
import { useEffect, useState } from 'react';
import { Button, Text, View } from 'react-native';

import { router } from '../../imperative-api';
import type { ParamListBase } from '../../react-navigation/native';
import type { NativeStackNavigationProp } from '../../react-navigation/native-stack';
import { renderRouter, screen } from '../../testing-library';
import { useNavigation } from '../../useNavigation';
import Stack from '../Stack';
import Tabs from '../Tabs';

jest.mock('react-native-screens', () => {
  const actualScreens = jest.requireActual(
    'react-native-screens'
  ) as typeof import('react-native-screens');
  return {
    ...actualScreens,
    ScreenStackItem: jest.fn((props) => <actualScreens.ScreenStackItem {...props} />),
    ScreenStackHeaderLeftView: jest.fn((props) => (
      <actualScreens.ScreenStackHeaderLeftView {...props} />
    )),
    ScreenStackHeaderRightView: jest.fn((props) => (
      <actualScreens.ScreenStackHeaderRightView {...props} />
    )),
  };
});

const { ScreenStackItem, ScreenStackHeaderLeftView, ScreenStackHeaderRightView } = jest.requireMock(
  'react-native-screens'
) as typeof import('react-native-screens');
const MockedScreenStackItem = ScreenStackItem as jest.MockedFunction<typeof ScreenStackItem>;

type StackItemProps = Parameters<typeof ScreenStackItem>[0];

/** Latest rendered props of the `ScreenStackItem` whose route key starts with `${routeName}:`. */
function latestStackItemProps(routeName: string): StackItemProps | undefined {
  return MockedScreenStackItem.mock.calls
    .map((call) => call[0])
    .filter(
      (props) => typeof props.screenId === 'string' && props.screenId.startsWith(`${routeName}:`)
    )
    .at(-1);
}

beforeEach(() => {
  MockedScreenStackItem.mockClear();
  jest.mocked(ScreenStackHeaderLeftView).mockClear();
  jest.mocked(ScreenStackHeaderRightView).mockClear();
});

describe('native header defaults', () => {
  it.each(['modal', 'formSheet'] as const)(
    'gives a %s root the default header without custom header buttons',
    async (presentation) => {
      await renderRouter(
        {
          _layout: () => (
            <Stack>
              <Stack.Screen name="sheet" options={{ presentation }} />
            </Stack>
          ),
          index: () => <View />,
          sheet: () => <View />,
        },
        { initialUrl: '/' }
      );
      await act(() => router.push('/sheet'));

      const headerConfig = latestStackItemProps('sheet')?.headerConfig;
      expect(headerConfig).toMatchObject({ backgroundColor: 'transparent', translucent: true });
      expect(headerConfig?.headerLeftBarButtonItems).toBeUndefined();
      expect(headerConfig?.headerRightBarButtonItems).toBeUndefined();
      expect(ScreenStackHeaderLeftView).not.toHaveBeenCalled();
      expect(ScreenStackHeaderRightView).not.toHaveBeenCalled();
    }
  );
});

afterEach(() => jest.useRealTimers());

describe('native header user interface style', () => {
  it('applies screenOptions, per-screen overrides, and the theme fallback independently', async () => {
    await renderRouter(
      {
        _layout: () => (
          <Stack
            screenOptions={({ route }) =>
              route.name === 'c' ? {} : { headerUserInterfaceStyle: 'dark' }
            }>
            <Stack.Screen name="b" options={{ headerUserInterfaceStyle: 'light' }} />
          </Stack>
        ),
        a: () => <View testID="a" />,
        b: () => <View testID="b" />,
        c: () => <View testID="c" />,
      },
      { initialUrl: '/a' }
    );

    expect(latestStackItemProps('a')?.headerConfig?.experimental_userInterfaceStyle).toBe('dark');

    await act(() => router.push('/b'));
    expect(latestStackItemProps('b')?.headerConfig?.experimental_userInterfaceStyle).toBe('light');

    await act(() => router.push('/c'));
    expect(latestStackItemProps('c')?.headerConfig?.experimental_userInterfaceStyle).toBe('light');
    expect(latestStackItemProps('a')?.headerConfig?.experimental_userInterfaceStyle).toBe('dark');
  });
});

it('uses the BackButton label from a named layout screen and returns to the previous screen', async () => {
  await renderRouter({
    _layout: () => (
      <Stack>
        <Stack.Screen name="detail">
          <Stack.Screen.BackButton>Return to library</Stack.Screen.BackButton>
        </Stack.Screen>
      </Stack>
    ),
    index: () => <Text>Library content</Text>,
    detail: () => <Text>Detail content</Text>,
  });

  await act(() => router.push('/detail'));
  expect(screen.getByText('Detail content')).toBeVisible();

  const detail = latestStackItemProps('detail');
  expect(detail?.headerConfig?.backTitle).toBe('Return to library');
  expect(detail?.onHeaderBackButtonClicked).toBeDefined();
  await act(() => detail?.onHeaderBackButtonClicked?.());

  expect(screen.getByText('Library content')).toBeVisible();
});

it('falls back to the earlier BackButton label and then the default as labels unmount', async () => {
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Library content</Text>,
    detail: function Detail() {
      const [showFirst, setShowFirst] = useState(true);
      const [showLast, setShowLast] = useState(true);
      return (
        <>
          {showFirst && <Stack.Screen.BackButton>Library</Stack.Screen.BackButton>}
          {showLast && <Stack.Screen.BackButton>Return to library</Stack.Screen.BackButton>}
          <Button title="Remove last label" onPress={() => setShowLast(false)} />
          <Button title="Remove first label" onPress={() => setShowFirst(false)} />
        </>
      );
    },
  });

  await act(() => router.push('/detail'));
  expect(latestStackItemProps('detail')?.headerConfig?.backTitle).toBe('Return to library');

  await fireEvent.press(screen.getByRole('button', { name: 'Remove last label' }));
  expect(latestStackItemProps('detail')?.headerConfig?.backTitle).toBe('Library');

  await fireEvent.press(screen.getByRole('button', { name: 'Remove first label' }));
  expect(latestStackItemProps('detail')?.headerConfig?.backTitle).toBeUndefined();
});

describe('native dismissal', () => {
  it('pops one screen when the native header back button is clicked', async () => {
    await renderRouter({
      _layout: () => <Stack />,
      index: () => <View testID="index" />,
      second: () => <View testID="second" />,
    });

    await act(() => router.push('/second'));
    expect(screen).toHavePathname('/second');

    const props = latestStackItemProps('second');
    expect(props?.onHeaderBackButtonClicked).toBeDefined();
    await act(() => props!.onHeaderBackButtonClicked!());

    expect(screen).toHavePathname('/');
    expect(screen.getByTestId('index')).toBeVisible();
  });

  it('pops `dismissCount` screens on native dismiss', async () => {
    await renderRouter({
      _layout: () => <Stack />,
      index: () => <View testID="index" />,
      second: () => <View testID="second" />,
      third: () => <View testID="third" />,
    });

    await act(() => router.push('/second'));
    await act(() => router.push('/third'));
    expect(screen).toHavePathname('/third');

    const props = latestStackItemProps('third');
    await act(() =>
      props!.onDismissed!({
        nativeEvent: { dismissCount: 2 },
      } as Parameters<NonNullable<StackItemProps['onDismissed']>>[0])
    );

    expect(screen).toHavePathname('/');
    expect(screen.getByTestId('index')).toBeVisible();
  });

  it('pops the dismissed screen when a native dismiss is cancelled-then-completed', async () => {
    await renderRouter({
      _layout: () => <Stack />,
      index: () => <View testID="index" />,
      second: () => <View testID="second" />,
    });

    await act(() => router.push('/second'));

    const props = latestStackItemProps('second');
    await act(() =>
      props!.onNativeDismissCancelled!({
        nativeEvent: { dismissCount: 1 },
      } as Parameters<NonNullable<StackItemProps['onDismissed']>>[0])
    );

    expect(screen).toHavePathname('/');
  });
});

describe('screen lifecycle events', () => {
  it('emits transition and sheet events targeted at the screen', async () => {
    const events: { type: string; data?: unknown }[] = [];

    function Second() {
      const navigation = useNavigation<NativeStackNavigationProp<ParamListBase>>();
      useEffect(() => {
        const unsubscribers = [
          navigation.addListener('transitionStart', (e) =>
            events.push({ type: 'transitionStart', data: e.data })
          ),
          navigation.addListener('transitionEnd', (e) =>
            events.push({ type: 'transitionEnd', data: e.data })
          ),
          navigation.addListener('gestureCancel', () => events.push({ type: 'gestureCancel' })),
          navigation.addListener('sheetDetentChange', (e) =>
            events.push({ type: 'sheetDetentChange', data: e.data })
          ),
        ];
        return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
      }, [navigation]);
      return <View testID="second" />;
    }

    await renderRouter({
      _layout: () => <Stack />,
      index: () => <View testID="index" />,
      second: Second,
    });

    await act(() => router.push('/second'));

    const props = latestStackItemProps('second');
    await act(() => props!.onWillAppear!({} as never));
    await act(() => props!.onAppear!({} as never));
    await act(() => props!.onWillDisappear!({} as never));
    await act(() => props!.onDisappear!({} as never));
    await act(() => props!.onGestureCancel!({} as never));
    await act(() =>
      props!.onSheetDetentChanged!({
        nativeEvent: { index: 1, isStable: true },
      } as Parameters<NonNullable<StackItemProps['onSheetDetentChanged']>>[0])
    );

    expect(events).toEqual([
      { type: 'transitionStart', data: { closing: false } },
      { type: 'transitionEnd', data: { closing: false } },
      { type: 'transitionStart', data: { closing: true } },
      { type: 'transitionEnd', data: { closing: true } },
      { type: 'gestureCancel' },
      { type: 'sheetDetentChange', data: { index: 1, stable: true } },
    ]);
  });
});

describe('preloaded screens', () => {
  it('detaches a preloaded route until it is focused', async () => {
    await renderRouter({
      _layout: () => <Stack />,
      index: () => <View testID="index" />,
      second: () => <View testID="second" />,
    });

    await act(() => router.prefetch('/second'));
    expect(latestStackItemProps('second')?.activityState).toBe(0);

    await act(() => router.push('/second'));
    expect(latestStackItemProps('second')?.activityState).toBe(2);
  });

  it('restores the animation of a prefetched route in the render that pushes it', async () => {
    await renderRouter({
      _layout: () => (
        <Stack>
          <Stack.Screen name="second" options={{ animation: 'fade' }} />
        </Stack>
      ),
      index: () => <View testID="index" />,
      second: () => <View testID="second" />,
    });

    await act(() => router.prefetch('/second'));
    expect(latestStackItemProps('second')).toMatchObject({
      activityState: 0,
      stackAnimation: 'none',
    });

    MockedScreenStackItem.mockClear();
    await act(() => router.push('/second'));

    // Native reads the animation when the screen becomes active, so both must change together
    const renders = MockedScreenStackItem.mock.calls
      .map(([props]) => props)
      .filter((props) => typeof props.screenId === 'string' && props.screenId.startsWith('second:'))
      .map(({ activityState, stackAnimation }) => ({ activityState, stackAnimation }));
    expect(renders.length).toBeGreaterThan(0);
    for (const render of renders) {
      expect(render).toEqual({ activityState: 2, stackAnimation: 'fade' });
    }
  });
});

describe('tabPress', () => {
  it('pops the stack to top when the focused tab is pressed again', async () => {
    jest.useFakeTimers();

    await renderRouter(
      {
        _layout: () => (
          <Tabs>
            <Tabs.Screen name="a" />
          </Tabs>
        ),
        'a/_layout': () => <Stack />,
        'a/index': () => <View testID="a-index" />,
        'a/b': () => <View testID="a-b" />,
      },
      { initialUrl: '/a' }
    );

    expect(screen.getByTestId('a-index')).toBeVisible();

    await act(() => router.push('/a/b'));
    expect(screen).toHavePathname('/a/b');

    // Press the already-focused tab (the tab bar item is the only button labelled "a, tab, 1 of 1");
    // the handler resets the stack on the next frame
    await fireEvent.press(screen.getByRole('button', { name: 'a, tab, 1 of 1' }));
    await act(() => {
      jest.runAllTimers();
    });

    expect(screen).toHavePathname('/a');
    expect(screen.getByTestId('a-index')).toBeVisible();
  });
});
