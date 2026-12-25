import { act, renderHook } from '@testing-library/react-native';
import * as React from 'react';
import type { PropsWithChildren } from 'react';
import { Text } from 'react-native';

import { router } from '../../imperative-api';
import Stack from '../../layouts/Stack';
import { NativeTabs } from '../../native-tabs';
import { INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME } from '../../navigationParams';
import type { NavigationState } from '../../react-navigation/routers';
import { renderRouter } from '../../testing-library';
import { internalNavigationEvents } from '../internalNavigationEvents';
import { PreventRemovalProvider, RemovalPreventionProvider } from '../removalPrevention';
import type { NavigationTreeReport } from '../useNavigationTreeReducer';
import { useNavigationTreeReportEvents } from '../useNavigationTreeReportEvents';

const state: NavigationState = {
  stale: false,
  key: 'root',
  routeKeySeq: 0,
  index: 0,
  routeNames: ['index'],
  routes: [{ key: 'index', name: 'index' }],
};

const browserHistory = { apply: jest.fn(), listen: jest.fn(() => () => {}) };

function wrapper({ children }: PropsWithChildren) {
  return <RemovalPreventionProvider>{children}</RemovalPreventionProvider>;
}

test('emits and consumes only new report events', async () => {
  const actions: string[] = [];
  const consumeReportEvents = jest.fn();
  const unsubscribe = internalNavigationEvents.addListener('actionDispatched', (event) =>
    actions.push(event.actionType)
  );
  const firstEvent = {
    id: 0,
    type: 'action-dispatched' as const,
    actionId: 0,
    identity: {},
    action: { type: 'FIRST' },
    state,
  };
  const report: NavigationTreeReport = { events: [firstEvent] };
  const result = await renderHook(
    ({ report }: { report: NavigationTreeReport }) =>
      useNavigationTreeReportEvents(report, consumeReportEvents, browserHistory, state),
    { wrapper, initialProps: { report } }
  );

  await result.rerender({
    report: {
      events: [
        firstEvent,
        {
          id: 1,
          type: 'action-dispatched',
          actionId: 0,
          identity: {},
          action: { type: 'SECOND' },
          state,
        },
      ],
    },
  });

  expect(actions).toEqual(['FIRST', 'SECOND']);
  expect(consumeReportEvents).toHaveBeenNthCalledWith(1, [0]);
  expect(consumeReportEvents).toHaveBeenNthCalledWith(2, [1]);
  unsubscribe();
});

test('emits removePrevented and removed to the registered route emitters', async () => {
  const emitRemovalEvent = jest.fn();
  const consumeReportEvents = jest.fn();
  const action = { type: 'POP' };
  const report: NavigationTreeReport = {
    events: [
      { id: 0, type: 'prevented-routes', routeKeys: ['a'], action },
      { id: 1, type: 'removed-routes', routeKeys: ['a'], action },
    ],
  };

  const result = await renderHook(
    ({ report }: { report: NavigationTreeReport | undefined }) =>
      useNavigationTreeReportEvents(report, consumeReportEvents, browserHistory, state),
    {
      initialProps: { report: undefined },
      wrapper: ({ children }: PropsWithChildren) => (
        <RemovalPreventionProvider>
          <PreventRemovalProvider routeKey="a" emitRemovalEvent={emitRemovalEvent}>
            {children}
          </PreventRemovalProvider>
        </RemovalPreventionProvider>
      ),
    }
  );
  await result.rerender({ report });

  expect(emitRemovalEvent).toHaveBeenNthCalledWith(1, 'a', 'removePrevented', action);
  expect(emitRemovalEvent).toHaveBeenNthCalledWith(2, 'a', 'removed', action);
  expect(consumeReportEvents).toHaveBeenCalledWith([0, 1]);
});

describe('unhandled action warnings', () => {
  let error: jest.SpyInstance;

  beforeEach(() => {
    error = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    error.mockRestore();
  });

  test('warns about an unhandled action', async () => {
    const action = { type: 'NAVIGATE', payload: { name: 'missing' } };
    const consumeReportEvents = jest.fn();
    const report: NavigationTreeReport = {
      events: [
        { id: 0, type: 'unhandled-action', action },
        { id: 1, type: 'unhandled-action', action },
      ],
    };

    await renderHook(
      () => useNavigationTreeReportEvents(report, consumeReportEvents, browserHistory, state),
      {
        wrapper,
      }
    );

    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining(
        'The action \'NAVIGATE\' with payload {"name":"missing"} was not handled'
      )
    );
    expect(consumeReportEvents).toHaveBeenCalledWith([0, 1]);
  });
});

