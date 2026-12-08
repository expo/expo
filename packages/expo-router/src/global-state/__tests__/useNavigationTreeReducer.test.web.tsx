import { act, render, renderHook } from '@testing-library/react-native';
import assert from 'node:assert/strict';
import * as React from 'react';

import { StackRouter as ExpoStackRouter } from '../../layouts/stack-router';
import {
  type NavigationState,
  type StackNavigationState,
  type ParamListBase,
  StackRouter,
  TabRouter,
} from '../../react-navigation/routers';
import { createImperativeRouter } from '../router';
import type { RouterRegistry, RouterRegistryEntry } from '../routerRegistry';
import { useNavigationTreeReducer } from '../useNavigationTreeReducer';
import { entry } from './__fixtures__/routerEntry';

jest.mock('../getPathForState', () => ({
  getPathForState: (state: NavigationState) => {
    const route = state.routes[state.index]!;
    if (route.name === 'users/[id]' && route.params && 'id' in route.params) {
      return `/users/${route.params.id}`;
    }
    return route.path ?? `/${route.name}`;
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

function renderReducer() {
  return renderHook(() => useNavigationTreeReducer({ initialState, registry }));
}

function browserEvents(result: Awaited<ReturnType<typeof renderReducer>>) {
  return result.result.current.report?.events.filter((event) => event.type === 'browser-history');
}

describe.each(['history', 'fullHistory'] as const)('TabRouter with %s', (backBehavior) => {
  function renderTabs() {
    const state = {
      ...initialState,
      type: 'tab' as const,
      routes: initialState.routeNames.map((name) => ({ name, key: name })),
    };
    const registry: RouterRegistry = new Map([
      ['root', entry(TabRouter({ backBehavior }), state.routeNames)],
    ]);
    return renderHook(() => useNavigationTreeReducer({ initialState: state, registry }));
  }

  test('adds browser visits for tab switches and traverses back for GO_BACK', async () => {
    const result = await renderTabs();
    expect(result.result.current.state.index).toBe(0);
    expect(browserEvents(result)).toEqual([
      expect.objectContaining({ op: 'replace', path: '/first' }),
    ]);

    await act(() => {
      result.result.current.handleAction({ type: 'NAVIGATE', payload: { name: 'second' } });
      result.result.current.handleAction({ type: 'NAVIGATE', payload: { name: 'first' } });
    });
    expect(result.result.current.state.index).toBe(0);
    expect(browserEvents(result)?.slice(1)).toEqual([
      expect.objectContaining({ op: 'push', path: '/second' }),
      expect.objectContaining({ op: 'push', path: '/first' }),
    ]);

    await act(() => result.result.current.handleAction({ type: 'GO_BACK' }));
    expect(result.result.current.state.index).toBe(1);
    expect(browserEvents(result)?.slice(-2)).toEqual([
      expect.objectContaining({ op: 'go', delta: -1 }),
      expect.objectContaining({ op: 'replace', path: '/second' }),
    ]);
  });

  test('restores tabs on browser Back and Forward without creating more visits', async () => {
    const result = await renderTabs();
    const first = browserEvents(result)![0]!;
    expect(first).toMatchObject({ op: 'replace', path: '/first' });

    await act(() =>
      result.result.current.handleAction({ type: 'JUMP_TO', payload: { name: 'second' } })
    );
    const second = browserEvents(result)!.at(-1)!;
    expect(second).toMatchObject({ op: 'push', path: '/second' });
    const count = browserEvents(result)!.length;

    for (const [event, index] of [
      [first, 0],
      [second, 1],
    ] as const) {
      if (event.op === 'go') throw new Error('Expected an entry ID and path.');
      await act(() =>
        result.result.current.processIntent({
          type: 'BROWSER_HISTORY_CHANGED',
          actionId: 0,
          payload: { id: event.entryId, path: event.path },
        })
      );
      expect(result.result.current.state.index).toBe(index);
      expect(browserEvents(result)).toHaveLength(count);
    }
  });

  test('updates the current entry when changing tab params', async () => {
    const result = await renderTabs();
    expect(browserEvents(result)).toHaveLength(1);

    await act(() =>
      result.result.current.handleAction({
        type: 'SET_PARAMS',
        payload: { params: { sort: 'recent' } },
      })
    );
    expect(result.result.current.state.routes[0]?.params).toEqual({ sort: 'recent' });
    expect(browserEvents(result)?.slice(1)).toEqual([
      expect.objectContaining({ op: 'replace', path: '/first' }),
    ]);
  });
});

test('seeds the report with a replace for the initial entry', async () => {
  const result = await renderReducer();

  expect(browserEvents(result)).toEqual([
    {
      id: 0,
      type: 'browser-history',
      op: 'replace',
      entryId: expect.stringMatching(/:0$/),
      path: '/first',
    },
  ]);
});

test('emits a push after an action that grows the stack', async () => {
  const result = await renderReducer();

  await act(() =>
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'second' },
    })
  );

  expect(result.result.current.state.routes).toHaveLength(2);
  expect(browserEvents(result)?.at(-1)).toEqual({
    id: expect.any(Number),
    type: 'browser-history',
    op: 'push',
    entryId: expect.stringMatching(/:1$/),
    path: '/second',
  });
});

test('emits one push per action in a batch', async () => {
  const result = await renderReducer();

  await act(() => {
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'second' },
    });
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'third' },
    });
  });

  expect(browserEvents(result)?.filter((event) => event.op === 'push')).toEqual([
    expect.objectContaining({ op: 'push', path: '/second' }),
    expect.objectContaining({ op: 'push', path: '/third' }),
  ]);
});

