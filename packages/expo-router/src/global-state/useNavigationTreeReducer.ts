'use client';

import * as React from 'react';

import type { RouteNode } from '../Route';
import type { ExpoLinkingOptions } from '../getLinkingConfig';
import { collectMissingLayouts, loadLayouts } from '../layoutAnchor';
import { warnIfScreenParam } from '../navigationParams';
import { getFocusedCanGoBack } from '../react-navigation/core/CanGoBackContext';
import { deepFreeze } from '../react-navigation/core/deepFreeze';
import type {
  InitialState,
  NavigationAction,
  NavigationState,
  RouterBrowserHistoryAction,
} from '../react-navigation/routers';
import { getChainFromStateKey } from '../react-navigation/routers/stateKeys';
import { nanoid } from '../utils/nanoid';
import { shouldLinkExternally } from '../utils/url';
import useLatestCallback from '../utils/useLatestCallback';
import {
  applyRouterHistoryAction,
  createBrowserHistory,
  restoreNavigationFromBrowser,
  updateCurrentHistoryEntry,
} from './browserHistory';
import {
  browserHistoryTraversal,
  type BrowserHistory,
  type BrowserHistoryEvent,
  type BrowserHistoryHandoff,
  type BrowserHistoryProjection,
  type BrowserHistoryResetAction,
} from './browserHistory.types';
import {
  completeNavigationState,
  createSeededNavigationState,
} from './createSeededNavigationState';
import { getNavigateAction } from './getNavigationAction';
import { indexNavigationTree, reduceNavigationTree, resolveOrigin } from './reduceNavigationTree';
import type { RouterRegistry } from './routerRegistry';
import { markActionEnqueuedAndReturnId, type QueuedRoutingIntent } from './routingQueue';
import { findStateByKey, resetNavigatorState } from './stateUtils';
import type { StoreRedirects } from './types';

// React IDs can repeat after a reload; the session prefix keeps old browser entries distinct.
const browserHistorySessionId = nanoid();

type ReducerConfig = {
  registry: RouterRegistry;
  routesWithRemovalPrevented: ReadonlySet<string>;
  routeNode?: RouteNode;
  linking?: ExpoLinkingOptions;
  redirects?: StoreRedirects[];
  browserHistoryIdPrefix: string;
};

type QueuedOperation = (
  | Exclude<QueuedRoutingIntent, { type: 'BROWSER_HISTORY_CHANGED' }>
  | (Extract<QueuedRoutingIntent, { type: 'BROWSER_HISTORY_CHANGED' }> & {
      /**
       * Browser traversal may interrupt a suspended transition. Restore from the last committed
       * result so commands from the abandoned transition are not applied later.
       */
      commitedTreeResult?: NavigationTreeResult;
    })
) & {
  // Queued operations wait for missing layouts. Direct actions apply at once.
  deferrable?: { inTransition: boolean };
};

type TreeOperation =
  | QueuedOperation
  // `failed` layouts could not load, so the replay skips their anchors.
  | { type: 'RESUME'; failed: RouteNode[] }
  | {
      type: 'NAVIGATOR_UNMOUNTED';
      stateKey: string;
      routeNode: RouteNode;
    }
  | {
      type: 'NAVIGATOR_CHANGED';
      stateKey: string;
      routerType: string | undefined;
    }
  | {
      type: 'REPORT_CONSUMED';
      eventIds: readonly number[];
    };

type Options = {
  initialState: InitialState | undefined;
  browserHistoryHandoff?: BrowserHistoryHandoff;
  routeNode?: RouteNode;
  registry: RouterRegistry;
  routesWithRemovalPrevented?: ReadonlySet<string>;
  linking?: ExpoLinkingOptions;
  redirects?: StoreRedirects[];
};

export type NavigationTreeReport = {
  events: NavigationTreeReportEvent[];
};

type NavigationTreeReportEventData =
  | {
      type: 'unhandled-action';
      action: NavigationAction;
    }
  | {
      type: 'removed-routes';
      routeKeys: readonly string[];
      action: NavigationAction;
    }
  | {
      type: 'prevented-routes';
      routeKeys: readonly string[];
      action: NavigationAction;
    }
  | {
      type: 'action-dispatched';
      action: NavigationAction;
      state: NavigationState;
      actionId: number;
    }
  | {
      type: 'route-preloaded';
      routeKey: string;
      state: NavigationState;
    }
  | {
      type: 'open-external-url';
      href: string;
      identity: object;
      replace?: boolean;
    }
  | BrowserHistoryEvent;

