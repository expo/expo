import {
  CommonActions,
  DrawerActions,
  DrawerRouter,
  StackActions,
  StackRouter,
  TabRouter,
} from '..';
import type { NavigationState } from '..';
import type { StackActionType } from '../StackRouter';
import { extendRouterActions } from '../extendRouter';
import { type CommonNavigationAction, RouterActionHandling } from '../types';
import { expectHandled } from './__fixtures__/expectHandled';

const options = { routeNames: ['index', 'details', 'final'], routeGetIdList: {} };
const stack = {
  stale: false,
  type: 'stack' as const,
  key: 'navigator:root',
  routeKeySeq: 0,
  index: 0,
  routeNames: options.routeNames,
  routes: [{ key: 'index', name: 'index' }],
} satisfies NavigationState;

test('stack pushes and pops describe browser traversal, excluding preloads and replacements', () => {
  const router = StackRouter({});
  const preloaded = expectHandled(
    router.getStateForAction(stack, CommonActions.preload('details'), options)
  );
  expect(preloaded.browserHistory).toBeUndefined();
  const first = expectHandled(
    router.getStateForAction(preloaded.state, StackActions.push('details'), options)
  );
  const second = expectHandled(
    router.getStateForAction(first.state, StackActions.push('final'), options)
  );
  expect(first.browserHistory).toEqual({ type: 'push' });
  expect(second.browserHistory).toEqual({ type: 'push' });
  expect(
    expectHandled(router.getStateForAction(second.state, StackActions.popToTop(), options))
      .browserHistory
  ).toMatchObject({ type: 'pop', count: 2 });
  expect(
    expectHandled(router.getStateForAction(second.state, CommonActions.goBack(), options))
      .browserHistory
  ).toMatchObject({ type: 'pop', count: 1 });
  expect(
    expectHandled(
      router.getStateForAction(
        second.state,
        CommonActions.navigate({ name: 'index', pop: true }),
        options
      )
    ).browserHistory
  ).toMatchObject({ type: 'pop', count: 2 });
  expect(
    expectHandled(router.getStateForAction(second.state, StackActions.replace('details'), options))
      .browserHistory
  ).toBeUndefined();
  expect(
    expectHandled(
      router.getStateForAction(second.state, CommonActions.setParams({ filter: 'recent' }), options)
    ).browserHistory
  ).toBeUndefined();
  expect(router.getStateForAction(stack, CommonActions.goBack(), options)).toBe(
    RouterActionHandling.Unhandled
  );
});

test('tabs with full history push each visit and pop one visit on back', () => {
  const router = TabRouter({ backBehavior: 'fullHistory' });
  const state = { ...stack, type: 'tab' } as const;
  const first = expectHandled(
    router.getStateForAction(state, CommonActions.navigate('details'), options)
  );
  const second = expectHandled(
    router.getStateForAction(first.state, CommonActions.navigate('index'), options)
  );
  expect(first.browserHistory).toEqual({ type: 'push' });
  expect(second.browserHistory).toEqual({ type: 'push' });
  expect(
    expectHandled(router.getStateForAction(second.state, CommonActions.goBack(), options))
      .browserHistory
  ).toMatchObject({ type: 'pop', count: 1 });
  expect(
    expectHandled(router.getStateForAction(second.state, CommonActions.preload('final'), options))
      .browserHistory
  ).toBeUndefined();
});

test('drawer open and back share a browser history entry even at the same URL', () => {
  const router = DrawerRouter({});
  const state = { ...stack, type: 'drawer' } as const;
  const opened = expectHandled(
    router.getStateForAction(state, DrawerActions.openDrawer(), options)
  );
  expect(opened.browserHistory).toEqual({ type: 'push' });
  expect(
    expectHandled(router.getStateForAction(opened.state, CommonActions.goBack(), options))
      .browserHistory
  ).toMatchObject({ type: 'pop', count: 1 });
  expect(
    expectHandled(router.getStateForAction(opened.state, DrawerActions.closeDrawer(), options))
      .browserHistory
  ).toMatchObject({ type: 'pop', count: 1 });
});

test('popTo switches routes and reuses the open drawer browser entry', () => {
  const router = DrawerRouter({ backBehavior: 'fullHistory' });
  const opened = expectHandled(
    router.getStateForAction({ ...stack, type: 'drawer' }, DrawerActions.openDrawer(), options)
  );

  const result = expectHandled(
    router.getStateForAction(opened.state, StackActions.popTo('details'), options)
  );

  expect(result.state.history).toEqual([
    { type: 'route', key: 'index' },
    { type: 'route', key: 'details:details' },
  ]);
  expect(result.browserHistory).toBeUndefined();
});

