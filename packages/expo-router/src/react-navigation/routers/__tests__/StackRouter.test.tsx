import { describe, expect, jest, test } from '@jest/globals';

import {
  CommonActions,
  type CommonNavigationAction,
  extendRouterActions,
  type ParamListBase,
  RouterActionHandling,
  type RouterConfigOptions,
  StackActions,
  type StackActionType,
  StackRouter,
  type StackNavigationState,
} from '..';
import {
  INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME,
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME,
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME,
} from '../../../navigationParams';
import { createInitialState } from '../../core/createInitialState';
import { expectHandled } from './__fixtures__/expectHandled';

describe('state without router type', () => {
  const options: RouterConfigOptions = {
    routeNames: ['bar', 'baz'],
    routeGetIdList: { bar: ({ params }) => params?.id },
  };
  const createState = (index = 1): StackNavigationState<ParamListBase> => ({
    stale: false,
    routeKeySeq: 0,
    key: 'navigator:root',
    index,
    routeNames: options.routeNames,
    routes: [
      { key: 'bar', name: 'bar', params: { id: 'one' } },
      { key: 'baz', name: 'baz' },
    ],
  });

  test.each([
    StackActions.push('bar'),
    CommonActions.navigate('bar'),
    CommonActions.goBack(),
    CommonActions.preload('baz', { id: 'new' }),
    { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: options.routeNames } } as const,
  ])('$type returns stack state', (action) => {
    expect(
      expectHandled(StackRouter({}).getStateForAction(createState(), action, options)).state.type
    ).toBe('stack');
  });

  test('stamps stack state on route focus', () => {
    expect(StackRouter({}).getStateForRouteFocus(createState(0), 'baz').type).toBe('stack');
  });

  test('stamps complete RESET state', () => {
    const state = createState();
    const result = expectHandled(
      StackRouter({}).getStateForAction(
        state,
        CommonActions.reset({ ...state, index: 0, routes: [state.routes[0]!] }),
        options
      )
    );

    expect(result?.state.type).toBe('stack');
  });

  test('preserves the type from complete RESET state', () => {
    const state = createState();
    const result = expectHandled(
      StackRouter({}).getStateForAction(
        state,
        CommonActions.reset({ ...state, type: 'stack' }),
        options
      )
    );

    expect(result?.state.type).toBe('stack');
  });

  test('warns and ignores a partial RESET state', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const result = StackRouter({}).getStateForAction(
      createState(),
      CommonActions.reset({ routes: [{ name: 'bar' }] }),
      options
    );

    expect(result).toBe(RouterActionHandling.Unhandled);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('The RESET action payload must contain a complete navigation state.')
    );
    warn.mockRestore();
  });
});

test('getStateForDeclaredRoutes keeps focus when an earlier active route is removed', () => {
  const state = {
    stale: false as const,
    routeKeySeq: 0,
    type: 'stack' as const,
    key: 'navigator:stack',
    index: 1,
    routeNames: ['removed', 'focused', 'preloaded'],
    routes: [
      { key: 'removed', name: 'removed' },
      { key: 'focused', name: 'focused' },
      { key: 'preloaded', name: 'preloaded' },
    ],
  };
  const result = StackRouter({}).getStateForDeclaredRoutes(state, ['focused', 'preloaded']);

  expect(result.index).toBe(0);
  expect(result.routes.map((route) => route.key)).toEqual(['focused', 'preloaded']);
});

test('gets state on route names change', () => {
  const router = StackRouter({});

  expect(
    expectHandled(
      router.getStateForAction(
        {
          index: 2,
          key: 'navigator:stack',
          routeNames: ['bar', 'baz', 'qux'],
          routes: [
            { key: 'bar-test', name: 'bar' },
            { key: 'baz-test', name: 'baz', params: { answer: 42 } },
            { key: 'qux-test', name: 'qux', params: { name: 'Jane' } },
          ],
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
        },
        { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: ['qux', 'baz', 'foo', 'fiz'] } },
        {
          routeNames: ['qux', 'baz', 'foo', 'fiz'],
          routeGetIdList: {},
        }
      )
    ).state
  ).toEqual({
    index: 1,
    key: 'navigator:stack',
    routeNames: ['qux', 'baz', 'foo', 'fiz'],
    routes: [
      { key: 'baz-test', name: 'baz', params: { answer: 42 } },
      { key: 'qux-test', name: 'qux', params: { name: 'Jane' } },
    ],
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          index: 1,
          key: 'navigator:stack',
          routeNames: ['foo', 'bar'],
          routes: [
            { key: 'foo-test', name: 'foo' },
            { key: 'bar-test', name: 'bar' },
          ],
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
        },
        { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: ['baz', 'qux'] } },
        {
          routeNames: ['baz', 'qux'],
          routeGetIdList: {},
        }
      )
    ).state
  ).toEqual({
    index: 0,
    key: 'navigator:stack',
    routeNames: ['baz', 'qux'],
    routes: [{ key: 'baz:stack-0', name: 'baz' }],
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
  });
});

test('gets state on route names change with initialRouteName', () => {
  const router = StackRouter({ initialRouteName: 'qux' });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          index: 1,
          key: 'navigator:stack',
          routeNames: ['foo', 'bar'],
          routes: [
            { key: 'foo-test', name: 'foo' },
            { key: 'bar-test', name: 'bar' },
          ],
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
        },
        { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: ['baz', 'qux'] } },
        {
          routeNames: ['baz', 'qux'],
          routeGetIdList: {},
        }
      )
    ).state
  ).toEqual({
    index: 0,
    key: 'navigator:stack',
    routeNames: ['baz', 'qux'],
    routes: [{ key: 'qux:stack-0', name: 'qux' }],
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
  });
});

test('returns the same complete stack state when route names already match', () => {
  const router = StackRouter({});
  const state = {
    ...createInitialState<StackNavigationState<ParamListBase>>({
      routeNames: ['bar', 'baz'],
      parentChain: 'test',
    }),
    type: 'stack' as const,
  };

  expect(
    expectHandled(
      router.getStateForAction(
        state,
        { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: ['bar', 'baz'] } },
        { routeNames: ['bar', 'baz'], routeGetIdList: {} }
      )
    ).state
  ).toBe(state);
});

test('promotes a surviving preloaded route when every active route is removed', () => {
  const router = StackRouter({});
  const state = {
    stale: false as const,
    routeKeySeq: 1,
    type: 'stack' as const,
    key: 'navigator:stack',
    index: 0,
    routeNames: ['active', 'preloaded', 'removed'],
    routes: [
      { key: 'active-test', name: 'active' },
      { key: 'preloaded-existing', name: 'preloaded' },
      { key: 'removed-test', name: 'removed' },
    ],
  };

  expect(
    expectHandled(
      router.getStateForAction(
        state,
        { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: ['preloaded', 'new'] } },
        { routeNames: ['preloaded', 'new'], routeGetIdList: {} }
      )
    ).state
  ).toEqual({
    ...state,
    index: 0,
    routeNames: ['preloaded', 'new'],
    routes: [{ key: 'preloaded-existing', name: 'preloaded' }],
  });
});

