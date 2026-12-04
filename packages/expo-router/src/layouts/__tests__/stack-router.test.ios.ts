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

test('stackRouterOverride adds a browser visit when a singular push prunes duplicate routes', () => {
  const { getStateForAction } = stackRouterOverride(RNStackRouter({}));
  const state: StackNavigationState<{ index: undefined; detail: undefined }> = {
    stale: false,
    routeKeySeq: 3,
    type: 'stack',
    key: 'navigator:root',
    index: 2,
    routeNames: ['index', 'detail'],
    routes: [
      { key: 'detail:0', name: 'detail' },
      { key: 'detail:1', name: 'detail' },
      { key: 'index:2', name: 'index' },
    ],
  };
  const push = StackActions.push('detail');
  const action = { ...push, payload: { ...push.payload, singular: true } };

  const result = expectHandled(
    getStateForAction!(state, action, { routeNames: state.routeNames, routeGetIdList: {} })
  );

  expect(result.state.index).toBe(1);
  expect(result.affectedRouteKey).toBe('detail:1');
  expect(result.browserHistory).toEqual({ type: 'push' });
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
