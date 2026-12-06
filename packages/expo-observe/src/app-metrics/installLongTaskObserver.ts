import AppMetrics from './module';

// React Native sends a `longtask` entry only for a task of at least this duration.
const MIN_LONG_TASK_DURATION_MS = 50;

let observer: PerformanceObserver | null = null;
let thresholdMs: number | null = null;

/**
 * Sets the long task threshold in milliseconds. Pass `null` or `undefined` to stop observing.
 *
 * @internal
 */
export function setLongTaskThreshold(value: number | null | undefined): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= MIN_LONG_TASK_DURATION_MS) {
    thresholdMs = null;
    observer?.disconnect();
    observer = null;
    if (value != null) {
      console.warn(
        `[expo-observe] Long task reporting is off. Set \`longTaskThreshold\` to a finite number above ${MIN_LONG_TASK_DURATION_MS} ms to enable it.`
      );
    }
    return;
  }

  thresholdMs = value;
  installLongTaskObserver();
}

/**
 * Reports each `longtask` performance entry longer than the threshold as a `js.long_task` warning.
 * React Native sends an entry only after the task ends and without a stack, so a permanent freeze
 * is never reported.
 */
function installLongTaskObserver(): void {
  if (observer) {
    return;
  }
  // Missing on web and on React Native versions without the performance APIs.
  if (
    typeof PerformanceObserver === 'undefined' ||
    !PerformanceObserver.supportedEntryTypes?.includes('longtask')
  ) {
    return;
  }
  const longTaskObserver = new PerformanceObserver((list) => {
    if (observer !== longTaskObserver) {
      return;
    }
    for (const entry of list.getEntries()) {
      if (thresholdMs === null || entry.duration <= thresholdMs) {
        continue;
      }
      AppMetrics.reportLongTask(entry.duration);
    }
  });
  longTaskObserver.observe({ type: 'longtask' });
  observer = longTaskObserver;
}