test('promotes a preloaded route that replaces the only active route', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:stack',
    index: 0,
    routeNames: ['home', 'login'],
    routes: [
      { key: 'login-test', name: 'login' },
      { key: 'home-preloaded', name: 'home' },
    ],
  };

  expect(
    expectHandled(
      router.getStateForAction(
        state,
        {
          type: 'ROUTE_NAMES_CHANGED',
          payload: { routeNames: ['home'], replacement: { name: 'home' } },
        },
        { routeNames: ['home'], routeGetIdList: {} }
      )
    ).state
  ).toEqual({
    ...state,
    index: 0,
    routeNames: ['home'],
    routes: [{ key: 'home-preloaded', name: 'home' }],
  });
});

test('promotes the preloaded route with the same ID as the redirect', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:stack',
    index: 1,
    routeNames: ['index', 'home', 'login'],
    routes: [
      { key: 'index-test', name: 'index' },
      { key: 'login-test', name: 'login' },
      { key: 'home-one', name: 'home', params: { id: 'one' } },
      { key: 'home-two', name: 'home', params: { id: 'two' } },
    ],
  };

  expect(
    expectHandled(
      router.getStateForAction(
        state,
        {
          type: 'ROUTE_NAMES_CHANGED',
          payload: {
            routeNames: ['index', 'home'],
            replacement: { name: 'home', params: { id: 'two', tab: 'new' }, redirect: true },
          },
        },
        { routeNames: ['index', 'home'], routeGetIdList: { home: ({ params }) => params?.id } }
      )
    ).state
  ).toEqual({
    ...state,
    index: 1,
    routeNames: ['index', 'home'],
    routes: [
      { key: 'index-test', name: 'index' },
      { key: 'home-two', name: 'home', params: { id: 'two', tab: 'new' } },
      { key: 'home-one', name: 'home', params: { id: 'one' }, isPreloaded: true },
    ],
  });
});

test('handles navigate action', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
          ],
        },
        CommonActions.navigate('qux', { answer: 42 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar' },
      {
        key: 'qux:0',
        name: 'qux',
        params: { answer: 42 },
      },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
          ],
        },
        CommonActions.navigate('baz', { answer: 42 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar' },
      { key: 'baz:0', name: 'baz', params: { answer: 42 } },
    ],
  });
});

test('updates params on navigate if already on the screen', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42, color: 'tomato' } },
          ],
        },
        CommonActions.navigate('bar', { answer: 96 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', params: { answer: 96 } },
    ],
  });
});

test('merges params on navigate when specified', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { color: 'tomato' } },
          ],
        },
        CommonActions.navigate('bar', { answer: 96 }, { merge: true }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', params: { answer: 96, color: 'tomato' } },
    ],
  });
});

test("doesn't navigate to nonexistent screen", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    router.getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 1,
        routeNames: ['baz', 'bar', 'qux'],
        routes: [
          { key: 'baz', name: 'baz' },
          { key: 'bar', name: 'bar' },
        ],
      },
      CommonActions.navigate('far', { answer: 42 }),
      options
    )
  ).toBe(RouterActionHandling.Unhandled);
});

test('ensures unique ID for navigate', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.foo,
      qux: ({ params }) => params?.fux,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 0,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [{ key: 'bar', name: 'bar' }],
        },
        CommonActions.navigate('bar', { foo: 'a' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 1,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'bar', name: 'bar' },
            { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
          ],
        },
        CommonActions.navigate('bar', { foo: 'a' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 1,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
            { key: 'bar', name: 'bar' },
          ],
        },
        CommonActions.navigate('bar', { foo: 'a' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 1,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'bar', name: 'bar' },
            { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
          ],
        },
        CommonActions.navigate('bar', { foo: 'b' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 2,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
      { key: 'bar:1', name: 'bar', params: { foo: 'b' } },
    ],
  });
});

test('ensure unique ID is only per route name for navigate', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      baz: ({ params }) => params?.foo,
      bar: ({ params }) => params?.foo,
      qux: ({ params }) => params?.test,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'qux-test', name: 'qux', params: { test: 'a' } },
            { key: 'baz-test', name: 'baz', params: { foo: 'a' } },
          ],
        },
        CommonActions.navigate('bar', { foo: 'a' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'qux-test', name: 'qux', params: { test: 'a' } },
      { key: 'baz-test', name: 'baz', params: { foo: 'a' } },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
    ],
  });
});

test('goes back to matching screen for navigate if pop: true', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
          ],
        },
        CommonActions.navigate({
          name: 'qux',
          params: { answer: 42 },
          pop: true,
        }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar' },
      {
        key: 'qux:0',
        name: 'qux',
        params: { answer: 42 },
      },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
          ],
        },
        CommonActions.navigate({
          name: 'baz',
          params: { answer: 42 },
          pop: true,
        }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [{ key: 'baz', name: 'baz', params: { answer: 42 } }],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 1,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42 } },
          ],
        },
        CommonActions.navigate({
          name: 'bar',
          params: { answer: 96 },
          pop: true,
        }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', params: { answer: 96 } },
    ],
  });
});

test('goes back to matching ID for navigate if pop: true', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.foo,
      qux: ({ params }) => params?.fux,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 1,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'bar', name: 'bar' },
            { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
          ],
        },
        CommonActions.navigate({
          name: 'bar',
          params: { foo: 'a' },
          pop: true,
        }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 3,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'bar', name: 'bar' },
            { key: 'bar-a', name: 'bar', params: { foo: 'a' } },
            { key: 'bar-b', name: 'bar', params: { foo: 'b' } },
            { key: 'bar-c', name: 'bar', params: { foo: 'c' } },
          ],
        },
        CommonActions.navigate({
          name: 'bar',
          params: { foo: 'b' },
          pop: true,
        }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'bar-a', name: 'bar', params: { foo: 'a' } },
      { key: 'bar-b', name: 'bar', params: { foo: 'b' } },
    ],
  });
});

test('handles go back action', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
          ],
        },
        CommonActions.goBack(),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [{ key: 'baz', name: 'baz' }],
  });

  expect(
    router.getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 0,
        routeNames: ['baz', 'bar', 'qux'],
        routes: [{ key: 'baz', name: 'baz' }],
      },
      CommonActions.goBack(),
      options
    )
  ).toBe(RouterActionHandling.Unhandled);
});

