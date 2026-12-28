/** @jest-environment node */
import { act, renderHook } from '@testing-library/react-native';

import { reset, window as stubWindow } from '../../fork/__stubs__/window';
import { type NavigationState, StackRouter } from '../../react-navigation/routers';
import { createBrowserHistoryAdapter } from '../browserHistoryAdapter';
import type { RouterRegistry } from '../routerRegistry';
import { useNavigationTreeReducer } from '../useNavigationTreeReducer';
import { entry } from './__fixtures__/routerEntry';

jest.mock('../getPathForState', () => ({
  getPathForState: function getPathForState(state: NavigationState): string {
    const route = state.routes[state.index]!;
    return route.state ? getPathForState(route.state as NavigationState) : `/${route.name}`;
  },
}));

const initialState: NavigationState = {
  stale: false,
  type: 'stack',
  key: 'root',
  routeKeySeq: 0,
  index: 0,
  routeNames: ['first', 'second', 'third'],
  routes: [{ key: 'first', name: 'first' }],
};

const registry: RouterRegistry = new Map([
  ['root', entry(StackRouter({}), ['first', 'second', 'third'])],
]);

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function trackBrowserEvents(
  adapter: ReturnType<typeof createBrowserHistoryAdapter>,
  getReport: () => ReturnType<typeof useNavigationTreeReducer>['report']
) {
  let applied = 0;
  return async () => {
    await act(async () => {
      for (const event of getReport()?.events ?? []) {
        if (event.type === 'browser-history' && event.id >= applied) {
          adapter.apply(event);
          applied = event.id + 1;
        }
      }
      await settle();
    });
  };
}

test('replays the first blocked Back after another attempt and a same-entry param update', async () => {
  reset();
  Object.defineProperty(global, 'window', {
    value: stubWindow,
    configurable: true,
  });
  const adapter = createBrowserHistoryAdapter();
  const state = {
    ...initialState,
    routes: [{ ...initialState.routes[0]!, state: { ...initialState, key: 'child' } }],
  };
  const nestedRegistry = new Map(registry).set(
    'child',
    entry(StackRouter({}), initialState.routeNames)
  );
  const { result, rerender } = await renderHook<
    ReturnType<typeof useNavigationTreeReducer>,
    { routesWithRemovalPrevented: ReadonlySet<string> }
  >(
    ({ routesWithRemovalPrevented }) =>
      useNavigationTreeReducer({
        initialState: state,
        registry: nestedRegistry,
        routesWithRemovalPrevented,
      }),
    { initialProps: { routesWithRemovalPrevented: new Set<string>() } }
  );

  const stop = adapter.listen((payload) =>
    result.current.processIntent({
      type: 'BROWSER_HISTORY_CHANGED',
      payload,
      actionId: 7,
    })
  );
  const applyBrowserEvents = trackBrowserEvents(adapter, () => result.current.report);

  try {
    await applyBrowserEvents();
    expect(stubWindow.location.pathname).toBe('/first');
    const first = stubWindow.history.state;
    await act(() =>
      result.current.handleAction({
        type: 'PUSH',
        target: 'child',
        payload: { name: 'second' },
      })
    );
    await applyBrowserEvents();
    expect(stubWindow.location.pathname).toBe('/second');
    const second = stubWindow.history.state;
    await act(() =>
      result.current.handleAction({
        type: 'PUSH',
        target: 'child',
        payload: { name: 'third' },
      })
    );
    await applyBrowserEvents();
    expect(stubWindow.location.pathname).toBe('/third');
    const third = stubWindow.history.state;
    const source = result.current.state.routes[0]!.state!.routes[2]!.key!;
    await rerender({ routesWithRemovalPrevented: new Set([source]) });

    await act(async () => {
      stubWindow.history.back();
      await settle();
    });
    const toSecond = result.current.report!.events.findLast(
      (event) => event.type === 'prevented-routes'
    )!;
    await applyBrowserEvents();
    expect(stubWindow.history.state).toEqual(third);
    expect(stubWindow.location.pathname).toBe('/third');

    await act(async () => {
      stubWindow.history.go(-2);
      await settle();
    });
    await applyBrowserEvents();
    expect(stubWindow.history.state).toEqual(third);
    expect(stubWindow.location.pathname).toBe('/third');
    await act(() =>
      result.current.handleAction({
        type: 'SET_PARAMS',
        target: 'child',
        source,
        payload: { params: { sort: 'recent' } },
      })
    );
    await applyBrowserEvents();
    expect(result.current.state.routes[0]?.state?.routes.at(-1)?.params).toEqual({
      sort: 'recent',
    });
    expect(stubWindow.history.state).toEqual(third);
    await rerender({ routesWithRemovalPrevented: new Set() });
    await act(() =>
      result.current.processIntent({
        type: 'ACTION',
        payload: { action: { source, ...toSecond.action } },
        actionId: 8,
      })
    );
    await applyBrowserEvents();
    expect(result.current.state.routes[0]?.state?.routes.at(-1)?.name).toBe('second');
    expect(stubWindow.history.state).toEqual(second);
    expect(stubWindow.location.pathname).toBe('/second');
    await act(async () => {
      stubWindow.history.back();
      await settle();
    });
    expect(stubWindow.history.state).toEqual(first);
    expect(stubWindow.location.pathname).toBe('/first');
  } finally {
    stop();
    Reflect.deleteProperty(global, 'window');
  }
});