test('browser Back opens User 7 after a push moves User 42 by screen getId', async () => {
  const state = {
    ...initialState,
    routeNames: ['index', 'users/[id]'],
    routes: [{ key: 'index', name: 'index', path: '/' }],
  };
  const router = ExpoStackRouter({});
  const stackRegistry: RouterRegistry = new Map([
    [
      'root',
      entry(
        {
          ...router,
          getStateForAction: (state, action, options) =>
            router.getStateForAction(state, action, {
              ...options,
              routeGetIdList: { 'users/[id]': ({ params }) => params?.id },
            }),
        },
        state.routeNames
      ),
    ],
  ]);
  const result = await renderHook(() =>
    useNavigationTreeReducer({ initialState: state, registry: stackRegistry })
  );

  await act(() => {
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'users/[id]', params: { id: '42' } },
    });
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'users/[id]', params: { id: '7' } },
    });
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'users/[id]', params: { id: '42' } },
    });
  });
  expect(browserEvents(result)).toEqual([
    expect.objectContaining({ op: 'replace', path: '/' }),
    expect.objectContaining({ op: 'push', path: '/users/42' }),
    expect.objectContaining({ op: 'push', path: '/users/7' }),
    expect.objectContaining({ op: 'push', path: '/users/42' }),
  ]);
  const user7Entry = browserEvents(result)?.[2];
  assert(user7Entry?.op === 'push');

  await act(() =>
    result.result.current.processIntent({
      type: 'BROWSER_HISTORY_CHANGED',
      actionId: 0,
      payload: { id: user7Entry.entryId, path: '/users/7' },
    })
  );
  const { index, routes } = result.result.current.state;
  expect(routes[index]).toMatchObject({ name: 'users/[id]', params: { id: '7' } });
});

test('browser Back opens User 7 after a singular push', async () => {
  const state = {
    ...initialState,
    routeNames: ['index', 'users/[id]'],
    routes: [{ key: 'index', name: 'index', path: '/' }],
  };
  const stackRegistry: RouterRegistry = new Map([
    ['root', entry(ExpoStackRouter({}), state.routeNames)],
  ]);
  const result = await renderHook(() =>
    useNavigationTreeReducer({ initialState: state, registry: stackRegistry })
  );

  await act(() => {
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'users/[id]', params: { id: '42' } },
    });
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'users/[id]', params: { id: '7' } },
    });
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'users/[id]', params: { id: '42' }, singular: true },
    });
  });
  expect(browserEvents(result)).toEqual([
    expect.objectContaining({ op: 'replace', path: '/' }),
    expect.objectContaining({ op: 'push', path: '/users/42' }),
    expect.objectContaining({ op: 'push', path: '/users/7' }),
    expect.objectContaining({ op: 'push', path: '/users/42' }),
  ]);
  const user7Entry = browserEvents(result)?.[2];
  assert(user7Entry?.op === 'push');

  await act(() =>
    result.result.current.processIntent({
      type: 'BROWSER_HISTORY_CHANGED',
      actionId: 0,
      payload: { id: user7Entry.entryId, path: '/users/7' },
    })
  );
  const { index, routes } = result.result.current.state;
  expect(routes[index]).toMatchObject({ name: 'users/[id]', params: { id: '7' } });
});

