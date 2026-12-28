import {
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME,
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME,
} from '../../navigationParams';
import {
  CommonActions,
  RouterActionHandling,
  StackActions,
  type StackNavigationState,
  StackRouter as RNStackRouter,
} from '../../react-navigation/routers';
import { expectHandled } from '../../react-navigation/routers/__tests__/__fixtures__/expectHandled';
import { StackRouter, stackRouterOverride } from '../stack-router';

test('stackRouterOverride does not handle an action targeting another navigator', () => {
  const { getStateForAction } = stackRouterOverride(RNStackRouter({}));
  const state: StackNavigationState<{ index: undefined }> = {
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['index'],
    routes: [{ key: 'index:0', name: 'index' }],
  };

  const result = getStateForAction!(
    state,
    { ...CommonActions.navigate('index'), target: 'navigator:other' },
    { routeNames: ['index'], routeGetIdList: {} }
  );

  expect(result).toBe(RouterActionHandling.Unhandled);
});

test('same-route navigation preserves merge semantics without consuming another preload', () => {
  const router = StackRouter({});
  const childState = {
    stale: false as const,
    routeKeySeq: 0,
    type: 'stack' as const,
    key: 'navigator:0',
    index: 0,
    routeNames: ['index'],
    routes: [{ key: 'index:0', name: 'index' }],
  };
  const state: StackNavigationState<{
    '[id]': { id: string; filter?: string };
  }> = {
    stale: false,
    routeKeySeq: 2,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['[id]'],
    routes: [
      {
        key: '[id]:0',
        name: '[id]',
        params: { id: 'one', filter: 'recent' },
        state: childState,
      },
      { key: '[id]:1', name: '[id]', params: { id: 'preloaded' } },
    ],
  };

  const result = expectHandled(
    router.getStateForAction(
      state,
      CommonActions.navigate('[id]', { id: 'two' }, { merge: true }),
      { routeNames: ['[id]'], routeGetIdList: {} }
    )
  );

  expect(result.affectedRouteKey).toBe('[id]:2');
  expect(result.state.routes[result.state.index]!.params).toEqual({
    id: 'two',
    filter: 'recent',
  });
  expect(result.state.routes[0]!.state).toBe(childState);
  expect(result.state.routes[result.state.index]!.state).toBeUndefined();
  expect(result.state.routes).toContainEqual({ ...state.routes[1], isPreloaded: true });
});

test('same-route navigation attaches fresh trusted state', () => {
  const router = StackRouter({});
  const state: StackNavigationState<{ '[id]': { id: string } }> = {
    stale: false,
    routeKeySeq: 1,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['[id]'],
    routes: [
      {
        key: '[id]:0',
        name: '[id]',
        params: { id: 'one' },
        state: { routes: [{ name: 'stale' }] },
      },
    ],
  };

  const result = expectHandled(
    router.getStateForAction(
      state,
      {
        type: 'NAVIGATE',
        payload: {
          name: '[id]',
          params: { id: 'two' },
          state: {
            routes: [{ name: 'fresh' }],
            __internal__routerActionState: true,
          },
        },
      },
      { routeNames: ['[id]'], routeGetIdList: {} }
    )
  );

  expect(result.state.routes[0]!.state).toBe(state.routes[0]!.state);
  expect(result.state.routes[result.state.index]!.state).toEqual({
    routes: [{ name: 'fresh' }],
  });
});

test('marks routes after the focused route as preloaded', () => {
  const router = StackRouter({});
  const state: StackNavigationState<{ index: undefined; '[id]': { id: string } }> = {
    stale: false,
    routeKeySeq: 2,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['index', '[id]'],
    routes: [
      { key: 'index:0', name: 'index' },
      { key: '[id]:1', name: '[id]', params: { id: 'preloaded' } },
    ],
  };

  const result = router.getStateForRouteFocus(state, 'index:0');

  expect(result.routes[0]?.isPreloaded).toBeUndefined();
  expect(result.routes[1]?.isPreloaded).toBe(true);
});

test('places the newest preload first after the focused route', () => {
  const router = StackRouter({});
  const state: StackNavigationState<{ index: undefined; first: undefined; latest: undefined }> = {
    stale: false,
    routeKeySeq: 2,
    type: 'stack',
    key: 'navigator:root',
    index: 0,
    routeNames: ['index', 'first', 'latest'],
    routes: [
      { key: 'index:0', name: 'index' },
      { key: 'first:1', name: 'first', isPreloaded: true },
    ],
  };

  const result = expectHandled(
    router.getStateForAction(state, CommonActions.preload('latest'), {
      routeNames: ['index', 'first', 'latest'],
      routeGetIdList: {},
    })
  );

  expect(result.state.index).toBe(0);
  expect(result.state.routes).toEqual([
    { key: 'index:0', name: 'index' },
    { key: 'latest:2', name: 'latest', isPreloaded: true },
    { key: 'first:1', name: 'first', isPreloaded: true },
  ]);
});

