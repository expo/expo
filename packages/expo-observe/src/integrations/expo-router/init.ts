import AppMetrics from 'expo-app-metrics';

import type { ObserveIntegrationsConfig } from '../../types';
import { getNavigationMetricParams, isTotalBlockingTimeEnabled } from '../navigationConfig';
import { createNavigationBlockingTime } from '../shared/navigation/blockingTime';
import { emitTTI } from './emitTTI';
import { buildRoutePattern } from './routeName';
import {
  optionalRouter,
  type RouterPageMarkDetail,
  type RouterPerformanceMark,
  type RouterPerformanceObserver,
} from './router';
import { type RouterIntegrationStorage } from './storage';

// TODO(@ubax): split this module into `.native.ts` / `.web.ts` variants so the
// web bundle doesn't pull in `expo-app-metrics`' native bridge calls. The web
// version should be an explicit no-op (return a noop cleanup) rather than
// relying on the web stubs in `expo-app-metrics/module.web.ts`.

const MAX_ENQUEUE_TIMES = 100;

let initialized = false;
let routerIntegrationConfig: ObserveIntegrationsConfig['expo-router'];

export const isInitialized = () => initialized;
export const getRouterIntegrationConfig = () => routerIntegrationConfig;

export function initRouterIntegration(config?: ObserveIntegrationsConfig['expo-router']) {
  initialized = true;
  routerIntegrationConfig = config;
  optionalRouter?.unstable_enablePerformanceIntegration();
}

export function initListeners(
  storage: RouterIntegrationStorage,
  PerformanceObserver: RouterPerformanceObserver
): () => void {
  const appLaunchTime = performance.now();
  const blockingTime = isTotalBlockingTimeEnabled(routerIntegrationConfig)
    ? createNavigationBlockingTime((metric) => AppMetrics.getMainSession().addMetric(metric))
    : undefined;

  const observer = new PerformanceObserver((list) => {
    for (const performanceEntry of list.getEntries()) {
      // Marks with the names handled below always have the matching `detail`.
      const entry = performanceEntry as RouterPerformanceMark;
      switch (entry.name) {
        case 'expo-router:action-enqueued':
          storage.enqueueTimes.set(entry.detail.actionId, entry.startTime);
          // Ids grow and the map keeps insertion order, so the first key is the oldest. The cap
          // bounds the map, because some actions never dispatch.
          if (storage.enqueueTimes.size > MAX_ENQUEUE_TIMES) {
            storage.enqueueTimes.delete(storage.enqueueTimes.keys().next().value!);
          }
          break;
        case 'expo-router:action-dispatched': {
          // Look up by id so an action that never dispatched can't become the TTR start.
          const { actionId } = entry.detail;
          const enqueueTime =
            actionId === undefined ? undefined : storage.enqueueTimes.get(actionId);
          // PRELOAD comes from router.prefetch() — a route warm-up, not a user
          // navigation — so it must not become a TTR start.
          if (entry.detail.actionType === 'PRELOAD') break;
          const startTime = enqueueTime ?? entry.startTime;
          storage.pendingActions.push({ actionType: entry.detail.actionType, startTime });
          // Navigations before the first screen is focused are part of app launch.
          if (!storage.hasRecordedInitialTtr) break;
          // `ROUTE_NAMES_CHANGED` can arrive after the page focus of the same navigation, so it
          // must not drop a window that already has a focused page.
          if (entry.detail.actionType === 'ROUTE_NAMES_CHANGED') {
            blockingTime?.startUnlessFocused(startTime);
          } else {
            blockingTime?.start(startTime);
          }
          break;
        }
        case 'expo-router:page-preloaded':
          // The screen rendered as part of a preload. Mark it as already rendered so
          // the eventual page focus resolves to `warm_ttr` rather than `cold_ttr`.
          storage.renderedScreensIds.add(entry.detail.screenId);
          break;
        case 'expo-router:page-focused':
          onPageFocused(entry.detail, entry.startTime);
          break;
      }
    }
  });
  observer.observe({ type: 'mark' });

  async function onPageFocused(e: RouterPageMarkDetail, now: number) {
    // Stamp every metric written below with the moment of the focus mark, not
    // the moment `addMetric` happens to run after the surrounding async work.
    const timestamp = new Date().toISOString();

    // Snapshot BEFORE seeding dispatchTime below so the deferred-TTI check
    // sees the pre-focus state of this screen. A pending interactive means
    // `markInteractive` ran before this focus landed.
    const existingFocusedScreenTimes = storage.screenTimes[e.screenId];
    const isFirstFocus = existingFocusedScreenTimes?.dispatchTime == null;
    const hasPendingInteractive =
      isFirstFocus && existingFocusedScreenTimes?.lastInteractiveCall != null;

    const isInitial = !storage.renderedScreensIds.has(e.screenId);
    storage.renderedScreensIds.add(e.screenId);
    const name = isInitial ? 'cold_ttr' : 'warm_ttr';
    const routePattern = buildRoutePattern(e.segments);

    // Resolve which clock anchors the TTR span. Initial focus diffs against
    // app launch; subsequent focuses diff against the last dispatched action.
    let dispatchTime: number;
    let isAppLaunch: boolean;
    if (!storage.hasRecordedInitialTtr) {
      storage.hasRecordedInitialTtr = true;
      dispatchTime = appLaunchTime;
      isAppLaunch = true;
    } else {
      const last = storage.pendingActions[storage.pendingActions.length - 1];
      if (!last) return;
      dispatchTime = last.startTime;
      isAppLaunch = false;
      storage.pendingActions.length = 0;
    }

    // Stored in seconds to match the OTel `unit = "s"` convention
    const ttrSeconds = (now - dispatchTime) / 1000;

    // Write all storage updates BEFORE awaiting anything so a concurrent
    // markInteractive sees the seeded dispatchTime and emits its own TTI
    // instead of racing the deferred-TTI branch below.
    storage.screenTimes[e.screenId] = {
      ...storage.screenTimes[e.screenId],
      dispatchTime,
      isAppLaunch,
      ...(hasPendingInteractive ? { lastInteractiveCall: now } : {}),
    };
    if (hasPendingInteractive) {
      // `markInteractive` ran before this focus, so emit TTI = TTR — the
      // screen wasn't interactive any earlier than it was focused.
      storage.interactiveScreensIds.add(e.screenId);
    }

    const mainSession = AppMetrics.getMainSession();
    const navigationParams = getNavigationMetricParams(
      routerIntegrationConfig,
      e.params,
      e.pathname
    );

    mainSession.addMetric({
      timestamp,
      category: 'navigation',
      name,
      routeName: routePattern,
      value: ttrSeconds,
      params: { isAppLaunch, ...navigationParams },
    });
    if (!isAppLaunch && isFirstFocus) {
      blockingTime?.setMetric(
        {
          timestamp,
          category: 'navigation',
          name: 'tbt',
          routeName: routePattern,
          params: navigationParams,
        },
        now
      );
    }
    if (hasPendingInteractive) {
      await emitTTI({
        session: mainSession,
        timestamp,
        routeName: routePattern,
        value: ttrSeconds,
        isAppLaunch,
        routeParams: e.params,
        url: e.pathname,
        config: routerIntegrationConfig,
      });
    }
  }

  return () => {
    observer.disconnect();
    blockingTime?.dispose();
  };
}