test('ignores blocked Back from a previous visit after returning with Forward', async () => {
  reset();
  Object.defineProperty(global, 'window', {
    value: stubWindow,
    configurable: true,
  });
  const adapter = createBrowserHistoryAdapter();
  const state = {
    ...initialState,
    routes: [{ ...initialState.routes[0]!, state: { ...initialState, key: 'child' } }],
  };
  const nestedRegistry = new Map(registry).set(
    'child',
    entry(StackRouter({}), initialState.routeNames)
  );
  const { result, rerender } = await renderHook<
    ReturnType<typeof useNavigationTreeReducer>,
    { routesWithRemovalPrevented: ReadonlySet<string> }
  >(
    ({ routesWithRemovalPrevented }) =>
      useNavigationTreeReducer({
        initialState: state,
        registry: nestedRegistry,
        routesWithRemovalPrevented,
      }),
    { initialProps: { routesWithRemovalPrevented: new Set<string>() } }
  );

  const stop = adapter.listen((payload) =>
    result.current.processIntent({
      type: 'BROWSER_HISTORY_CHANGED',
      payload,
      actionId: 7,
    })
  );
  const applyBrowserEvents = trackBrowserEvents(adapter, () => result.current.report);

  try {
    await applyBrowserEvents();
    expect(stubWindow.location.pathname).toBe('/first');
    const first = stubWindow.history.state;
    await act(() =>
      result.current.handleAction({
        type: 'PUSH',
        target: 'child',
        payload: { name: 'second' },
      })
    );
    await applyBrowserEvents();
    expect(stubWindow.location.pathname).toBe('/second');
    await act(() =>
      result.current.handleAction({
        type: 'PUSH',
        target: 'child',
        payload: { name: 'third' },
      })
    );
    await applyBrowserEvents();
    expect(stubWindow.location.pathname).toBe('/third');
    const third = stubWindow.history.state;
    const source = result.current.state.routes[0]!.state!.routes[2]!.key!;
    await rerender({ routesWithRemovalPrevented: new Set([source]) });

    await act(async () => {
      stubWindow.history.back();
      await settle();
    });
    const toSecond = result.current.report!.events.findLast(
      (event) => event.type === 'prevented-routes'
    )!;
    await applyBrowserEvents();
    expect(stubWindow.history.state).toEqual(third);
    expect(stubWindow.location.pathname).toBe('/third');

    await act(async () => {
      stubWindow.history.go(-2);
      await settle();
    });
    const toFirst = result.current.report!.events.findLast(
      (event) => event.type === 'prevented-routes'
    )!;
    await applyBrowserEvents();
    expect(stubWindow.history.state).toEqual(third);
    expect(stubWindow.location.pathname).toBe('/third');
    await rerender({ routesWithRemovalPrevented: new Set() });
    await act(() => result.current.handleAction({ source, ...toFirst.action }, 'child'));
    await applyBrowserEvents();
    expect(result.current.state.routes[0]?.state?.routes.at(-1)?.name).toBe('first');
    expect(stubWindow.history.state).toEqual(first);
    expect(stubWindow.location.pathname).toBe('/first');

    // Visiting /second would refresh its saved snapshot and invalidate the action independently.
    await act(async () => {
      stubWindow.history.go(2);
      await settle();
    });
    expect(result.current.state.routes[0]?.state?.routes.at(-1)?.name).toBe('third');
    await act(() => result.current.handleAction({ source, ...toSecond.action }, 'child'));
    await applyBrowserEvents();
    expect(result.current.state.routes[0]?.state?.routes.at(-1)?.name).toBe('third');
    expect(stubWindow.history.state).toEqual(third);
    expect(stubWindow.location.pathname).toBe('/third');
  } finally {
    stop();
    Reflect.deleteProperty(global, 'window');
  }
});
