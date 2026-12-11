import AppMetrics from '../../app-metrics';
import { getNavigationRouteParams } from '../navigationConfig';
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

    for (const key of mounted.keys()) {
      storage.renderedScreensIds.add(key);
    }

    if (focused.key === previousFocusedKey) return;
    if (previousFocusedKey != null) delete storage.screenTimes[previousFocusedKey];
    previousFocusedKey = focused.key;

    const last = storage.pendingActions[storage.pendingActions.length - 1];
    const isColdAppLaunch = !storage.hasRecordedInitialTtr;
    const dispatchTime = isColdAppLaunch ? appLaunchTime : last?.dispatchTime;
    const readyTime = storage.screenTimes[focused.key]?.lastInteractiveCall;
    // A ready effect can run before the state listener. On a warm route,
    // a marker from the time it spent in the background belongs to no visit.
    const hasPendingInteractive =
      readyTime != null && (isInitial || (dispatchTime != null && readyTime >= dispatchTime));
    storage.screenTimes[focused.key] = { dispatchTime };

    const isFirstFocus = !focusedKeys.has(focused.key);
    focusedKeys.add(focused.key);

    const pathname = getPathname(state) ?? focused.route.name;
    const navigationParams = getNavigationRouteParams(
      getReactNavigationIntegrationConfig(),
      focused.route.params ?? {}
    );
    const name = isInitial ? 'cold_ttr' : 'warm_ttr';

    // The main session is a static shared object, available synchronously and
    // never null. Metrics are recorded against it directly via `addMetric`.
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
      mainSession.addMetric({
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

    mainSession.addMetric({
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