// See "Singular pushes on web" in docs/pages/router/advanced/stack.mdx.
describe('known limitation of Back after a singular push on web', () => {
  test('a second browser Back restores User 42 after a singular push', async () => {
    const state = {
      ...initialState,
      key: 'navigator:root',
      routeKeySeq: 1,
      routeNames: ['index', 'users/[id]'],
      routes: [{ key: 'index:0', name: 'index', path: '/' }],
    };
    const stackRegistry: RouterRegistry = new Map([
      ['navigator:root', entry(ExpoStackRouter({}), state.routeNames)],
    ]);
    const result = await renderHook(() =>
      useNavigationTreeReducer({ initialState: state, registry: stackRegistry })
    );

    await act(() => {
      result.result.current.handleAction({
        type: 'PUSH',
        payload: { name: 'users/[id]', params: { id: '42' } },
      });
      result.result.current.handleAction({
        type: 'PUSH',
        payload: { name: 'users/[id]', params: { id: '7' } },
      });
    });
    const user42Entry = browserEvents(result)?.[1];
    const user7Entry = browserEvents(result)?.[2];
    assert(user42Entry?.op === 'push');
    assert(user7Entry?.op === 'push');

    await act(() =>
      result.result.current.handleAction({
        type: 'PUSH',
        payload: { name: 'users/[id]', params: { id: '42' }, singular: true },
      })
    );
    await act(() =>
      result.result.current.processIntent({
        type: 'BROWSER_HISTORY_CHANGED',
        actionId: 0,
        payload: { id: user7Entry.entryId, path: '/users/7' },
      })
    );
    expect(result.result.current.state).toMatchObject({
      index: 2,
      routes: [
        { name: 'index' },
        { key: 'users/[id]:1', params: { id: '42' } },
        { params: { id: '7' } },
      ],
    });

    await act(() =>
      result.result.current.processIntent({
        type: 'BROWSER_HISTORY_CHANGED',
        actionId: 0,
        payload: { id: user42Entry.entryId, path: '/users/42' },
      })
    );
    expect(result.result.current.state).toMatchObject({
      index: 1,
      routes: [{ name: 'index' }, { key: 'users/[id]:1', params: { id: '42' } }],
    });
  });

  test('router.back() follows the reordered stack and skips the earlier browser entry', async () => {
    const state = {
      ...initialState,
      routeNames: ['index', 'users/[id]'],
      routes: [{ key: 'index', name: 'index', path: '/' }],
    };
    const stackRegistry: RouterRegistry = new Map([
      ['root', entry(ExpoStackRouter({}), state.routeNames)],
    ]);
    const result = await renderHook(() =>
      useNavigationTreeReducer({ initialState: state, registry: stackRegistry })
    );
    const router = createImperativeRouter(
      (intent) => result.result.current.processIntent({ ...intent, actionId: 0 }),
      jest.fn()
    );

    await act(() => {
      result.result.current.handleAction({
        type: 'PUSH',
        payload: { name: 'users/[id]', params: { id: '42' } },
      });
      result.result.current.handleAction({
        type: 'PUSH',
        payload: { name: 'users/[id]', params: { id: '7' } },
      });
      result.result.current.handleAction({
        type: 'PUSH',
        payload: { name: 'users/[id]', params: { id: '42' }, singular: true },
      });
    });

    await act(() => router.back());
    expect(result.result.current.state).toMatchObject({
      index: 1,
      routes: [{ name: 'index' }, { params: { id: '7' } }],
    });
    expect(browserEvents(result)?.slice(-2)).toEqual([
      expect.objectContaining({ op: 'go', delta: -1 }),
      expect.objectContaining({ op: 'replace', path: '/users/7' }),
    ]);

    await act(() => router.back());
    expect(result.result.current.state).toMatchObject({ index: 0, routes: [{ name: 'index' }] });
    expect(browserEvents(result)?.slice(-2)).toEqual([
      expect.objectContaining({ op: 'go', delta: -2 }),
      expect.objectContaining({ op: 'replace', path: '/' }),
    ]);
  });

  test('browser Back restores duplicate routes pruned by a singular push', async () => {
    const state = {
      ...initialState,
      routeNames: ['detail', 'index'],
      routes: [{ key: 'original-detail', name: 'detail' }],
    };
    const stackRegistry: RouterRegistry = new Map([
      ['root', entry(ExpoStackRouter({}), state.routeNames)],
    ]);
    const result = await renderHook(() =>
      useNavigationTreeReducer({ initialState: state, registry: stackRegistry })
    );

    await act(() => {
      result.result.current.handleAction({ type: 'PUSH', payload: { name: 'detail' } });
      result.result.current.handleAction({ type: 'PUSH', payload: { name: 'index' } });
    });
    const detailEntry = browserEvents(result)?.[1];
    const indexEntry = browserEvents(result)?.[2];
    assert(detailEntry?.op === 'push');
    assert(indexEntry?.op === 'push');

    await act(() =>
      result.result.current.handleAction({
        type: 'PUSH',
        payload: { name: 'detail', singular: true },
      })
    );
    expect(browserEvents(result)?.at(-1)).toMatchObject({ op: 'push', path: '/detail' });
    expect(result.result.current.state).toMatchObject({
      index: 1,
      routes: [{ name: 'index' }, { name: 'detail' }],
    });

    await act(() =>
      result.result.current.processIntent({
        type: 'BROWSER_HISTORY_CHANGED',
        actionId: 0,
        payload: { id: indexEntry.entryId, path: '/index' },
      })
    );
    expect(result.result.current.state).toMatchObject({
      index: 2,
      routes: [{ key: 'original-detail' }, { name: 'detail' }, { name: 'index' }],
    });

    await act(() =>
      result.result.current.processIntent({
        type: 'BROWSER_HISTORY_CHANGED',
        actionId: 0,
        payload: { id: detailEntry.entryId, path: '/detail' },
      })
    );
    expect(result.result.current.state).toMatchObject({
      index: 1,
      routes: [{ key: 'original-detail' }, { name: 'detail' }],
    });
  });

  test('router.back() follows the stack pruned by a singular push', async () => {
    const state = {
      ...initialState,
      routeNames: ['detail', 'index'],
      routes: [{ key: 'original-detail', name: 'detail' }],
    };
    const stackRegistry: RouterRegistry = new Map([
      ['root', entry(ExpoStackRouter({}), state.routeNames)],
    ]);
    const result = await renderHook(() =>
      useNavigationTreeReducer({ initialState: state, registry: stackRegistry })
    );
    const router = createImperativeRouter(
      (intent) => result.result.current.processIntent({ ...intent, actionId: 0 }),
      jest.fn()
    );

    await act(() => {
      result.result.current.handleAction({ type: 'PUSH', payload: { name: 'detail' } });
      result.result.current.handleAction({ type: 'PUSH', payload: { name: 'index' } });
    });
    const indexEntry = browserEvents(result)?.[2];
    assert(indexEntry?.op === 'push');

    await act(() => {
      result.result.current.handleAction({
        type: 'PUSH',
        payload: { name: 'detail', singular: true },
      });
    });

    await act(() => router.back());
    expect(result.result.current.state).toMatchObject({ index: 0, routes: [{ name: 'index' }] });
    expect(browserEvents(result)?.slice(-2)).toEqual([
      expect.objectContaining({ op: 'go', delta: -1 }),
      expect.objectContaining({ op: 'replace', entryId: indexEntry.entryId, path: '/index' }),
    ]);
  });
});