test('handles pop action', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
            { key: 'qux', name: 'qux' },
          ],
        },
        StackActions.pop(),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar' },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
            { key: 'qux', name: 'qux' },
          ],
        },
        StackActions.pop(2),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [{ key: 'baz', name: 'baz' }],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
            { key: 'qux', name: 'qux' },
          ],
        },
        StackActions.pop(4),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [{ key: 'baz', name: 'baz' }],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz-0', name: 'baz' },
            { key: 'bar-0', name: 'bar' },
            { key: 'qux-0', name: 'qux' },
          ],
        },
        {
          ...StackActions.pop(),
          target: 'navigator:root',
          source: 'bar-0',
        },
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz-0', name: 'baz' },
      { key: 'qux-0', name: 'qux' },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 4,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz-0', name: 'baz' },
            { key: 'bar-0', name: 'bar' },
            { key: 'qux-0', name: 'qux' },
            { key: 'quy-0', name: 'quy' },
            { key: 'quz-0', name: 'quz' },
          ],
        },
        {
          ...StackActions.pop(2),
          target: 'navigator:root',
          source: 'qux-0',
        },
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz-0', name: 'baz' },
      { key: 'quy-0', name: 'quy' },
      { key: 'quz-0', name: 'quz' },
    ],
  });

  expect(
    router.getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 0,
        routeNames: ['baz', 'bar', 'qux'],
        routes: [{ key: 'baz-0', name: 'baz' }],
      },
      StackActions.pop(),
      options
    )
  ).toBe(RouterActionHandling.Unhandled);
});

test('handles pop to top action', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
            { key: 'qux', name: 'qux' },
          ],
        },
        StackActions.popToTop(),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [{ key: 'baz', name: 'baz' }],
  });
});

test('replaces focused screen with replace', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routes: [
            { key: 'foo', name: 'foo' },
            { key: 'bar', name: 'bar', params: { fruit: 'orange' } },
            { key: 'baz', name: 'baz' },
          ],
          routeNames: ['foo', 'bar', 'baz', 'qux'],
        },
        StackActions.replace('qux', { answer: 42 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routes: [
      { key: 'foo', name: 'foo' },
      { key: 'qux:0', name: 'qux', params: { answer: 42 } },
      { key: 'baz', name: 'baz', isPreloaded: true },
    ],
    routeNames: ['foo', 'bar', 'baz', 'qux'],
  });
});

test('replaces active screen with replace', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routes: [
            { key: 'foo', name: 'foo' },
            { key: 'bar', name: 'bar', params: { fruit: 'orange' } },
            { key: 'baz', name: 'baz' },
          ],
          routeNames: ['foo', 'bar', 'baz', 'qux'],
        },
        {
          ...StackActions.replace('qux', { answer: 42 }),
          source: 'baz',
        },
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routes: [
      { key: 'foo', name: 'foo' },
      { key: 'qux:0', name: 'qux', params: { answer: 42 } },
      { key: 'baz', name: 'baz', isPreloaded: true },
    ],
    routeNames: ['foo', 'bar', 'baz', 'qux'],
  });
});

test("handles replace if source key isn't present but target is not specified", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routes: [
            { key: 'foo', name: 'foo' },
            { key: 'bar', name: 'bar', params: { fruit: 'orange' } },
            { key: 'baz', name: 'baz' },
          ],
          routeNames: ['foo', 'bar', 'baz', 'qux'],
        },
        {
          ...StackActions.replace('qux', { answer: 42 }),
          source: 'magic',
        },
        options
      )
    ).state
  ).toEqual({
    index: 1,
    key: 'navigator:root',
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routes: [
      { key: 'foo', name: 'foo' },
      { key: 'qux:0', name: 'qux', params: { answer: 42 } },
      { key: 'baz', name: 'baz', isPreloaded: true },
    ],
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
  });
});

test("doesn't handle replace if source key isn't present when target is specified", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routeGetIdList: {},
  };

  expect(
    router.getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 1,
        routes: [
          { key: 'foo', name: 'foo' },
          { key: 'bar', name: 'bar', params: { fruit: 'orange' } },
          { key: 'baz', name: 'baz' },
        ],
        routeNames: ['foo', 'bar', 'baz', 'qux'],
      },
      {
        ...StackActions.replace('qux', { answer: 42 }),
        source: 'magic',
        target: 'navigator:root',
      },
      options
    )
  ).toBe(RouterActionHandling.Unhandled);
});

test("doesn't handle replace if screen to replace with isn't present", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routeGetIdList: {},
  };

  expect(
    router.getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 1,
        routes: [
          { key: 'foo', name: 'foo' },
          { key: 'bar', name: 'bar', params: { fruit: 'orange' } },
          { key: 'baz', name: 'baz' },
        ],
        routeNames: ['foo', 'bar', 'baz', 'qux'],
      },
      {
        ...StackActions.replace('nonexistent', { answer: 42 }),
        source: 'magic',
      },
      options
    )
  ).toBe(RouterActionHandling.Unhandled);
});

test('handles push action', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [{ key: 'bar', name: 'bar' }],
        },
        StackActions.push('baz'),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'baz:0', name: 'baz', params: undefined },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [{ key: 'bar', name: 'bar' }],
        },
        StackActions.push('baz', { bar: 29 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'baz:0', name: 'baz', params: { bar: 29 } },
    ],
  });

  expect(
    router.getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 2,
        routeNames: ['baz', 'bar', 'qux'],
        routes: [{ key: 'bar', name: 'bar' }],
      },
      StackActions.push('unknown'),
      options
    )
  ).toBe(RouterActionHandling.Unhandled);
});

test("doesn't push nonexistent screen", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    router.getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 1,
        routeNames: ['baz', 'bar', 'qux'],
        routes: [
          { key: 'baz', name: 'baz' },
          { key: 'bar', name: 'bar' },
        ],
      },
      StackActions.push('far', { answer: 42 }),
      options
    )
  ).toBe(RouterActionHandling.Unhandled);
});

test('ensures unique ID for push', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.foo,
      qux: ({ params }) => params?.fux,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 0,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [{ key: 'bar', name: 'bar' }],
        },
        StackActions.push('bar', { foo: 'a' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 1,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'bar', name: 'bar' },
            { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
          ],
        },
        StackActions.push('bar', { foo: 'a' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 1,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'bar', name: 'bar' },
            { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
          ],
        },
        StackActions.push('bar', { foo: 'b' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 2,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
      { key: 'bar:1', name: 'bar', params: { foo: 'b' } },
    ],
  });
});

test('ensure unique ID is only per route name for push', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      baz: ({ params }) => params?.foo,
      bar: ({ params }) => params?.foo,
      qux: ({ params }) => params?.test,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'qux-test', name: 'qux', params: { test: 'a' } },
            { key: 'baz-test', name: 'baz', params: { foo: 'a' } },
          ],
        },
        StackActions.push('bar', { foo: 'a' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'qux-test', name: 'qux', params: { test: 'a' } },
      { key: 'baz-test', name: 'baz', params: { foo: 'a' } },
      { key: 'bar:0', name: 'bar', params: { foo: 'a' } },
    ],
  });
});

test('adds path on navigate if provided', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42 } },
          ],
        },

        CommonActions.navigate({
          name: 'bar',
          path: '/foo/bar',
        }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', path: '/foo/bar' },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42 }, path: '/foo/bar' },
          ],
        },
        CommonActions.navigate({
          name: 'bar',
          params: { fruit: 'orange' },
          path: '/foo/baz',
        }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      {
        key: 'bar',
        name: 'bar',
        params: { fruit: 'orange' },
        path: '/foo/baz',
      },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 0,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [{ key: 'bar', name: 'bar', params: { answer: 42 } }],
        },
        CommonActions.navigate({
          name: 'baz',
          path: '/foo/bar',
        }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'bar', name: 'bar', params: { answer: 42 } },
      {
        key: 'baz:0',
        name: 'baz',
        path: '/foo/bar',
      },
    ],
  });
});