test('does not emit twice in StrictMode', async () => {
  const actions: string[] = [];
  const consumeReportEvents = jest.fn();
  const unsubscribe = internalNavigationEvents.addListener('actionDispatched', (event) =>
    actions.push(event.actionType)
  );
  const report: NavigationTreeReport = {
    events: [
      {
        id: 0,
        type: 'action-dispatched',
        actionId: 0,
        identity: {},
        action: { type: 'FIRST' },
        state,
      },
    ],
  };

  await renderHook(
    () => useNavigationTreeReportEvents(report, consumeReportEvents, browserHistory, state),
    {
      wrapper: ({ children }: PropsWithChildren) => (
        <React.StrictMode>
          <RemovalPreventionProvider>{children}</RemovalPreventionProvider>
        </React.StrictMode>
      ),
    }
  );

  expect(actions).toEqual(['FIRST']);
  expect(consumeReportEvents).toHaveBeenCalledTimes(1);
  unsubscribe();
});

test('keeps emitting the remaining events when a listener throws', async () => {
  const actions: string[] = [];
  const consumeReportEvents = jest.fn();
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const unsubscribe = internalNavigationEvents.addListener('actionDispatched', (event) => {
    actions.push(event.actionType);
    if (event.actionType === 'FIRST') {
      throw new Error('listener failed');
    }
  });
  const report: NavigationTreeReport = {
    events: [
      {
        id: 0,
        type: 'action-dispatched',
        actionId: 0,
        identity: {},
        action: { type: 'FIRST' },
        state,
      },
      {
        id: 1,
        type: 'action-dispatched',
        actionId: 0,
        identity: {},
        action: { type: 'SECOND' },
        state,
      },
    ],
  };

  await renderHook(
    () => useNavigationTreeReportEvents(report, consumeReportEvents, browserHistory, state),
    {
      wrapper,
    }
  );

  expect(actions).toEqual(['FIRST', 'SECOND']);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(consumeReportEvents).toHaveBeenCalledWith([0, 1]);
  unsubscribe();
  warn.mockRestore();
});

test('runs browser history events through the adapter', async () => {
  const consumeReportEvents = jest.fn();
  const report: NavigationTreeReport = {
    events: [
      { id: 0, type: 'browser-history', op: 'push', entryId: 'a', path: '/a' },
      { id: 1, type: 'browser-history', op: 'go', delta: -1 },
    ],
  };

  await renderHook(
    () => useNavigationTreeReportEvents(report, consumeReportEvents, browserHistory, state),
    {
      wrapper,
    }
  );

  expect(browserHistory.apply.mock.calls).toEqual([[report.events[0]], [report.events[1]]]);
  expect(consumeReportEvents).toHaveBeenCalledWith([0, 1]);
});

test('prefetch emits the preloaded stack route and state with the preview id', async () => {
  const events: { routeKey: string; state: NavigationState }[] = [];
  await renderRouter({
    _layout: () => <Stack />,
    index: () => <Text>Index</Text>,
    details: () => <Text>Details</Text>,
  });
  const unsubscribe = internalNavigationEvents.addListener('routePreloaded', (event) =>
    events.push(event)
  );

  await act(() => router.prefetch('/details', { __internal__previewId: 'preview' }));

  expect(events).toHaveLength(1);
  const event = events[0]!;
  expect(event.routeKey).toMatch(/^details:/);
  expect(findRoute(event.state, event.routeKey)?.params).toMatchObject({
    [INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME]: 'preview',
  });
  unsubscribe();
});

test('prefetch emits the tab route while navigate emits no preload event', async () => {
  const routeKeys: string[] = [];
  await renderRouter({
    _layout: () => (
      <NativeTabs>
        <NativeTabs.Trigger name="index" />
        <NativeTabs.Trigger name="second" />
      </NativeTabs>
    ),
    index: () => <Text>Index</Text>,
    second: () => <Text>Second</Text>,
  });
  const unsubscribe = internalNavigationEvents.addListener('routePreloaded', ({ routeKey }) =>
    routeKeys.push(routeKey)
  );

  await act(() => router.prefetch('/second'));
  expect(routeKeys).toHaveLength(1);
  expect(routeKeys[0]).toMatch(/^second:/);

  await act(() => router.navigate('/second'));
  expect(routeKeys).toHaveLength(1);
  unsubscribe();
});

function findRoute(
  state: NavigationState,
  routeKey: string
): NavigationState['routes'][number] | undefined {
  for (const route of state.routes) {
    if (route.key === routeKey) {
      return route;
    }
    if (route.state?.stale === false) {
      const childRoute = findRoute(route.state, routeKey);
      if (childRoute) {
        return childRoute;
      }
    }
  }
  return undefined;
}