describe('native preview identity', () => {
  const router = StackRouter({});
  const state: StackNavigationState<{
    index: undefined;
    detail: undefined;
    other: undefined;
  }> = {
    stale: false,
    type: 'stack',
    key: 'navigator:root',
    routeKeySeq: 4,
    index: 0,
    routeNames: ['index', 'detail', 'other'],
    routes: [
      { key: 'index:0', name: 'index' },
      { key: 'detail:1', name: 'detail' },
      { key: 'detail:2', name: 'detail' },
      { key: 'other:3', name: 'other' },
    ],
  };
  const options = { routeNames: state.routeNames, routeGetIdList: {} };

  it('promotes the exact native key among same-name preloads', () => {
    const result = expectHandled(
      router.getStateForAction(
        state,
        {
          type: 'NAVIGATE',
          payload: { ...{ name: 'detail', __internal__PreviewKey: 'detail:2' } },
        },
        options
      )
    );
    expect(result.affectedRouteKey).toBe('detail:2');
    expect(result.state.index).toBe(1);
    expect(result.state.routes.map((route) => route.key)).toEqual([
      'index:0',
      'detail:2',
      'detail:1',
      'other:3',
    ]);
    // Native already pushed the screen. The flag would also disable the back animation.
    expect(result.state.routes[1]!.params).not.toHaveProperty(
      '__internal_expo_router_no_animation'
    );
  });

  it.each(['missing', 'other:3'])(
    'uses ordinary navigation for an unowned or mismatched key %s',
    (key) => {
      const result = expectHandled(
        router.getStateForAction(
          state,
          {
            type: 'NAVIGATE',
            payload: { ...{ name: 'index', __internal__PreviewKey: key } },
          },
          options
        )
      );
      expect(result.affectedRouteKey).toBe('index:0');
      expect(result.state.index).toBe(0);
      expect(result.state.routes).toHaveLength(4);
      expect(result.state.routes[0]!.params ?? {}).not.toHaveProperty(
        '__internal_expo_router_no_animation'
      );
    }
  );
});

test('singular replace prunes before the targeted source and replaces the browser entry', () => {
  const { getStateForAction } = stackRouterOverride(RNStackRouter({}));
  const state: StackNavigationState<{ index: undefined; '[id]': { id: string } }> = {
    stale: false,
    type: 'stack',
    key: 'navigator:root',
    routeKeySeq: 6,
    index: 3,
    routeNames: ['index', '[id]'],
    routes: [
      { key: 'index:0', name: 'index' },
      { key: '[id]:1', name: '[id]', params: { id: 'target' } },
      { key: 'index:2', name: 'index' },
      { key: '[id]:3', name: '[id]', params: { id: 'target' } },
      { key: '[id]:4', name: '[id]', params: { id: 'target' }, isPreloaded: true },
      { key: '[id]:5', name: '[id]', params: { id: 'other' }, isPreloaded: true },
    ],
  };
  const replace = StackActions.replace('[id]', { id: 'target' });
  const action = {
    ...replace,
    target: 'navigator:root',
    source: 'index:2',
    payload: { ...replace.payload, singular: true },
  };

  const result = expectHandled(
    getStateForAction!(state, action, { routeNames: state.routeNames, routeGetIdList: {} })
  );

  expect(result.state.routes).toEqual([
    { key: 'index:0', name: 'index' },
    { key: '[id]:4', name: '[id]', params: { id: 'target' } },
    { key: '[id]:3', name: '[id]', params: { id: 'target' } },
    { key: '[id]:5', name: '[id]', params: { id: 'other' }, isPreloaded: true },
  ]);
  expect(result.state.index).toBe(2);
  expect(result.state.routeKeySeq).toBe(6);
  expect(result.affectedRouteKey).toBe('[id]:4');
  expect(result.browserHistory).toEqual({ type: 'replace' });
  expect(StackRouter({}).getBrowserHistoryForAction?.(state, result.state, action)).toEqual({
    type: 'replace',
  });
});