test("doesn't remove existing path on navigate if not provided", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', path: '/foo/bar' },
          ],
        },

        CommonActions.navigate({
          name: 'bar',
          params: { answer: 42 },
        }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', params: { answer: 42 }, path: '/foo/bar' },
    ],
  });
});

test('handles popTo action', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
          ],
        },
        StackActions.popTo('qux', { answer: 42 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      {
        key: 'qux:0',
        name: 'qux',
        params: { answer: 42 },
      },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar' },
          ],
        },
        StackActions.popTo('baz', { answer: 42 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [{ key: 'baz', name: 'baz', params: { answer: 42 } }],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42 } },
          ],
        },
        StackActions.popTo('bar', { answer: 96 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', params: { answer: 96 } },
    ],
  });
});

test("doesn't popTo to nonexistent screen", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    router.getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 1,
        routeNames: ['baz', 'bar', 'qux'],
        routes: [
          { key: 'baz', name: 'baz' },
          { key: 'bar', name: 'bar' },
        ],
      },
      StackActions.popTo('far', { answer: 42 }),
      options
    )
  ).toBe(RouterActionHandling.Unhandled);
});

test("doesn't merge params on popTo to an existing screen", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42 } },
            { key: 'qux', name: 'qux' },
          ],
        },
        StackActions.popTo('bar'),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', params: undefined },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42 } },
          ],
        },
        StackActions.popTo('bar', { fruit: 'orange' }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', params: { fruit: 'orange' } },
    ],
  });
});

test('merges params on popTo to an existing screen if merge: true', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42 } },
            { key: 'qux', name: 'qux' },
          ],
        },

        StackActions.popTo('bar', {}, { merge: true }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', params: { answer: 42 } },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42 } },
          ],
        },
        StackActions.popTo('bar', { fruit: 'orange' }, { merge: true }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      {
        key: 'bar',
        name: 'bar',
        params: { fruit: 'orange', answer: 42 },
      },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz', params: { test: 99 } },
            { key: 'bar', name: 'bar', params: { answer: 42 } },
          ],
        },
        StackActions.popTo('baz', { color: 'black' }, { merge: true }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      {
        key: 'baz',
        name: 'baz',
        params: { test: 99, color: 'black' },
      },
    ],
  });
});

test("handles popTo if source key isn't present but target is not specified", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routes: [
            { key: 'foo', name: 'foo' },
            { key: 'bar', name: 'bar', params: { fruit: 'orange' } },
            { key: 'baz', name: 'baz' },
          ],
          routeNames: ['foo', 'bar', 'baz', 'qux'],
        },
        {
          ...StackActions.popTo('qux', { answer: 42 }),
          source: 'magic',
        },
        options
      )
    ).state
  ).toEqual({
    index: 1,
    key: 'navigator:root',
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routes: [
      { key: 'foo', name: 'foo' },
      { key: 'qux:0', name: 'qux', params: { answer: 42 } },
      { key: 'baz', name: 'baz', isPreloaded: true },
    ],
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
  });
});

test('handles popTo when source and target match a route', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 2,
          routes: [
            { key: 'foo', name: 'foo' },
            { key: 'bar', name: 'bar', params: { fruit: 'orange' } },
            { key: 'baz', name: 'baz' },
          ],
          routeNames: ['foo', 'bar', 'baz', 'qux'],
        },
        {
          ...StackActions.popTo('qux', { answer: 42 }),
          source: 'bar',
          target: 'navigator:root',
        },
        options
      )
    ).state
  ).toEqual({
    index: 1,
    key: 'navigator:root',
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routes: [
      { key: 'foo', name: 'foo' },
      { key: 'qux:0', name: 'qux', params: { answer: 42 } },
    ],
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
  });
});

test("doesn't handle popTo if source key isn't present when target is specified", () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['foo', 'bar', 'baz', 'qux'],
    routeGetIdList: {},
  };

  expect(
    router.getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 1,
        routes: [
          { key: 'foo', name: 'foo' },
          { key: 'bar', name: 'bar', params: { fruit: 'orange' } },
          { key: 'baz', name: 'baz' },
        ],
        routeNames: ['foo', 'bar', 'baz', 'qux'],
      },
      {
        ...StackActions.popTo('qux', { answer: 42 }),
        source: 'magic',
        target: 'navigator:root',
      },
      options
    )
  ).toBe(RouterActionHandling.Unhandled);
});

test('adds route to preloaded list with preload', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.answer,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          key: 'navigator:root',
          index: 2,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'bar', name: 'bar', params: { answer: 42 } },
            { key: 'qux', name: 'qux' },
          ],
        },

        CommonActions.preload('bar'),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      { key: 'bar', name: 'bar', params: { answer: 42 } },
      { key: 'qux', name: 'qux' },
      { key: 'bar:0', name: 'bar', params: undefined, isPreloaded: true },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            {
              key: 'bar-existing',
              name: 'bar',
              params: { answer: 42, toBe: 'notMerged' },
            },
            { key: 'baz', name: 'baz' },
          ],
        },

        CommonActions.preload('bar', { answer: 43 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      {
        key: 'bar-existing',
        name: 'bar',
        params: { answer: 42, toBe: 'notMerged' },
      },
      { key: 'baz', name: 'baz' },
      { key: 'bar:0', name: 'bar', params: { answer: 43 }, isPreloaded: true },
    ],
  });
});

test('selects the most recent matching visit without changing an untyped stack on preload', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    key: 'navigator:root',
    routeKeySeq: 0,
    index: 2,
    routeNames: ['bar', 'baz'],
    routes: [
      {
        key: 'bar-existing',
        name: 'bar',
        params: { answer: '42', mode: 'read' },
      },
      {
        key: 'bar-recent',
        name: 'bar',
        params: { answer: '42', mode: 'review' },
      },
      { key: 'baz', name: 'baz' },
    ],
  };

  const result = router.getStateForAction(
    state,
    CommonActions.preload('bar', { answer: '42', mode: 'edit' }),
    {
      routeNames: state.routeNames,
      routeGetIdList: { bar: ({ params }) => params?.answer },
    }
  );

  const handled = expectHandled(result);
  expect(handled.state).toBe(state);
  expect(handled.affectedRouteKey).toBe('bar-recent');
});

