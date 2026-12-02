import AppMetrics from './module';

const DEFAULT_LONG_TASK_THRESHOLD_MS = 500;
// React Native sends a `longtask` entry only for a task of at least this duration.
const MIN_LONG_TASK_DURATION_MS = 50;

let installed = false;
// `null` turns off long task reports.
let thresholdMs: number | null = DEFAULT_LONG_TASK_THRESHOLD_MS;

/**
 * Sets the minimum long task duration that is reported, in milliseconds. Pass `null` or `undefined`
 * to go back to the default of 500 ms. Pass `0` or `false` to turn off long task reports. Called by
 * `Observe.configure`.
 *
 * @internal
 */
export function setLongTaskThreshold(value: number | false | null | undefined): void {
  value ??= DEFAULT_LONG_TASK_THRESHOLD_MS;
  if (value === false || value === 0) {
    thresholdMs = null;
  } else if (!(value > MIN_LONG_TASK_DURATION_MS)) {
    console.warn(
      `[expo-observe] Long task reports are turned off, because \`longTaskThreshold\` is ${value}. The value must be above ${MIN_LONG_TASK_DURATION_MS}, because React Native reports only tasks of at least ${MIN_LONG_TASK_DURATION_MS} ms. Set a value above ${MIN_LONG_TASK_DURATION_MS}, or set \`false\` to turn off long task reports without this warning.`
    );
    thresholdMs = null;
  } else {
    thresholdMs = value;
  }
}

/**
 * Reports each `longtask` performance entry longer than the threshold as a `js.long_task` warning.
 * React Native sends an entry only after the task ends and without a stack, so a permanent freeze
 * is never reported.
 *
 * Idempotent: only the first call installs. Called automatically when the app-metrics module
 * is imported.
 *
 * @private
 */
export function installLongTaskObserver(): void {
  if (installed) {
    return;
  }
  // Missing on web and on React Native versions without the performance APIs.
  if (
    typeof PerformanceObserver === 'undefined' ||
    !PerformanceObserver.supportedEntryTypes?.includes('longtask')
  ) {
    return;
  }
  installed = true;

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (thresholdMs === null || entry.duration <= thresholdMs) {
        continue;
      }
      AppMetrics.reportLongTask(entry.duration);
    }
  }).observe({ type: 'longtask' });
}
