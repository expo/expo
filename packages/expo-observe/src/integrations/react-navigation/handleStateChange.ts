import AppMetrics from '../../app-metrics';
import { getNavigationRouteParams } from '../navigationConfig';
import { recordNavigationMetric } from '../recordNavigationMetric';
import type { NavigationBlockingTime } from '../shared/navigation/blockingTime';
import { emitTTI } from './emitTTI';
import { getPathname } from './getPathname';
import { getReactNavigationIntegrationConfig } from './init';
import { collectMountedKeys, findFocusedLeaf } from './stateTraversal';
import type { ReactNavigationIntegrationStorage } from './storage';
import type { NavigationStateLike } from './types';

export function createStateChangeHandler(
  storage: ReactNavigationIntegrationStorage,
  appLaunchTime: number
): (state: NavigationStateLike | undefined, blockingTime: NavigationBlockingTime) => void {
  let previousFocusedKey: string | null = null;
  const focusedKeys = new Set<string>();

  return async function handleStateChange(state, blockingTime) {
    if (!state) return;
    // Snapshot clocks once so every metric written below is stamped with
    // the moment the focus actually fired, not the moment `addMetric` happens
    // to run after the surrounding async work.
    const now = performance.now();
    const timestamp = new Date().toISOString();
    // Mark all non-focused mounted screens as already rendered so a later
    // focus on them resolves to `warm_ttr`. Tab-navigator siblings are
    // skipped by `collectMountedKeys` because `lazy: true` (the v7 default)
    // leaves unfocused tabs unmounted.
    const mounted = collectMountedKeys(state);
    const focused = findFocusedLeaf(state);
    // Mostly to satisfy typescript. This should not happen
    if (!focused) return;

    // This needs to happen before keys are added to renderedScreensIds
    const isInitial = !storage.renderedScreensIds.has(focused.key);

    // Snapshot BEFORE the mounted-keys loop writes dispatchTime so the
    // deferred-TTI check sees the focused screen's pre-write state.
    const existingFocusedScreenTimes = storage.screenTimes[focused.key];
    const hasPendingInteractive =
      existingFocusedScreenTimes?.lastInteractiveCall != null &&
      existingFocusedScreenTimes?.dispatchTime == null;

    const last = storage.pendingActions[storage.pendingActions.length - 1];
    const isColdAppLaunch = !storage.hasRecordedInitialTtr;
    const effectiveDispatchTime = isColdAppLaunch ? appLaunchTime : last?.dispatchTime;

    // We want to collect the preloaded screens even if the focused route
    // didn't change. The preload can happen without the focus to change.
    // Also backfill dispatchTime on any mounted screen that doesn't have
    // one yet, so a later `markInteractive` does not set hasPendingInteractive
    // to true
    for (const key of mounted.keys()) {
      storage.renderedScreensIds.add(key);
      if (effectiveDispatchTime != null && storage.screenTimes[key]?.dispatchTime == null) {
        storage.screenTimes[key] = {
          ...storage.screenTimes[key],
          dispatchTime: effectiveDispatchTime,
        };
      }
    }

    if (focused.key === previousFocusedKey) return;
    previousFocusedKey = focused.key;
    // Not derived from `dispatchTime`, which the loop above also sets on screens mounted unfocused.
    const isFirstFocus = !focusedKeys.has(focused.key);
    focusedKeys.add(focused.key);

    const pathname = getPathname(state) ?? focused.route.name;
    const navigationParams = getNavigationRouteParams(
      getReactNavigationIntegrationConfig(),
      focused.route.params ?? {}
    );
    const name = isInitial ? 'cold_ttr' : 'warm_ttr';

    // The main session is a static shared object, available synchronously and
    // never null. Metrics are recorded against it via `recordNavigationMetric`.
    const mainSession = AppMetrics.getMainSession();

    if (isColdAppLaunch) {
      const appLaunchTtrSeconds = (now - appLaunchTime) / 1000;
      storage.hasRecordedInitialTtr = true;
      if (hasPendingInteractive) {
        storage.screenTimes[focused.key] = {
          ...storage.screenTimes[focused.key],
          lastInteractiveCall: now,
        };
      }
      recordNavigationMetric(mainSession, {
        timestamp,
        category: 'navigation',
        name,
        routeName: pathname,
        value: appLaunchTtrSeconds,
        params: { isAppLaunch: true, ...navigationParams },
      });
      if (hasPendingInteractive) {
        await emitTTI({
          session: mainSession,
          timestamp,
          routeName: pathname,
          value: appLaunchTtrSeconds,
          ...navigationParams,
        });
      }
      storage.pendingActions.length = 0;
      return;
    }

    if (!last) return;
    const ttrSeconds = (now - last.dispatchTime) / 1000;
    if (hasPendingInteractive) {
      storage.screenTimes[focused.key] = {
        ...storage.screenTimes[focused.key],
        lastInteractiveCall: now,
      };
    }

    recordNavigationMetric(mainSession, {
      timestamp,
      category: 'navigation',
      name,
      routeName: pathname,
      value: ttrSeconds,
      params: { isAppLaunch: false, ...navigationParams },
    });
    if (isFirstFocus) {
      blockingTime?.setMetric(
        {
          timestamp,
          category: 'navigation',
          name: 'tbt',
          routeName: pathname,
          params: navigationParams,
        },
        now
      );
    }
    if (hasPendingInteractive) {
      await emitTTI({
        session: mainSession,
        timestamp,
        routeName: pathname,
        value: ttrSeconds,
        ...navigationParams,
      });
    }
    storage.pendingActions.length = 0;
  };
}