test('uses preloaded route when pushing a route with the same name', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 0,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            {
              key: 'bar-active',
              name: 'bar',
            },
            {
              key: 'bar-preloaded',
              name: 'bar',
            },
            { key: 'qux-some', name: 'qux' },
          ],
        },

        StackActions.push('qux'),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      {
        key: 'bar-active',
        name: 'bar',
      },
      { key: 'qux-some', name: 'qux', path: undefined, params: undefined },
      {
        key: 'bar-preloaded',
        name: 'bar',
        isPreloaded: true,
      },
    ],
  });

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'qux-active', name: 'qux' },
            {
              key: 'bar-active',
              name: 'bar',
            },
            {
              key: 'bar-preloaded',
              name: 'bar',
            },
            { key: 'qux-preloaded', name: 'qux' },
          ],
        },

        StackActions.push('qux'),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      {
        key: 'qux-active',
        name: 'qux',
      },
      {
        key: 'bar-active',
        name: 'bar',
      },
      { key: 'qux-preloaded', name: 'qux', path: undefined, params: undefined },
      {
        key: 'bar-preloaded',
        name: 'bar',
        isPreloaded: true,
      },
    ],
  });
});

test.each([StackActions.push('bar'), CommonActions.navigate('bar')])(
  '$type clears the marker when promoting a preloaded route',
  (action) => {
    const router = StackRouter({});
    const state: StackNavigationState<ParamListBase> = {
      stale: false,
      routeKeySeq: 0,
      type: 'stack',
      key: 'navigator:root',
      index: 0,
      routeNames: ['baz', 'bar'],
      routes: [
        { key: 'baz', name: 'baz' },
        { key: 'bar-preloaded', name: 'bar', isPreloaded: true },
      ],
    };

    const result = expectHandled(
      router.getStateForAction(state, action, {
        routeNames: state.routeNames,
        routeGetIdList: {},
      })
    );

    const focusedRoute = result.state.routes[result.state.index]!;
    expect(focusedRoute.key).toBe('bar-preloaded');
    expect(focusedRoute.isPreloaded).toBeUndefined();
  }
);

test('uses preloaded route when pushing a route with the same ID', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.answer,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 0,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            {
              key: 'qux:0',
              name: 'qux',
            },
            {
              key: 'bar:0',
              params: {
                answer: 41,
              },
              name: 'bar',
            },
          ],
        },

        StackActions.push('bar', { answer: 41 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'qux:0', name: 'qux' },
      {
        key: 'bar:0',
        params: {
          answer: 41,
        },
        name: 'bar',
      },
    ],
  });
});

test('partitions active history from multiple preloaded routes', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['a', 'b', 'p1', 'p2', 'c'],
    routeGetIdList: {},
  };
  const state = {
    stale: false as const,
    routeKeySeq: 0,
    type: 'stack' as const,
    key: 'navigator:root',
    index: 1,
    routeNames: options.routeNames,
    routes: [
      { key: 'a-key', name: 'a', state: { index: 0, routes: [] } },
      { key: 'b-key', name: 'b' },
      { key: 'p1-key', name: 'p1', params: { preload: 1 } },
      { key: 'p2-key', name: 'p2', params: { preload: 2 } },
    ],
  };

  const pushedState = expectHandled(
    router.getStateForAction(state, StackActions.push('p2', { preload: 2 }), options)
  ).state;
  expect(pushedState?.index).toBe(2);
  expect(pushedState?.routes.map((route) => route.key)).toEqual([
    'a-key',
    'b-key',
    'p2-key',
    'p1-key',
  ]);
  expect(pushedState?.routes[2]?.isPreloaded).toBeUndefined();
  expect(pushedState?.routes[3]?.isPreloaded).toBe(true);

  const navigatedState = expectHandled(
    router.getStateForAction(
      state,
      CommonActions.navigate({ name: 'p2', params: { preload: 2 }, pop: true }),
      options
    )
  ).state;
  expect(navigatedState?.index).toBe(2);
  expect(navigatedState?.routes.map((route) => route.key)).toEqual([
    'a-key',
    'b-key',
    'p2-key',
    'p1-key',
  ]);
  expect(navigatedState?.routes[2]?.isPreloaded).toBeUndefined();
  expect(navigatedState?.routes[3]?.isPreloaded).toBe(true);

  expect(
    expectHandled(router.getStateForAction(state, StackActions.push('c'), options)).state
  ).toEqual({
    ...state,
    routeKeySeq: 1,
    index: 2,
    routes: [
      state.routes[0],
      state.routes[1],
      { key: 'c:0', name: 'c', params: undefined },
      { ...state.routes[2], isPreloaded: true },
      { ...state.routes[3], isPreloaded: true },
    ],
  });

  expect(expectHandled(router.getStateForAction(state, StackActions.pop(), options)).state).toEqual(
    {
      ...state,
      index: 0,
      routes: [
        state.routes[0],
        { ...state.routes[2], isPreloaded: true },
        { ...state.routes[3], isPreloaded: true },
      ],
    }
  );
});

test('does not use preloaded route when pushing a route with different ID', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.answer,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 0,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            {
              key: 'qux:0',
              name: 'qux',
            },
            {
              key: 'bar-some',
              params: {
                answer: 42,
                toBe: 'notMerged',
              },
              name: 'bar',
            },
          ],
        },

        StackActions.push('bar', { answer: 41 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'qux:0', name: 'qux' },
      {
        key: 'bar:0',
        params: {
          answer: 41,
        },
        name: 'bar',
        path: undefined,
      },
      {
        key: 'bar-some',
        params: {
          answer: 42,
          toBe: 'notMerged',
        },
        name: 'bar',
        isPreloaded: true,
      },
    ],
  });
});

test('replaces with a fresh route when the preloaded catch-all has different segments', () => {
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['home', 'docs/[...parts]'],
    routes: [
      { key: 'home', name: 'home' },
      { key: 'prepared', name: 'docs/[...parts]', params: { parts: ['a/b'] }, isPreloaded: true },
    ],
  };
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      state,
      StackActions.replace('docs/[...parts]', { parts: ['a', 'b'] }),
      {
        routeNames: state.routeNames,
        routeGetIdList: {},
      }
    )
  );

  expect(result.state.routes).toEqual([
    { key: 'docs/[...parts]:0', name: 'docs/[...parts]', params: { parts: ['a', 'b'] } },
    { key: 'prepared', name: 'docs/[...parts]', params: { parts: ['a/b'] }, isPreloaded: true },
  ]);
});

test('popTo creates a fresh route for a different path when getId returns undefined', () => {
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['home', 'users/[id]'],
    routes: [
      { key: 'home', name: 'home' },
      { key: 'prepared', name: 'users/[id]', params: { id: '42' }, isPreloaded: true },
    ],
  };
  const result = expectHandled(
    StackRouter({}).getStateForAction(state, StackActions.popTo('users/[id]', { id: '7' }), {
      routeNames: state.routeNames,
      routeGetIdList: { 'users/[id]': () => undefined },
    })
  );

  expect(result.state.routes).toEqual([
    { key: 'users/[id]:0', name: 'users/[id]', params: { id: '7' } },
    { key: 'prepared', name: 'users/[id]', params: { id: '42' }, isPreloaded: true },
  ]);
});