test('singular replace uses the params retained from the prepared route', () => {
  const state: StackNavigationState<{ index: undefined; detail: { group: string } }> = {
    stale: false,
    type: 'stack',
    key: 'navigator:root',
    routeKeySeq: 4,
    index: 2,
    routeNames: ['index', 'detail'],
    routes: [
      { key: 'index:0', name: 'index' },
      { key: 'detail:1', name: 'detail', params: { group: 'x' } },
      { key: 'index:2', name: 'index' },
      { key: 'detail:3', name: 'detail', params: { group: 'x' }, isPreloaded: true },
    ],
  };
  const replace = StackActions.replace('detail');
  const action = {
    ...replace,
    payload: {
      ...replace.payload,
      singular: (_name: string, params: object) => Reflect.get(params, 'group'),
    },
  };

  const result = expectHandled(
    StackRouter({}).getStateForAction(state, action, {
      routeNames: state.routeNames,
      routeGetIdList: {},
    })
  );

  expect(result.state.routes).toEqual([
    { key: 'index:0', name: 'index' },
    { key: 'detail:3', name: 'detail', params: { group: 'x' } },
  ]);
  expect(result.state.index).toBe(1);
  expect(result.browserHistory).toEqual({ type: 'replace' });
});

test('replace applies new params and keeps the prepared zoom screen ID for the same source', () => {
  const router = StackRouter({});
  const state: StackNavigationState<{
    index: undefined;
    detail: {
      tab: string;
      [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: string;
      [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME]: string;
    };
  }> = {
    stale: false,
    type: 'stack',
    key: 'navigator:root',
    routeKeySeq: 2,
    index: 0,
    routeNames: ['index', 'detail'],
    routes: [
      { key: 'index:0', name: 'index' },
      {
        key: 'detail:1',
        name: 'detail',
        isPreloaded: true,
        params: {
          tab: 'overview',
          [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'source',
          [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME]: 'detail:1',
        },
      },
    ],
  };

  const result = expectHandled(
    router.getStateForAction(
      state,
      StackActions.replace('detail', {
        tab: 'activity',
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'source',
      }),
      { routeNames: state.routeNames, routeGetIdList: {} }
    )
  );

  expect(result.state.routes).toEqual([
    {
      key: 'detail:1',
      name: 'detail',
      params: {
        tab: 'activity',
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'source',
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME]: 'detail:1',
      },
    },
  ]);
});

test('replace does not keep the prepared zoom screen ID for a different source', () => {
  const router = StackRouter({});
  const state: StackNavigationState<{
    index: undefined;
    detail: {
      tab: string;
      [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: string;
      [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME]: string;
    };
  }> = {
    stale: false,
    type: 'stack',
    key: 'navigator:root',
    routeKeySeq: 2,
    index: 0,
    routeNames: ['index', 'detail'],
    routes: [
      { key: 'index:0', name: 'index' },
      {
        key: 'detail:1',
        name: 'detail',
        isPreloaded: true,
        params: {
          tab: 'overview',
          [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'source',
          [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME]: 'detail:1',
        },
      },
    ],
  };

  const result = expectHandled(
    router.getStateForAction(
      state,
      StackActions.replace('detail', {
        tab: 'activity',
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'other-source',
      }),
      { routeNames: state.routeNames, routeGetIdList: {} }
    )
  );

  expect(result.state.routes).toEqual([
    {
      key: 'detail:1',
      name: 'detail',
      params: {
        tab: 'activity',
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'other-source',
      },
    },
  ]);
});

test('popTo applies new params and keeps the prepared zoom screen ID for the same source', () => {
  const router = StackRouter({});
  const state: StackNavigationState<{
    index: undefined;
    detail: {
      tab: string;
      [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: string;
      [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME]: string;
    };
  }> = {
    stale: false,
    type: 'stack',
    key: 'navigator:root',
    routeKeySeq: 2,
    index: 0,
    routeNames: ['index', 'detail'],
    routes: [
      { key: 'index:0', name: 'index' },
      {
        key: 'detail:1',
        name: 'detail',
        isPreloaded: true,
        params: {
          tab: 'overview',
          [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'source',
          [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME]: 'detail:1',
        },
      },
    ],
  };

  const result = expectHandled(
    router.getStateForAction(
      state,
      StackActions.popTo('detail', {
        tab: 'activity',
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'source',
      }),
      { routeNames: state.routeNames, routeGetIdList: {} }
    )
  );

  expect(result.state.routes).toEqual([
    {
      key: 'detail:1',
      name: 'detail',
      params: {
        tab: 'activity',
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME]: 'source',
        [INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME]: 'detail:1',
      },
    },
  ]);
});