export type NavigationTreeReportEvent = NavigationTreeReportEventData & {
  id: number;
};

type NavigationTreeResult = {
  state: NavigationState;
  report: NavigationTreeReport | undefined;
  eventSeq: number;
  // Web only; browser entries tracked by this page.
  history: BrowserHistory | undefined;
  browserHistoryAction?: RouterBrowserHistoryAction;
  // Queued operations that wait for layout modules, in order.
  deferred?: {
    operations: QueuedOperation[];
    missing: RouteNode[];
    // Resume as a transition only if every waiting operation was one.
    inTransition: boolean;
  };
};

const ACTIONS_WITHOUT_REMOVAL_PREVENTION = new Set(['ROUTE_NAMES_CHANGED']);

function warnIfStaleState(state: NavigationState) {
  if (process.env.NODE_ENV !== 'development') {
    return;
  }

  let focusedState: NavigationState | undefined = state;
  while (focusedState) {
    if (focusedState.stale || focusedState.index === undefined) {
      console.error('Detected stale state. This is likely a bug in Expo Router.');
      return;
    }
    focusedState = focusedState.routes[focusedState.index]?.state as NavigationState | undefined;
  }
}

function navigationTreeReducer(
  result: NavigationTreeResult,
  operation: TreeOperation,
  config: ReducerConfig
): NavigationTreeResult {
  if (operation.type === 'RESUME') {
    if (!result.deferred) {
      return result;
    }
    // Replays go through the same path, so an operation that needs another layout waits again.
    const failed = new Set(operation.failed);
    return result.deferred.operations.reduce<NavigationTreeResult>(
      (current, deferred) => reduceQueuedOperation(current, deferred, config, failed),
      { ...result, deferred: undefined }
    );
  }
  if (operation.type === 'BROWSER_HISTORY_CHANGED') {
    const { commitedTreeResult, ...change } = operation;
    // Waiting operations never reached the screen or the browser, so the browser change drops them.
    result = commitedTreeResult
      ? // Discard the interrupted transition while keeping event IDs monotonic.
        { ...commitedTreeResult, eventSeq: result.eventSeq, deferred: undefined }
      : { ...result, deferred: undefined };
    return reduceQueuedOperation(result, change, config);
  }
  if ('deferrable' in operation && operation.deferrable) {
    return reduceQueuedOperation(result, operation, config);
  }
  const { value, missing } = collectMissingLayouts(() =>
    reduceOperation(result, operation, config)
  );
  if (missing.length > 0 && process.env.NODE_ENV !== 'production') {
    // TODO(@ubax): move console side effects out of the reducer.
    console.warn(
      `Expo Router handled "${operation.type === 'ACTION' ? operation.payload.action.type : operation.type}" before the layouts ${missing.map((node) => `"${node.contextKey}"`).join(', ')} loaded, so their \`unstable_settings.anchor\` is skipped.`
    );
  }
  return value;
}

function reduceQueuedOperation(
  result: NavigationTreeResult,
  operation: QueuedOperation,
  config: ReducerConfig,
  failedLayouts?: ReadonlySet<RouteNode>
): NavigationTreeResult {
  const inTransition = operation.deferrable?.inTransition ?? false;
  if (result.deferred) {
    const { operations, missing } = result.deferred;
    return {
      ...result,
      deferred: {
        operations: [...operations, operation],
        missing,
        inTransition: result.deferred.inTransition && inTransition,
      },
    };
  }
  const { value, missing } = collectMissingLayouts(
    () => reduceOperation(result, operation, config),
    failedLayouts
  );
  if (missing.length === 0) {
    return value;
  }
  // TODO(@ubax): show a pending UI or a Suspense fallback while the layout chunk loads.
  return { ...result, deferred: { operations: [operation], missing, inTransition } };
}

function applyHistoryProjection(
  result: NavigationTreeResult,
  projection: BrowserHistoryProjection
): NavigationTreeResult {
  const previous = result.history;
  let { history } = projection;
  if (
    previous &&
    history &&
    previous.entries[previous.index]!.id !== history.entries[history.index]!.id
  ) {
    history = { ...history, visit: previous.visit + 1 };
  }
  return appendReportEvents({ ...result, history }, projection.events);
}