test('popTo reuses a prepared dynamic route when only query params differ', () => {
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['home', 'users/[id]'],
    routes: [
      { key: 'home', name: 'home' },
      {
        key: 'prepared',
        name: 'users/[id]',
        params: { id: '42', tab: 'overview' },
        isPreloaded: true,
      },
    ],
  };
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      state,
      StackActions.popTo('users/[id]', { id: '42', tab: 'activity' }),
      {
        routeNames: state.routeNames,
        routeGetIdList: {},
      }
    )
  );

  expect(result.state.routes).toEqual([
    { key: 'prepared', name: 'users/[id]', params: { id: '42', tab: 'activity' } },
  ]);
});

test('popTo reuses a prepared dynamic route when a numeric action param matches a URL param', () => {
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['home', 'users/[id]'],
    routes: [
      { key: 'home', name: 'home' },
      {
        key: 'prepared',
        name: 'users/[id]',
        params: { id: '42', tab: 'overview' },
        isPreloaded: true,
      },
    ],
  };
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      state,
      StackActions.popTo('users/[id]', { id: 42, tab: 'activity' }),
      {
        routeNames: state.routeNames,
        routeGetIdList: {},
      }
    )
  );

  expect(result.state.routes).toEqual([
    { key: 'prepared', name: 'users/[id]', params: { id: 42, tab: 'activity' } },
  ]);
});

test('push reuses a prepared layout when its nested route matches the preload target', () => {
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['home', 'users'],
    routes: [
      { key: 'home', name: 'home' },
      {
        key: 'prepared',
        name: 'users',
        isPreloaded: true,
        state: { routes: [{ key: 'user', name: '[id]', params: { id: '42' } }] },
      },
    ],
  };
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      state,
      {
        type: 'PUSH',
        payload: {
          name: 'users',
          preloadTarget: { routes: [{ name: '[id]', params: { id: '42' } }] },
        },
      },
      { routeNames: state.routeNames, routeGetIdList: {} }
    )
  );

  expect(result.state.routes).toEqual([
    { key: 'home', name: 'home' },
    {
      key: 'prepared',
      name: 'users',
      state: { routes: [{ key: 'user', name: '[id]', params: { id: '42' } }] },
    },
  ]);
});

test('push creates a fresh layout when its nested route differs from the preload target', () => {
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['home', 'users'],
    routes: [
      { key: 'home', name: 'home' },
      {
        key: 'prepared',
        name: 'users',
        isPreloaded: true,
        state: { routes: [{ key: 'user', name: '[id]', params: { id: '42' } }] },
      },
    ],
  };
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      state,
      {
        type: 'PUSH',
        payload: { name: 'users', preloadTarget: { routes: [{ name: 'settings' }] } },
      },
      { routeNames: state.routeNames, routeGetIdList: {} }
    )
  );

  expect(result.state.routes).toEqual([
    { key: 'home', name: 'home' },
    { key: 'users:0', name: 'users' },
    {
      key: 'prepared',
      name: 'users',
      isPreloaded: true,
      state: { routes: [{ key: 'user', name: '[id]', params: { id: '42' } }] },
    },
  ]);
});

test('uses preloaded route when replacing current route', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'qux', name: 'qux' },
            {
              key: 'bar-preloaded',
              name: 'bar',
              params: { answer: 42 },
            },
          ],
        },
        StackActions.replace('bar'),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      {
        key: 'bar-preloaded',
        name: 'bar',
        params: { answer: 42 },
      },
    ],
  });
});

test('clears prepared params on replace with an empty params object', () => {
  const zoomOptions = { __internal__zoomTransitionSourceId: 'source' };
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 0,
        routeNames: ['baz', 'bar'],
        routes: [
          { key: 'baz', name: 'baz' },
          {
            key: 'bar-preloaded',
            name: 'bar',
            path: '/bar',
            params: {
              answer: 42,
              [INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME]: 'preview',
              [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'source',
              [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME]: 'bar-preloaded',
            },
          },
        ],
      },
      {
        type: 'REPLACE',
        payload: {
          name: 'bar',
          params: {},
          ...zoomOptions,
          state: { routes: [{ name: 'child' }], __internal__routerActionState: true },
        },
      },
      { routeNames: ['baz', 'bar'], routeGetIdList: {} }
    )
  );

  expect(result.state.routes).toEqual([
    {
      key: 'bar-preloaded',
      name: 'bar',
      path: '/bar',
      params: {},
      state: { routes: [{ name: 'child' }] },
    },
  ]);
});

test('uses preloaded route with the same ID when replacing current route', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.answer,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'qux', name: 'qux' },
            {
              key: 'bar-preloaded',
              name: 'bar',
              params: { answer: 42 },
            },
          ],
        },
        StackActions.replace('bar', { answer: 42 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      {
        key: 'bar-preloaded',
        name: 'bar',
        params: { answer: 42 },
      },
    ],
  });
});

test('does not use preloaded route with different ID when replacing current route', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.answer,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'qux', name: 'qux' },
            {
              key: 'bar-preloaded',
              name: 'bar',
              params: { answer: 99 },
            },
          ],
        },
        StackActions.replace('bar', { answer: 42 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      {
        key: 'bar:0',
        name: 'bar',
        params: { answer: 42 },
      },
      {
        key: 'bar-preloaded',
        name: 'bar',
        params: { answer: 99 },
        isPreloaded: true,
      },
    ],
  });
});

test('uses preloaded route with the same name when popTo replaces current route', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'qux', name: 'qux' },
            {
              key: 'bar-preloaded',
              name: 'bar',
              params: { answer: 42 },
            },
          ],
        },
        StackActions.popTo('bar'),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      {
        key: 'bar-preloaded',
        name: 'bar',
        params: { answer: 42 },
      },
    ],
  });
});

test('shallow merges params when popTo replaces current route and merge is true', () => {
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 1,
        routeNames: ['baz', 'bar', 'qux'],
        routes: [
          { key: 'baz', name: 'baz' },
          { key: 'qux', name: 'qux' },
          {
            key: 'bar-preloaded',
            name: 'bar',
            params: { id: '42', filter: { order: 'latest', archived: true } },
          },
        ],
      },
      StackActions.popTo('bar', { filter: { order: 'oldest' } }, { merge: true }),
      { routeNames: ['baz', 'bar', 'qux'], routeGetIdList: {} }
    )
  );

  expect(result.state.routes).toEqual([
    { key: 'baz', name: 'baz' },
    { key: 'bar-preloaded', name: 'bar', params: { id: '42', filter: { order: 'oldest' } } },
  ]);
});

test('uses preloaded route with the same ID when popTo replaces current route', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.answer,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'qux', name: 'qux' },
            {
              key: 'bar-preloaded',
              name: 'bar',
              params: { answer: 42 },
            },
          ],
        },
        StackActions.popTo('bar', { answer: 42 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      {
        key: 'bar-preloaded',
        name: 'bar',
        params: { answer: 42 },
      },
    ],
  });
});