test('restores a tracked entry on a browser change without browser commands', async () => {
  const result = await renderReducer();
  const initialEntryId = browserEvents(result)![0]!;
  await act(() =>
    result.result.current.handleAction({
      type: 'PUSH',
      payload: { name: 'second' },
    })
  );
  const eventsBefore = result.result.current.report!.events.length;

  await act(() =>
    result.result.current.processIntent({
      type: 'BROWSER_HISTORY_CHANGED',
      actionId: 0,
      payload: {
        id: initialEntryId.op === 'go' ? null : initialEntryId.entryId,
        path: '/first',
      },
    })
  );

  expect(result.result.current.state.routes).toEqual([{ key: 'first', name: 'first' }]);
  const newEvents = result.result.current.report!.events.slice(eventsBefore);
  expect(newEvents.map((event) => event.type)).toEqual(['removed-routes', 'action-dispatched']);

  await act(() =>
    result.result.current.processIntent({
      type: 'ACTION',
      actionId: 0,
      payload: { action: { type: 'PUSH', payload: { name: 'third' } } },
    })
  );
  expect(result.result.current.state.routes.map((route) => route.name)).toEqual(['first', 'third']);
  expect(browserEvents(result)?.at(-1)).toMatchObject({ op: 'push', path: '/third' });
});

