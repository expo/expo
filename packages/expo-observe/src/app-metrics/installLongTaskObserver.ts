import AppMetrics from './module';

// React Native sends a `longtask` entry only for a task of at least this duration.
const MIN_LONG_TASK_DURATION_MS = 50;

let installed = false;
// `null` turns off long task reports.
let thresholdMs: number | null = null;

/**
 * Sets the minimum long task duration that is reported, in milliseconds, and installs the long task
 * observer on the first valid value. Pass `null` or `undefined` to turn off long task reports.
 * Called by `Observe.configure`.
 *
 * @internal
 */
export function setLongTaskThreshold(value: number | null | undefined): void {
  if (value == null) {
    thresholdMs = null;
  } else if (Number.isNaN(value) || value <= MIN_LONG_TASK_DURATION_MS) {
    console.warn(
      `[expo-observe] Long task reports are turned off, because \`longTaskThreshold\` is ${value}. The value must be above ${MIN_LONG_TASK_DURATION_MS}, because React Native reports only tasks of at least ${MIN_LONG_TASK_DURATION_MS} ms. Set a value above ${MIN_LONG_TASK_DURATION_MS}, or remove \`longTaskThreshold\` to turn off long task reports without this warning.`
    );
    thresholdMs = null;
  } else {
    thresholdMs = value;
    installLongTaskObserver();
  }
}

/**
 * Reports each `longtask` performance entry longer than the threshold as a `js.long_task` warning.
 * React Native sends an entry only after the task ends and without a stack, so a permanent freeze
 * is never reported. Only the first call installs.
 */
function installLongTaskObserver(): void {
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