// Browser changes restore a saved navigation state. Other operations update navigation first,
// then queue the matching browser command to run after React commits.
function reduceOperation(
  result: NavigationTreeResult,
  operation: Exclude<TreeOperation, { type: 'RESUME' }>,
  config: ReducerConfig
): NavigationTreeResult {
  if (operation.type === 'BROWSER_HISTORY_CHANGED') {
    if (!result.history) {
      return result;
    }
    const restored = restoreNavigationFromBrowser(
      result.history,
      result,
      operation.payload,
      config,
      (current, intent) =>
        reduceTree(current, { ...intent, actionId: operation.actionId }, config, true)
    );
    return applyHistoryProjection(restored.result, restored);
  }

  let replay: { index: number; path: string } | undefined;
  if (operation.type === 'ACTION') {
    const action: BrowserHistoryResetAction = operation.payload.action;
    const history = result.history;
    if (
      action.type === 'GO_BACK' &&
      history?.fromBrowserSlot &&
      history.index > 0 &&
      !getFocusedCanGoBack(result.state)
    ) {
      // The lightweight router kept URL entries, so there may be browser history even when
      // the compatibility navigator was mounted with no preceding screen on its stack.
      const destination = history.entries[history.index - 1]!;
      const restored = restoreNavigationFromBrowser(
        history,
        result,
        destination,
        config,
        (current, intent) =>
          reduceTree(current, { ...intent, actionId: operation.actionId }, config, true)
      );
      if (!restored.history || restored.history.index === history.index) {
        return restored.result;
      }
      return applyHistoryProjection(restored.result, {
        history: restored.history,
        events: [{ type: 'browser-history', op: 'go', delta: -1 }, ...restored.events],
      });
    }
    const traversal = action[browserHistoryTraversal];
    if (action.type === 'RESET' && traversal) {
      const history = result.history;
      if (!history || history.visit !== traversal.sourceVisit) {
        return result;
      }
      const index = history.entries.indexOf(traversal.destination);
      if (index === -1) {
        return result;
      }
      replay = { index, path: traversal.path };
    }
  }

  const next = reduceTree({ ...result, browserHistoryAction: undefined }, operation, config);
  if (next.state === result.state || !next.history) {
    return next;
  }
  // Structural repairs are not navigations, so they never move the browser.
  const projected =
    operation.type === 'NAVIGATOR_UNMOUNTED' || operation.type === 'NAVIGATOR_CHANGED'
      ? updateCurrentHistoryEntry(next.history, next.state, config)
      : applyRouterHistoryAction(
          next.history,
          next.state,
          config,
          next.browserHistoryAction,
          replay
        );
  return applyHistoryProjection(next, projected);
}