test('does not use preloaded route with different ID when popTo replaces current route', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['baz', 'bar', 'qux'],
    routeGetIdList: {
      bar: ({ params }) => params?.answer,
    },
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 1,
          routeNames: ['baz', 'bar', 'qux'],
          routes: [
            { key: 'baz', name: 'baz' },
            { key: 'qux', name: 'qux' },
            {
              key: 'bar-preloaded',
              name: 'bar',
              params: { answer: 99 },
            },
          ],
        },
        StackActions.popTo('bar', { answer: 42 }),
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['baz', 'bar', 'qux'],
    routes: [
      { key: 'baz', name: 'baz' },
      {
        key: 'bar:0',
        name: 'bar',
        params: { answer: 42 },
      },
      {
        key: 'bar-preloaded',
        name: 'bar',
        params: { answer: 99 },
        isPreloaded: true,
      },
    ],
  });
});

test('returns the created route key for push', () => {
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 0,
        routeNames: ['bar', 'baz'],
        routes: [{ key: 'bar', name: 'bar' }],
      },
      StackActions.push('baz'),
      { routeNames: ['bar', 'baz'], routeGetIdList: {} }
    )
  );

  expect(result?.affectedRouteKey).toBe('baz:0');
});

test('attaches trusted state to a pushed route', () => {
  const childState = { routes: [{ name: 'child' }], __internal__routerActionState: true as const };
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 0,
        routeNames: ['bar', 'baz'],
        routes: [{ key: 'bar', name: 'bar' }],
      },
      {
        type: 'PUSH',
        payload: { name: 'baz', state: childState },
      },
      { routeNames: ['bar', 'baz'], routeGetIdList: {} }
    )
  );

  expect(result?.state.routes[result.state.index ?? -1]?.state).toEqual({
    routes: [{ name: 'child' }],
  });
});

test('attaches trusted state when popping to an existing route', () => {
  const childState = { routes: [{ name: 'child' }], __internal__routerActionState: true as const };
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 1,
        routeNames: ['bar', 'baz'],
        routes: [
          { key: 'bar', name: 'bar' },
          { key: 'baz', name: 'baz' },
        ],
      },
      {
        type: 'POP_TO',
        payload: { name: 'bar', state: childState },
      },
      { routeNames: ['bar', 'baz'], routeGetIdList: {} }
    )
  );

  expect(result?.state.routes[0]?.state).toEqual({ routes: [{ name: 'child' }] });
});

test('returns the exact duplicate-name route key for navigate', () => {
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 2,
        routeNames: ['bar', 'baz'],
        routes: [
          { key: 'bar-a', name: 'bar', params: { id: 'a' } },
          { key: 'bar-b', name: 'bar', params: { id: 'b' } },
          { key: 'baz', name: 'baz' },
        ],
      },
      CommonActions.navigate('bar', { id: 'a' }),
      {
        routeNames: ['bar', 'baz'],
        routeGetIdList: { bar: ({ params }) => params?.id },
      }
    )
  );

  expect(result?.affectedRouteKey).toBe('bar-a');
});

test('returns the replacement key when replacing a non-focused route', () => {
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 1,
        routeNames: ['foo', 'bar', 'qux'],
        routes: [
          { key: 'foo', name: 'foo' },
          { key: 'bar', name: 'bar' },
        ],
      },
      { ...StackActions.replace('qux'), source: 'foo', target: 'navigator:root' },
      { routeNames: ['foo', 'bar', 'qux'], routeGetIdList: {} }
    )
  );

  expect(result?.affectedRouteKey).toBe('qux:0');
});

test('returns the exact route key for popTo', () => {
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 2,
        routeNames: ['bar', 'baz'],
        routes: [
          { key: 'bar-a', name: 'bar', params: { id: 'a' } },
          { key: 'bar-b', name: 'bar', params: { id: 'b' } },
          { key: 'baz', name: 'baz' },
        ],
      },
      StackActions.popTo('bar', { id: 'a' }),
      {
        routeNames: ['bar', 'baz'],
        routeGetIdList: { bar: ({ params }) => params?.id },
      }
    )
  );

  expect(result?.affectedRouteKey).toBe('bar-a');
});

test('returns the preloaded route key while focus remains elsewhere', () => {
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 0,
        routeNames: ['bar', 'baz'],
        routes: [{ key: 'baz', name: 'baz' }],
      },
      CommonActions.preload('bar'),
      { routeNames: ['bar', 'baz'], routeGetIdList: {} }
    )
  );

  expect(result?.state.routes[result.state.index ?? -1]?.key).toBe('baz');
  expect(result?.affectedRouteKey).toBe('bar:0');
});

test('attaches trusted state to a preloaded route without changing focus', () => {
  const childState = { routes: [{ name: 'child' }], __internal__routerActionState: true as const };
  const result = expectHandled(
    StackRouter({}).getStateForAction(
      {
        stale: false,
        routeKeySeq: 0,
        type: 'stack',
        key: 'navigator:root',
        index: 0,
        routeNames: ['bar', 'baz'],
        routes: [{ key: 'baz', name: 'baz' }],
      },
      {
        type: 'PRELOAD',
        payload: { name: 'bar', state: childState },
      },
      { routeNames: ['bar', 'baz'], routeGetIdList: {} }
    )
  );

  expect(result?.state.routes[result.state.index ?? -1]?.key).toBe('baz');
  expect(result?.state.routes.find((route) => route.name === 'bar')?.state).toEqual({
    routes: [{ name: 'child' }],
  });
});

test('removes routes by name while preserving the focused route instance', () => {
  const router = StackRouter({});
  const options: RouterConfigOptions = {
    routeNames: ['index', 'secret', 'other'],
    routeGetIdList: {},
  };

  expect(
    expectHandled(
      router.getStateForAction(
        {
          stale: false,
          routeKeySeq: 0,
          type: 'stack',
          key: 'navigator:root',
          index: 3,
          routeNames: ['index', 'secret', 'other'],
          routes: [
            { key: 'index', name: 'index' },
            { key: 'secret-old', name: 'secret' },
            { key: 'other', name: 'other' },
            { key: 'secret-current', name: 'secret' },
          ],
        },
        { type: 'REMOVE_ROUTES', payload: { routeNames: ['secret', 'other'] } },
        options
      )
    ).state
  ).toEqual({
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:root',
    index: 1,
    routeNames: ['index', 'secret', 'other'],
    routes: [
      { key: 'index', name: 'index' },
      { key: 'secret-current', name: 'secret' },
    ],
  });
});

test.each(['secret', 'nonExisting'])(
  'handles route %p removal without changing state when no history entries match',
  (name: string) => {
    const router = StackRouter({});
    const state = {
      stale: false as const,
      routeKeySeq: 0,
      type: 'stack' as const,
      key: 'navigator:root',
      index: 1,
      routeNames: ['index', 'secret'],
      routes: [
        { key: 'index', name: 'index' },
        { key: 'secret', name: 'secret' },
      ],
    };

    expect(
      expectHandled(
        router.getStateForAction(
          state,
          { type: 'REMOVE_ROUTES', payload: { routeNames: [name] } },
          {
            routeNames: state.routeNames,
            routeGetIdList: {},
          }
        )
      ).state
    ).toBe(state);
  }
);

