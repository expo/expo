import { act, renderHook as renderNativeHook, screen } from '@testing-library/react-native';
import { memo, useLayoutEffect, useState } from 'react';
import { Text } from 'react-native';

import {
  router,
  useNavigationContainerRef,
  useRootNavigation,
  useRootNavigationState,
} from '../../exports';
import Stack from '../../layouts/Stack';
import Tabs from '../../layouts/Tabs';
import { renderRouter } from '../../testing-library';
import { renderHook } from './renderHook';

const duplicateRootWarning =
  'Your app mounted a second time while the first instance was still running. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe(useRootNavigationState, () => {
  it('throws outside a navigation container', async () => {
    await expect(renderNativeHook(() => useRootNavigationState())).rejects.toThrow(
      'useRootNavigationState was called from a generated route. This is likely a bug in Expo Router.'
    );
  });

  it('returns the root tree with repeated query parameters from the initial URL', async () => {
    const { result } = await renderHook(() => useRootNavigationState(), ['index'], {
      initialUrl: '/?tag=red&tag=blue',
    });

    expect(result.current).toMatchObject({
      index: 0,
      routes: [
        {
          state: {
            index: 0,
            routes: [
              { name: 'index', path: '/?tag=red&tag=blue', params: { tag: ['red', 'blue'] } },
            ],
          },
        },
      ],
    });
  });

  it('updates the root layout and the previous screen when the child stack changes', async () => {
    let rootState!: ReturnType<typeof useRootNavigationState>;
    const RootSelection = memo(function RootSelection() {
      const state = useRootNavigationState();
      rootState = state;
      const app = state.routes[state.index]?.state;
      const shop = app?.routes[app.index ?? -1]?.state;
      return <Text>Root selection: {shop?.routes[shop.index ?? -1]?.name}</Text>;
    });

    await renderRouter(
      {
        _layout: () => (
          <>
            <RootSelection />
            <Stack screenOptions={{ headerShown: false }} />
          </>
        ),
        'shop/_layout': () => <Stack screenOptions={{ headerShown: false }} />,
        'shop/index': function Shop() {
          const state = useRootNavigationState();
          const app = state.routes[state.index]?.state;
          const shop = app?.routes[app.index ?? -1]?.state;
          return <Text>Shop screen selection: {shop?.routes[shop.index ?? -1]?.name}</Text>;
        },
        'shop/item': () => <Text>Item</Text>,
      },
      { initialUrl: '/shop' }
    );

    expect(screen.getByText('Root selection: index')).toBeVisible();
    expect(screen.getByText('Shop screen selection: index')).toBeVisible();
    const stateBeforePush = rootState;

    await act(() => router.push('/shop/item'));

    expect(rootState).not.toBe(stateBeforePush);
    expect(screen.getByText('Item')).toBeVisible();
    expect(screen.getByText('Root selection: item')).toBeVisible();
    expect(
      screen.getByText('Shop screen selection: item', { includeHiddenElements: true })
    ).not.toBeVisible();

    await act(() => router.back());

    expect(screen.getByText('Root selection: index')).toBeVisible();
    expect(screen.getByText('Shop screen selection: index')).toBeVisible();
  });

  it('returns the outer stack from both a nested layout and its screen', async () => {
    const observeLayoutState = jest.fn();
    const observeScreenState = jest.fn();

    await renderRouter(
      {
        _layout: () => <Stack />,
        'shop/_layout': function ShopLayout() {
          observeLayoutState(useRootNavigationState());
          return <Stack />;
        },
        'shop/index': function Shop() {
          observeScreenState(useRootNavigationState());
          return <Text>Shop</Text>;
        },
        settings: () => <Text>Settings</Text>,
      },
      { initialUrl: '/shop' }
    );

    expect(observeLayoutState.mock.lastCall?.[0]).toMatchObject({
      routes: [
        {
          state: {
            index: 0,
            routeNames: expect.arrayContaining(['shop', 'settings']),
            routes: [{ name: 'shop', state: { index: 0, routes: [{ name: 'index' }] } }],
          },
        },
      ],
    });
    expect(observeScreenState.mock.lastCall?.[0]).toMatchObject({
      routes: [
        {
          state: {
            index: 0,
            routeNames: expect.arrayContaining(['shop', 'settings']),
            routes: [{ name: 'shop', state: { index: 0, routes: [{ name: 'index' }] } }],
          },
        },
      ],
    });
  });

  it('includes Back history when the app opens on the second tab', async () => {
    let state: ReturnType<typeof useRootNavigationState> | undefined;

    await renderRouter(
      {
        _layout: {
          unstable_settings: { anchor: 'index' },
          default: () => (
            <Tabs backBehavior="initialRoute">
              <Tabs.Screen name="index" />
              <Tabs.Screen name="second" />
            </Tabs>
          ),
        },
        index: () => <Text>Home</Text>,
        second: function Second() {
          state = useRootNavigationState();
          return <Text>Second</Text>;
        },
      },
      { initialUrl: '/second' }
    );

    const tabs = state?.routes[0]?.state;
    const historyNames = tabs?.history?.map(
      (entry) =>
        tabs.routes.find(
          ({ key }) =>
            typeof entry === 'object' &&
            entry !== null &&
            'type' in entry &&
            entry.type === 'route' &&
            'key' in entry &&
            entry.key === key
        )?.name
    );
    expect(historyNames).toEqual(['index', 'second']);
    expect(screen.getByText('Second')).toBeVisible();

    await act(() => router.back());

    expect(screen.getByText('Home')).toBeVisible();
  });
});