// Browser changes are handled above because they restore tracked history and may call this
// helper with a generated navigation intent. Excluding them prevents a recursive restore.
function reduceTree(
  result: NavigationTreeResult,
  operation: Exclude<TreeOperation, { type: 'BROWSER_HISTORY_CHANGED' | 'RESUME' }>,
  config: ReducerConfig,
  fromBrowserHistory = false
): NavigationTreeResult {
  const state = result.state;

  switch (operation.type) {
    case 'NAVIGATE_TO_HREF': {
      const { href, options } = operation.payload;
      // Only web tracks browser history.
      const replaceExternal = options.event === 'REPLACE' && result.history !== undefined;
      let resolution: ReturnType<typeof getNavigateAction>;
      try {
        resolution =
          replaceExternal && shouldLinkExternally(href)
            ? { status: 'external', href }
            : getNavigateAction(
                href,
                options,
                config,
                options.event,
                options.withAnchor,
                options.dangerouslySingular,
                options.__internal__PreviewKey,
                state
              );
      } catch (error) {
        const message =
          typeof error === 'object' && error != null && 'message' in error ? error.message : error;
        // TODO(@ubax): move console side effects out of the reducer.
        console.warn(
          `An error occurred when trying to handle navigation action ${JSON.stringify(operation)}: ${message}`
        );
        return result;
      }
      if (resolution.status === 'invalid') {
        const invalidHref = operation.payload.originalHref ?? resolution.href;
        // TODO(@ubax): move console side effects out of the reducer.
        console.warn(
          `Could not generate a valid navigation state for the given path: ${invalidHref}`
        );
        return result;
      }
      if (resolution.status === 'external') {
        if (options.event === 'PRELOAD' || fromBrowserHistory) {
          return result;
        }
        return appendReportEvents(result, [
          {
            type: 'open-external-url',
            href: resolution.href,
            identity: operation,
            ...(replaceExternal && { replace: true }),
          },
        ]);
      }
      return reduceTree(
        result,
        {
          type: 'ACTION',
          payload: { action: resolution.action },
          actionId: operation.actionId,
        },
        config
      );
    }
    case 'COMPUTED_ACTION': {
      let action: NavigationAction | undefined;
      try {
        action = operation.payload.compute(state, config.registry);
      } catch (error) {
        const message =
          typeof error === 'object' && error != null && 'message' in error ? error.message : error;
        // TODO(@ubax): move console side effects out of the reducer.
        console.warn(
          `An error occurred when trying to handle navigation action ${JSON.stringify(operation)}: ${message}`
        );
        return result;
      }
      if (!action) {
        return result;
      }
      return reduceTree(
        result,
        {
          type: 'ACTION',
          payload: { action, originKey: operation.payload.originKey },
          actionId: operation.actionId,
        },
        config
      );
    }
    case 'ACTION': {
      const tree = indexNavigationTree(state);
      const origin = resolveOrigin(
        tree.rootNode,
        tree.nodes,
        config.registry,
        operation.payload.originKey
      );
      if (!origin) {
        // A navigator can unmount before its queued route-name change runs. Its state is reset
        // when it unmounts, so there is nothing left to reconcile.
        return operation.payload.action.type === 'ROUTE_NAMES_CHANGED'
          ? result
          : reportUnhandledAction(result, operation.payload.action);
      }

      const reduction = reduceNavigationTree(operation.payload.action, config.registry, {
        origin,
        tree,
      });
      if (!reduction.handled) {
        return reportUnhandledAction(result, operation.payload.action);
      }
      const nextState = config.routeNode
        ? completeNavigationState(reduction.nextState, config.routeNode)
        : reduction.nextState;
      if (nextState === state) {
        return result;
      }

      const removedRoutes = getRemovedRouteKeys(state, nextState);
      const preventedRoutes = ACTIONS_WITHOUT_REMOVAL_PREVENTION.has(operation.payload.action.type)
        ? []
        : removedRoutes.filter((routeKey) => config.routesWithRemovalPrevented.has(routeKey));
      const committedState = preventedRoutes.length > 0 ? state : deepFreeze(nextState);
      // TODO(@ubax): add dev-only diagnostics to events for dev-tools.
      const eventsWithoutIds: NavigationTreeReportEventData[] =
        preventedRoutes.length > 0
          ? [
              {
                type: 'prevented-routes',
                routeKeys: preventedRoutes,
                action: operation.payload.action,
              },
            ]
          : [
              ...(removedRoutes.length > 0
                ? ([
                    {
                      type: 'removed-routes',
                      routeKeys: removedRoutes,
                      action: operation.payload.action,
                    },
                  ] satisfies NavigationTreeReportEventData[])
                : []),
              ...(operation.payload.action.type === 'PRELOAD' &&
              reduction.affectedRouteKey !== undefined
                ? ([
                    {
                      type: 'route-preloaded',
                      routeKey: reduction.affectedRouteKey,
                      state: committedState,
                    },
                  ] satisfies NavigationTreeReportEventData[])
                : []),
              {
                type: 'action-dispatched',
                action: operation.payload.action,
                state: committedState,
                actionId: operation.actionId,
              },
            ];
      return appendReportEvents(
        { ...result, state: committedState, browserHistoryAction: reduction.browserHistory },
        eventsWithoutIds
      );
    }
    case 'NAVIGATOR_UNMOUNTED': {
      // A still-registered key re-registered before this operation reduced, so it did not unmount.
      if (config.registry.has(operation.stateKey) || !findStateByKey(state, operation.stateKey)) {
        return result;
      }
      const replacement = createSeededNavigationState(
        undefined,
        operation.routeNode,
        getChainFromStateKey(operation.stateKey)
      );
      const nextState = replaceNavigationState(state, operation.stateKey, replacement);
      const completeState = config.routeNode
        ? completeNavigationState(nextState, config.routeNode)
        : nextState;
      return { ...result, state: deepFreeze(completeState) };
    }
    case 'NAVIGATOR_CHANGED': {
      const navigatorState = findStateByKey(state, operation.stateKey);
      if (!navigatorState) {
        return result;
      }
      const replacement = resetNavigatorState(navigatorState, operation.routerType);
      const nextState = replaceNavigationState(state, operation.stateKey, replacement);
      const completeState = config.routeNode
        ? completeNavigationState(nextState, config.routeNode)
        : nextState;
      return { ...result, state: deepFreeze(completeState) };
    }
    case 'REPORT_CONSUMED': {
      if (!result.report) {
        return result;
      }
      const consumedIds = new Set(operation.eventIds);
      const events = result.report.events.filter((event) => !consumedIds.has(event.id));
      if (events.length === result.report.events.length) {
        return result;
      }
      return { ...result, report: events.length > 0 ? { events } : undefined };
    }
  }
}