test('getStateForDeclaredRoutes focuses the surviving top of the stack', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:stack',
    index: 2,
    routeNames: ['bar', 'baz', 'qux'],
    routes: [
      { key: 'bar-test', name: 'bar' },
      { key: 'baz-test', name: 'baz' },
      { key: 'qux-test', name: 'qux' },
    ],
  };

  // `qux` is the focused top; dropping it leaves `baz` on top, not `bar`.
  expect(router.getStateForDeclaredRoutes(state, ['bar', 'baz'])).toEqual({
    ...state,
    index: 1,
    routeNames: ['bar', 'baz'],
    routes: [state.routes[0], state.routes[1]],
  });
});

test('getStateForDeclaredRoutes shows the fallback route when every route is removed', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 3,
    type: 'stack',
    key: 'navigator:stack',
    index: 1,
    routeNames: ['bar', 'baz', 'qux'],
    routes: [
      { key: 'bar-test', name: 'bar' },
      { key: 'baz-test', name: 'baz' },
    ],
  };

  expect(router.getStateForDeclaredRoutes(state, ['qux'])).toEqual({
    stale: false,
    routeKeySeq: 4,
    type: 'stack',
    key: 'navigator:stack',
    index: 0,
    routeNames: ['qux'],
    routes: [{ key: 'qux:stack-3', name: 'qux' }],
  });
});

test('render and ROUTE_NAMES_CHANGED add the fallback route to a navigator that has no routes', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:stack',
    index: -1,
    routeNames: [],
    routes: [],
  };

  const expected = {
    stale: false,
    routeKeySeq: 2,
    type: 'stack',
    key: 'navigator:stack',
    index: 0,
    routeNames: ['home'],
    routes: [{ key: 'home:stack-1', name: 'home' }],
  };

  expect(router.getStateForDeclaredRoutes(state, ['home'])).toEqual(expected);
  expect(
    expectHandled(
      router.getStateForAction(
        state,
        { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: ['home'] } },
        { routeNames: ['home'], routeGetIdList: {} }
      )
    ).state
  ).toEqual(expected);
});

test('getStateForDeclaredRoutes focuses a preloaded route when no route is active', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:stack',
    index: -1,
    routeNames: [],
    routes: [{ key: 'home-preloaded', name: 'home', isPreloaded: true }],
  };

  expect(router.getStateForDeclaredRoutes(state, ['home'])).toEqual({
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:stack',
    index: 0,
    routeNames: ['home'],
    routes: [{ key: 'home-preloaded', name: 'home' }],
  });
});

test('ROUTE_NAMES_CHANGED leaves no focused route when no route is declared', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:stack',
    index: 0,
    routeNames: ['home'],
    routes: [{ key: 'home:stack-0', name: 'home' }],
  };

  expect(
    router.getStateForAction(
      state,
      { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: [] } },
      { routeNames: [], routeGetIdList: {} }
    )
  ).toEqual({
    state: {
      stale: false,
      routeKeySeq: 1,
      type: 'stack',
      key: 'navigator:stack',
      index: -1,
      routeNames: [],
      routes: [],
    },
    affectedRouteKey: undefined,
    browserHistory: undefined,
  });
});

test('render and ROUTE_NAMES_CHANGED agree when a stack screen is added', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:stack',
    index: 0,
    routeNames: ['home'],
    routes: [{ key: 'home:stack-0', name: 'home' }],
  };
  const expected = {
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:stack',
    index: 0,
    routeNames: ['home', 'settings'],
    routes: [{ key: 'home:stack-0', name: 'home' }],
  };

  const rendered = router.getStateForDeclaredRoutes(state, ['home', 'settings']);
  const stored = expectHandled(
    router.getStateForAction(
      state,
      { type: 'ROUTE_NAMES_CHANGED', payload: { routeNames: ['home', 'settings'] } },
      { routeNames: ['home', 'settings'], routeGetIdList: {} }
    )
  ).state;

  expect(rendered).toEqual(expected);
  expect(stored).toEqual(expected);
  expect(rendered.routes).toBe(state.routes);
});

test('getStateForDeclaredRoutes returns the same state when route declarations are unchanged', () => {
  const router = StackRouter({});
  const state = createInitialState<StackNavigationState<ParamListBase>>({
    routeNames: ['bar', 'baz'],
    parentChain: 'test',
  });

  expect(router.getStateForDeclaredRoutes(state, ['bar', 'baz'])).toBe(state);
});

test('returns the same action result when preload markers are already normalized', () => {
  const router = StackRouter({});
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    routeKeySeq: 0,
    type: 'stack',
    key: 'navigator:stack',
    index: 0,
    routeNames: ['bar', 'baz'],
    routes: [
      { key: 'bar', name: 'bar' },
      { key: 'baz', name: 'baz', isPreloaded: true },
    ],
  };

  const result = expectHandled(
    router.getStateForAction(
      state,
      { type: 'REMOVE_ROUTES', payload: { routeNames: ['missing'] } },
      { routeNames: state.routeNames, routeGetIdList: {} }
    )
  );

  expect(result.state).toBe(state);
});

test('does not reuse popped route keys', () => {
  const router = StackRouter({});
  const options = { routeNames: ['foo'], routeGetIdList: {} };
  const initial = createInitialState<StackNavigationState<ParamListBase>>({
    routeNames: ['foo'],
    parentChain: 'root',
  });
  const push = StackActions.push('foo');

  const firstPush = expectHandled(router.getStateForAction(initial, push, options)).state;
  const secondPush = expectHandled(router.getStateForAction(firstPush, push, options)).state;
  const popped = expectHandled(
    router.getStateForAction(secondPush, StackActions.pop(), options)
  ).state;
  const pushedAgain = expectHandled(router.getStateForAction(popped, push, options)).state;

  expect(pushedAgain.routes[2]!.key).not.toBe(secondPush.routes[2]!.key);
});

describe('extended stack router', () => {
  const options: RouterConfigOptions = { routeNames: ['index', 'second'], routeGetIdList: {} };
  const state: StackNavigationState<ParamListBase> = {
    stale: false,
    type: 'stack',
    key: 'navigator:root',
    routeKeySeq: 2,
    index: 1,
    routeNames: ['index', 'second'],
    routes: [
      { key: 'index:0', name: 'index' },
      { key: 'second:1', name: 'second' },
    ],
  };

  test('normalizes preload markers on the state returned by an extension', () => {
    const router = extendRouterActions(
      StackRouter,
      (state, action: StackActionType | CommonNavigationAction | { type: 'CUSTOM' }) => {
        if (action.type !== 'CUSTOM') {
          return RouterActionHandling.Delegate;
        }
        return {
          state: {
            ...state,
            index: 0,
            routes: state.routes.map((route) => ({ ...route, isPreloaded: true as const })),
          },
          affectedRouteKey: state.routes[state.index]?.key,
        };
      }
    )({});

    const result = expectHandled(router.getStateForAction(state, { type: 'CUSTOM' }, options));

    expect(result.state.routes[0]?.isPreloaded).toBeUndefined();
    expect(result.state.routes[1]?.isPreloaded).toBe(true);
  });
});