describe(useRootNavigation, () => {
  it('returns null outside a navigation container', async () => {
    const { result } = await renderNativeHook(() => useRootNavigation());

    expect(result.current).toBeNull();
  });

  it('returns the container and state for the caller’s own Router root', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    let rerenderFirstRoot!: () => void;

    const first = await renderHook(() => {
      const [, setRenderCount] = useState(0);
      rerenderFirstRoot = () => setRenderCount((count) => count + 1);
      return { navigation: useRootNavigation(), state: useRootNavigationState() };
    });
    const second = await renderHook(
      () => ({ navigation: useRootNavigation(), state: useRootNavigationState() }),
      ['second'],
      { initialUrl: '/second' }
    );

    await act(rerenderFirstRoot);

    expect(first.result.current.navigation?.getCurrentRoute()?.name).toBe('index');
    expect(first.result.current.state.routes[0]?.state?.routes[0]?.name).toBe('index');
    expect(second.result.current.navigation?.getCurrentRoute()?.name).toBe('second');
    expect(second.result.current.state.routes[0]?.state?.routes[0]?.name).toBe('second');
    expect(warn).toHaveBeenCalledWith(duplicateRootWarning);
    expect(warn.mock.calls.filter(([message]) => message === duplicateRootWarning)).toHaveLength(1);
  });

  it('keeps a retained container handle live across navigation', async () => {
    let navigation: ReturnType<typeof useRootNavigation> | undefined;

    await renderRouter({
      _layout: function Layout() {
        navigation = useRootNavigation();
        return <Stack />;
      },
      index: () => <Text>Home</Text>,
      second: () => <Text>Second</Text>,
    });

    const savedNavigation = navigation;
    expect(savedNavigation?.getCurrentRoute()?.name).toBe('index');

    await act(() => router.push('/second'));

    expect(screen.getByText('Second')).toBeVisible();
    expect(savedNavigation?.getCurrentRoute()?.name).toBe('second');

    await act(() => savedNavigation?.goBack());

    expect(screen.getByText('Home')).toBeVisible();
    expect(savedNavigation?.getCurrentRoute()?.name).toBe('index');
  });
});