test('prunes consumed browser history events', async () => {
  const result = await renderReducer();

  await act(() => result.result.current.consumeReportEvents([0]));

  expect(result.result.current.report).toBeUndefined();
});

test('lets the handling router push even when its history length is unchanged', async () => {
  const customRegistry: RouterRegistry = new Map([
    [
      'root',
      entry((state) => ({
        state: { ...state, routes: [{ key: 'second', name: 'second' }] },
        affectedRouteKey: 'second',
        browserHistory: { type: 'push' },
      })),
    ],
  ]);
  const result = await renderHook(() =>
    useNavigationTreeReducer({ initialState, registry: customRegistry })
  );
  await act(() => result.result.current.handleAction({ type: 'CUSTOM' }));
  expect(browserEvents(result)?.at(-1)).toEqual(
    expect.objectContaining({ op: 'push', path: '/second' })
  );
});

test('defaults to replacing when a custom router grows its state without requesting a push', async () => {
  const customRegistry: RouterRegistry = new Map([
    [
      'root',
      entry((state) => ({
        state: { ...state, index: 1, routes: [...state.routes, { key: 'second', name: 'second' }] },
        affectedRouteKey: 'second',
      })),
    ],
  ]);
  const result = await renderHook(() =>
    useNavigationTreeReducer({ initialState, registry: customRegistry })
  );
  await act(() => result.result.current.handleAction({ type: 'CUSTOM' }));
  expect(browserEvents(result)?.at(-1)).toEqual(
    expect.objectContaining({ op: 'replace', path: '/second' })
  );
});

test('pushes a browser entry for RESET when the stack index increases', async () => {
  const result = await renderReducer();
  await act(() =>
    result.result.current.handleAction({
      type: 'RESET',
      payload: {
        ...initialState,
        index: 1,
        routes: [...initialState.routes, { key: 'second', name: 'second' }],
      },
    })
  );
  expect(browserEvents(result)?.at(-1)).toEqual(
    expect.objectContaining({ op: 'push', path: '/second' })
  );
});

test('does not move browser history when a pop is prevented', async () => {
  const state = {
    ...initialState,
    index: 1,
    routes: [...initialState.routes, { key: 'second', name: 'second' }],
  };
  const result = await renderHook(() =>
    useNavigationTreeReducer({
      initialState: state,
      registry,
      routesWithRemovalPrevented: new Set(['second']),
    })
  );
  await act(() => result.result.current.handleAction({ type: 'GO_BACK' }));
  expect(result.result.current.state).toBe(state);
  expect(browserEvents(result)).toHaveLength(1);
  expect(result.result.current.report?.events.at(-1)?.type).toBe('prevented-routes');
});

test('uses the parent stack decision when focusing a hidden child removes the visible route', async () => {
  const child = { ...initialState, key: 'child' };
  const state = {
    ...initialState,
    index: 1,
    routes: [
      { key: 'first', name: 'first', state: child },
      { key: 'second', name: 'second' },
    ],
  };
  const parentRouter = StackRouter({});
  const childRouter = StackRouter({});
  const parentEntry = entry(parentRouter, initialState.routeNames);
  const childEntry = entry(childRouter, initialState.routeNames);
  const seed = { ...state, index: 0, routes: [state.routes[0]!] };
  const nestedRegistry: RouterRegistry = new Map<string, RouterRegistryEntry>([
    [
      'root',
      {
        ...parentEntry,
        getStateForRouteFocus: (state, key) =>
          parentRouter.getStateForRouteFocus(state as StackNavigationState<ParamListBase>, key),
      },
    ],
    ['child', { ...childEntry, shouldActionChangeFocus: childRouter.shouldActionChangeFocus }],
  ]);
  const result = await renderHook(() =>
    useNavigationTreeReducer({ initialState: seed, registry: nestedRegistry })
  );
  await act(() =>
    result.result.current.handleAction({
      type: 'PUSH',
      target: 'root',
      payload: { name: 'second' },
    })
  );
  await act(() =>
    result.result.current.handleAction({
      type: 'NAVIGATE',
      target: 'child',
      payload: { name: 'first' },
    })
  );
  expect(result.result.current.state.index).toBe(0);
  expect(browserEvents(result)?.slice(-2)).toEqual([
    expect.objectContaining({ op: 'go', delta: -1 }),
    expect.objectContaining({ op: 'replace', path: '/first' }),
  ]);
});

