import { expect } from 'e2e';

import { marker, names, poll, session } from './eas-observe';
import { test } from './fixtures';

test(
  'Sends startup metrics and app metadata',
  { timeout: 270_000 },
  async ({ device, run, screen, tap }) => {
    await run.open('/');
    await tap('metrics-mark-interactive');
    // The button fetches a page before it marks the app interactive.
    await expect(screen.getByTestId('metrics-marked-interactive')).toBeVisible({ timeout: 30_000 });
    await device.home();
    const { sessionId } = await marker(run.id);
    const expected = ['ttr', 'tti'].map((name) => `expo.app_startup.${name}`);
    const launchMetrics = [
      'expo.app_startup.cold_launch_time',
      'expo.app_startup.warm_launch_time',
    ];
    const result = await poll(
      `startup metrics for ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        expected.every((name) => names(entries).includes(name)) &&
        entries.some((entry) => launchMetrics.includes(entry.name))
    );
    expect(result.metadata?.appVersion).toBeTruthy();
    expect(result.metadata?.appBuildNumber).toBeTruthy();
    for (const name of expected) {
      expect(result.entries.find((entry) => entry.name === name)?.value).toBeGreaterThanOrEqual(0);
    }
    const bundleTime = result.entries.find(
      (entry) => entry.name === 'expo.app_startup.bundle_load_time'
    );
    if (bundleTime) expect(bundleTime.value).toBeGreaterThanOrEqual(0);
  }
);