describe(useNavigationContainerRef, () => {
  it('attaches the container to the layout’s ref and clears it on unmount', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const observeBeforeAttach = jest.fn();
    let savedRef!: ReturnType<typeof useNavigationContainerRef>;

    const root = await renderRouter({
      _layout: function Layout() {
        const ref = useNavigationContainerRef();
        useLayoutEffect(() => {
          savedRef = ref;
          observeBeforeAttach(ref.current, ref.isReady(), ref.getCurrentRoute());
        }, [ref]);
        return <Stack />;
      },
      index: () => <Text>Home</Text>,
    });

    expect(observeBeforeAttach).toHaveBeenCalledWith(null, false, undefined);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      "The 'navigation' object hasn't been initialized yet. This might happen if you don't have a navigator mounted, or if the navigator hasn't finished mounting. In Expo Router, mount a navigator in a route layout before using navigation methods."
    );
    expect(savedRef.current?.getRootState().routes[0]?.state?.routes[0]?.name).toBe('index');
    expect(savedRef.isReady()).toBe(true);
    expect(savedRef.getCurrentRoute()).toMatchObject({ name: 'index' });

    await root.unmount();

    expect(savedRef.current).toBeNull();
    expect(savedRef.isReady()).toBe(false);
  });

  it('keeps the newest root attached when the older root unmounts', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const first = await renderHook(() => useNavigationContainerRef());
    const ref = first.result.current;

    expect(ref.current?.getRootState().routes[0]?.state?.routes[0]?.name).toBe('index');

    await renderHook(() => useNavigationContainerRef(), ['second'], { initialUrl: '/second' });

    expect(ref.current?.getRootState().routes[0]?.state?.routes[0]?.name).toBe('second');
    expect(warn).toHaveBeenCalledWith(duplicateRootWarning);
    expect(warn.mock.calls.filter(([message]) => message === duplicateRootWarning)).toHaveLength(1);

    await first.unmount();

    expect(ref.current?.getRootState().routes[0]?.state?.routes[0]?.name).toBe('second');
  });

  it.skip('unsubscribes a state listener registered before the container attaches', async () => {
    const onState = jest.fn();
    const removed = jest.fn();
    const observeBeforeAttach = jest.fn();
    let unsubscribe!: () => void;

    await renderRouter({
      _layout: function Layout() {
        const ref = useNavigationContainerRef();
        useLayoutEffect(() => {
          observeBeforeAttach(ref.current);
          unsubscribe = ref.addListener('state', onState);
          ref.addListener('state', removed);
          ref.removeListener('state', removed);
          return unsubscribe;
        }, [ref]);
        return <Stack />;
      },
      index: () => <Text>Home</Text>,
      second: () => <Text>Second</Text>,
    });

    expect(observeBeforeAttach).toHaveBeenCalledWith(null);
    expect(onState).toHaveBeenCalledTimes(1);
    expect(onState.mock.lastCall?.[0]).toMatchObject({
      type: 'state',
      data: { state: { routes: [{ state: { index: 0, routes: [{ name: 'index' }] } }] } },
    });

    await act(() => router.push('/second'));

    expect(screen.getByText('Second')).toBeVisible();
    expect(removed).not.toHaveBeenCalled();
    expect(onState.mock.lastCall?.[0]).toMatchObject({
      type: 'state',
      data: {
        state: {
          routes: [{ state: { index: 1, routes: [{ name: 'index' }, { name: 'second' }] } }],
        },
      },
    });

    unsubscribe();
    onState.mockClear();
    await act(() => router.back());

    expect(screen.getByText('Home')).toBeVisible();
    expect(onState).not.toHaveBeenCalled();
  });

  it('forwards root state events to a nested screen’s ref and honors unsubscribe after attachment', async () => {
    let layoutRef!: ReturnType<typeof useNavigationContainerRef>;
    let screenRef!: ReturnType<typeof useNavigationContainerRef>;

    await renderRouter(
      {
        _layout: function Layout() {
          layoutRef = useNavigationContainerRef();
          return <Stack />;
        },
        'shop/_layout': () => <Stack />,
        'shop/index': function Shop() {
          screenRef = useNavigationContainerRef();
          return <Text>Shop</Text>;
        },
        settings: () => <Text>Settings</Text>,
      },
      { initialUrl: '/shop' }
    );

    const ref = screenRef;
    expect(ref).toBe(layoutRef);
    expect(ref.getRootState()?.routes[0]?.state).toMatchObject({
      index: 0,
      routes: [{ name: 'shop' }],
    });
    const onState = jest.fn();
    const unsubscribe = ref.addListener('state', onState);

    await act(() => router.push('/settings'));

    expect(screen.getByText('Settings')).toBeVisible();
    expect(ref.getRootState()?.routes[0]?.state).toMatchObject({
      index: 1,
      routes: [{ name: 'shop' }, { name: 'settings' }],
    });
    expect(onState.mock.lastCall?.[0]).toMatchObject({
      type: 'state',
      data: {
        state: {
          routes: [{ state: { index: 1, routes: [{ name: 'shop' }, { name: 'settings' }] } }],
        },
      },
    });

    unsubscribe();
    onState.mockClear();
    await act(() => ref.goBack());

    expect(screen.getByText('Shop')).toBeVisible();
    expect(ref.getRootState()?.routes[0]?.state).toMatchObject({
      index: 0,
      routes: [{ name: 'shop' }],
    });
    expect(onState).not.toHaveBeenCalled();
  });
});