test('browser restoration discards history commands from an uncommitted destination', async () => {
  const commands: { id: number; op: string; entryId?: string; path?: string }[] = [];
  const seen = new Set<number>();
  const suspended = new Promise<void>(() => {});
  let processIntent: ReturnType<typeof useNavigationTreeReducer>['processIntent'];
  function Consumer() {
    const result = useNavigationTreeReducer({ initialState, registry });
    processIntent = result.processIntent;
    React.useLayoutEffect(() => {
      for (const event of result.report?.events ?? []) {
        if (event.type === 'browser-history' && !seen.has(event.id)) {
          seen.add(event.id);
          commands.push(event);
        }
      }
    }, [result.report]);
    if (result.state.routes[result.state.index]!.name === 'second') throw suspended;
    return null;
  }
  await render(
    <React.Suspense fallback={null}>
      <Consumer />
    </React.Suspense>
  );
  const firstEntryId = commands[0]!.entryId!;
  await act(() =>
    React.startTransition(() =>
      processIntent({
        type: 'ACTION',
        actionId: 0,
        payload: { action: { type: 'PUSH', payload: { name: 'second' } } },
      })
    )
  );
  expect(commands).toHaveLength(1);
  await act(() =>
    React.startTransition(() =>
      processIntent({
        type: 'BROWSER_HISTORY_CHANGED',
        actionId: 0,
        payload: { id: firstEntryId, path: '/first' },
      })
    )
  );
  expect(commands).toHaveLength(1);
});

test('reports the browser change actionId on the restored action', async () => {
  const result = await renderReducer();
  const initialEntry = browserEvents(result)![0]!;
  await act(() =>
    result.result.current.handleAction({ type: 'PUSH', payload: { name: 'second' } })
  );

  await act(() =>
    result.result.current.processIntent({
      type: 'BROWSER_HISTORY_CHANGED',
      payload: { id: initialEntry.op === 'go' ? null : initialEntry.entryId, path: '/first' },
      actionId: 7,
    })
  );

  expect(result.result.current.report!.events.at(-1)).toMatchObject({
    type: 'action-dispatched',
    actionId: 7,
  });
});

test('replaces the current entry when required screens are synced below the focused route', async () => {
  const stackRegistry: RouterRegistry = new Map([
    ['root', entry(ExpoStackRouter({}), initialState.routeNames)],
  ]);
  const result = await renderHook(() =>
    useNavigationTreeReducer({ initialState, registry: stackRegistry })
  );

  await act(() =>
    result.result.current.handleAction({
      type: 'SYNC_REQUIRED_SCREENS',
      payload: {
        routeKey: 'first',
        routes: [{ key: 'second-key', name: 'second' }],
        routeKeySeq: 1,
      },
    })
  );

  expect(result.result.current.state.routes.map((route) => route.key)).toEqual([
    'second-key',
    'first',
  ]);
  expect(browserEvents(result)?.map((event) => event.op)).toEqual(['replace', 'replace']);
});

test('ignores a required screens sync for a route that is no longer focused', async () => {
  const stackRegistry: RouterRegistry = new Map([
    ['root', entry(ExpoStackRouter({}), initialState.routeNames)],
  ]);
  const result = await renderHook(() =>
    useNavigationTreeReducer({ initialState, registry: stackRegistry })
  );
  await act(() => result.result.current.handleAction({ type: 'PUSH', payload: { name: 'third' } }));
  const state = result.result.current.state;

  await act(() =>
    result.result.current.handleAction({
      type: 'SYNC_REQUIRED_SCREENS',
      payload: {
        routeKey: 'first',
        routes: [{ key: 'second-key', name: 'second' }],
        routeKeySeq: 1,
      },
    })
  );

  expect(result.result.current.state).toBe(state);
});