function reportUnhandledAction(
  result: NavigationTreeResult,
  action: NavigationAction
): NavigationTreeResult {
  return process.env.NODE_ENV === 'production'
    ? result
    : appendReportEvents(result, [{ type: 'unhandled-action', action }]);
}

function appendReportEvents(
  result: NavigationTreeResult,
  events: NavigationTreeReportEventData[]
): NavigationTreeResult {
  if (events.length === 0) {
    return result;
  }
  const eventsWithIds: NavigationTreeReportEvent[] = events.map((event, index) => ({
    ...event,
    id: result.eventSeq + index,
  }));
  return {
    ...result,
    report: {
      events: result.report ? [...result.report.events, ...eventsWithIds] : eventsWithIds,
    },
    eventSeq: result.eventSeq + eventsWithIds.length,
  };
}

export function useNavigationTreeReducer({
  initialState,
  browserHistoryHandoff,
  routeNode,
  registry,
  routesWithRemovalPrevented = EMPTY_SET,
  linking,
  redirects,
}: Options) {
  const browserHistoryIdPrefix = `${browserHistorySessionId}:${React.useId()}`;
  const config: ReducerConfig = {
    registry,
    routesWithRemovalPrevented,
    routeNode,
    linking,
    redirects,
    browserHistoryIdPrefix,
  };
  const [result, reactDispatch] = React.useReducer(
    (result: NavigationTreeResult, operation: TreeOperation) =>
      navigationTreeReducer(result, operation, config),
    initialState,
    (value): NavigationTreeResult => {
      validateInitialState(value);
      if (value == null) {
        throw new Error(
          'The navigation container is missing its initial state. Expo Router always seeds a complete initial state before rendering the navigation container, so this is most likely a bug in expo-router. Please report it at https://github.com/expo/expo/issues.'
        );
      }
      // TODO(@ubax): check if deepFreeze is needed here.
      const state = deepFreeze(value);
      const initial = createBrowserHistory(state, config, browserHistoryHandoff);
      return appendReportEvents(
        { state, report: undefined, eventSeq: 0, history: initial.history },
        initial.events
      );
    }
  );
  const [previousRegistry, setPreviousRegistry] = React.useState(registry);
  if (previousRegistry !== registry) {
    setPreviousRegistry(registry);
    // Reconcile before commit so registry membership and navigation state stay in sync.
    for (const [stateKey, entry] of previousRegistry) {
      if (!registry.has(stateKey) && entry.routeNode) {
        reactDispatch({
          type: 'NAVIGATOR_UNMOUNTED',
          stateKey,
          routeNode: entry.routeNode,
        });
      }
    }
  }
  const handleAction = useLatestCallback((action: NavigationAction, originKey?: string) => {
    const payload =
      typeof action.payload === 'object' && action.payload !== null ? action.payload : undefined;
    const params =
      payload &&
      'params' in payload &&
      typeof payload.params === 'object' &&
      payload.params !== null
        ? payload.params
        : undefined;
    warnIfScreenParam(params);
    reactDispatch({
      type: 'ACTION',
      payload: { action, originKey },
      // Sync dispatches skip the routing queue, so mark the enqueue here.
      actionId: markActionEnqueuedAndReturnId(),
    });
  });
  const resetNavigator = useLatestCallback((stateKey: string, routerType: string | undefined) => {
    reactDispatch({ type: 'NAVIGATOR_CHANGED', stateKey, routerType });
  });
  const consumeReportEvents = useLatestCallback((eventIds: readonly number[]) => {
    reactDispatch({ type: 'REPORT_CONSUMED', eventIds });
  });

  const processIntent = useLatestCallback((intent: QueuedRoutingIntent, inTransition = false) => {
    const deferrable = { inTransition };
    if (intent.type === 'BROWSER_HISTORY_CHANGED') {
      // Example: A is visible while a push to B is suspended. Browser Back starts from A,
      // so restore from A's committed result, not the reducer's pending B state.
      // useLatestCallback keeps `result` at the last commit; the browser's ID and URL still pass through.
      reactDispatch({ ...intent, commitedTreeResult: result, deferrable });
      return;
    }
    reactDispatch({ ...intent, deferrable });
  });

  const resume = React.useEffectEvent((failed: RouteNode[]) => {
    const dispatchResume = () => reactDispatch({ type: 'RESUME', failed });
    if (result.deferred?.inTransition) {
      React.startTransition(dispatchResume);
    } else {
      dispatchResume();
    }
  });
  const missingLayouts = result.deferred?.missing;
  React.useEffect(() => {
    if (!missingLayouts) {
      return;
    }
    let cancelled = false;
    loadLayouts(missingLayouts).then((failed) => {
      if (!cancelled) {
        resume(failed);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [missingLayouts]);

  React.useInsertionEffect(() => {
    warnIfStaleState(result.state);
  }, [result.state]);

  return {
    state: result.state,
    canGoBackInBrowserSlotHistory: !!result.history?.fromBrowserSlot && result.history.index > 0,
    isWaitingForLayouts: result.deferred !== undefined,
    report: result.report,
    consumeReportEvents,
    resetNavigator,
    handleAction,
    processIntent,
  };
}

const EMPTY_SET: ReadonlySet<string> = new Set();

function getRemovedRouteKeys(current: NavigationState, next: NavigationState): string[] {
  const nextRouteKeys = new Set<string>();
  visitRoutes(next, true, (routeKey) => nextRouteKeys.add(routeKey));

  const removedRoutes: string[] = [];
  visitRoutes(current, true, (routeKey) => {
    if (!nextRouteKeys.has(routeKey)) {
      removedRoutes.push(routeKey);
    }
  });
  return removedRoutes;
}

function visitRoutes(
  state: NavigationState,
  excludePreloaded: boolean,
  visit: (routeKey: string) => void
) {
  const routes = excludePreloaded
    ? state.routes.filter((route) => !route.isPreloaded)
    : state.routes;
  for (let index = routes.length - 1; index >= 0; index--) {
    const route = routes[index]!;
    if (route.state?.stale === false) {
      visitRoutes(route.state, excludePreloaded, visit);
    }
    visit(route.key);
  }
}

function validateInitialState(
  state: InitialState | undefined
): asserts state is NavigationState | undefined {
  if (state === undefined) {
    return;
  }

  const index = 'index' in state ? state.index : undefined;
  const routeNames = 'routeNames' in state ? state.routeNames : undefined;
  const routeKeySeq = 'routeKeySeq' in state ? state.routeKeySeq : undefined;
  if (
    !('stale' in state) ||
    state.stale !== false ||
    !('key' in state) ||
    typeof state.key !== 'string' ||
    !Number.isInteger(index) ||
    !Number.isInteger(routeKeySeq) ||
    routeKeySeq! < 0 ||
    !Array.isArray(routeNames) ||
    state.routes.some(
      (route) =>
        !('key' in route) || typeof route.key !== 'string' || !routeNames?.includes(route.name)
    ) ||
    (state.routes.length === 0 ? index !== -1 : index! < 0 || index! >= state.routes.length)
  ) {
    throw new Error(
      'The navigation container received an incomplete initial state. Expo Router always seeds a complete initial state with valid `key`, `routeKeySeq`, `index`, `routeNames`, route keys, and `stale: false` at every level, so this is most likely a bug in expo-router. Please report it at https://github.com/expo/expo/issues.'
    );
  }

  for (const route of state.routes) {
    validateInitialState(route.state);
  }
}

export function replaceNavigationState(
  state: NavigationState,
  stateKey: string,
  replacement: NavigationState
): NavigationState {
  if (state.key === stateKey) {
    return replacement;
  }

  let changed = false;
  const routes = state.routes.map((route) => {
    if (route.state?.stale !== false) {
      return route;
    }
    const nextState = replaceNavigationState(route.state, stateKey, replacement);
    if (nextState === route.state) {
      return route;
    }
    changed = true;
    return { ...route, state: nextState };
  });
  return changed ? { ...state, routes } : state;
}