test('popTo pushes a browser entry when switching routes keeps a default-open drawer closed', () => {
  const router = DrawerRouter({ backBehavior: 'fullHistory', defaultStatus: 'open' });
  const closed = expectHandled(
    router.getStateForAction({ ...stack, type: 'drawer' }, DrawerActions.closeDrawer(), options)
  );

  const result = expectHandled(
    router.getStateForAction(closed.state, StackActions.popTo('details'), options)
  );

  expect(result.state.history).toContainEqual({ type: 'drawer', status: 'closed' });
  expect(result.browserHistory).toEqual({ type: 'push' });
});

test.each([
  [StackActions.push('index'), undefined],
  [CommonActions.navigate('index'), { type: 'push' }],
] as const)('promoting a singular stack route with %j returns %j', (action, browserHistory) => {
  const router = StackRouter({});
  const state = {
    ...stack,
    index: 2,
    routes: options.routeNames.map((name) => ({ key: name, name })),
  };
  const result = expectHandled(
    router.getStateForAction(state, action, {
      ...options,
      routeGetIdList: { index: () => 'singular' },
    })
  );
  expect(result.state.routes.map((route) => route.name)).toEqual(['details', 'final', 'index']);
  expect(result.browserHistory).toEqual(browserHistory);
});

test.each([
  [0, { type: 'pop', count: 1, target: { navigatorKey: stack.key, routeKey: 'index' } }],
  [1, undefined],
  [2, { type: 'push' }],
] as const)('custom stack actions use the index change when moving to %i', (index, expected) => {
  type CustomAction = { type: 'CUSTOM'; payload: { index: number } };
  const router = extendRouterActions(
    StackRouter,
    (state, action: StackActionType | CommonNavigationAction | CustomAction) => {
      if (action.type !== 'CUSTOM') return RouterActionHandling.Delegate;
      return {
        state: {
          ...state,
          index: action.payload.index,
          routes: options.routeNames
            .slice(0, action.payload.index + 1)
            .map((name) => ({ key: name, name })),
        },
        affectedRouteKey: options.routeNames[action.payload.index],
      };
    }
  )({});
  const previous = {
    ...stack,
    index: 1,
    routes: options.routeNames.slice(0, 2).map((name) => ({ key: name, name })),
  };

  const result = expectHandled(
    router.getStateForAction(previous, { type: 'CUSTOM', payload: { index } }, options)
  );

  expect(result?.state.index).toBe(index);
  expect(result?.browserHistory).toEqual(expected);
});

test('deduplicated tab history treats returning to an earlier tab as a forward visit', () => {
  const router = TabRouter({ backBehavior: 'history' });
  const state = { ...stack, type: 'tab' as const };
  const first = expectHandled(
    router.getStateForAction(state, CommonActions.navigate('details'), options)
  );
  const second = expectHandled(
    router.getStateForAction(first.state, CommonActions.navigate('final'), options)
  );
  const returned = expectHandled(
    router.getStateForAction(second.state, CommonActions.navigate('index'), options)
  );
  expect(returned.state.history).toHaveLength(3);
  expect(returned.browserHistory).toEqual({ type: 'push' });
  const back = expectHandled(
    router.getStateForAction(returned.state, CommonActions.goBack(), options)
  );
  expect(back.state.routes[back.state.index]!.name).toBe('final');
  expect(back.browserHistory).toMatchObject({ type: 'pop', count: 1 });
});

test('replaces an open drawer entry when child navigation closes the drawer', () => {
  const router = DrawerRouter({});
  const opened = expectHandled(
    router.getStateForAction({ ...stack, type: 'drawer' }, DrawerActions.openDrawer(), options)
  ).state;
  const focused = router.getStateForRouteFocus(opened, 'index');
  expect(router.getBrowserHistoryForRouteFocus?.(opened, focused, { type: 'push' })).toEqual({
    type: 'replace',
  });
});

test.each(['tab', 'drawer'])('reconstructs missing %s history before comparing visits', (type) => {
  const router = type === 'tab' ? TabRouter({}) : DrawerRouter({});
  const initial = {
    ...stack,
    type: undefined,
    index: 1,
    routes: options.routeNames.map((name) => ({ key: name, name })),
  };
  expect(
    expectHandled(router.getStateForAction(initial, CommonActions.navigate('details'), options))
      .browserHistory
  ).toBeUndefined();
  expect(
    expectHandled(router.getStateForAction(initial, CommonActions.goBack(), options)).browserHistory
  ).toMatchObject({ type: 'pop', count: 1 });
});
