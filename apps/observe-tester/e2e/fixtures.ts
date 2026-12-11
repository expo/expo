import { test as base } from '@e2e-dev/mobile';
import { expect } from 'e2e';
import { randomUUID } from 'node:crypto';

import type { E2EConfigName } from '../components/E2ERun';

type Run = {
  id: string;
  /**
   * Opens a screen by deep link. The app applies `config`, records a marker event with the run ID
   * and the phase, and then dispatches its stored events. This waits for the end of the dispatch,
   * or only for the marker when `until` is `recorded`. `config` names a config change in
   * `components/E2ERun.tsx`. A link that repeats the phase and the config of an earlier link only
   * opens the screen. The route `/` is the Metrics tab.
   */
  open(
    route: string,
    options?: { phase?: string; config?: E2EConfigName; until?: 'recorded' | 'settled' }
  ): Promise<void>;
};

export const test = base.extend<{
  run: Run;
  tap: (testId: string) => Promise<void>;
  /** Taps a control that ends the app process, waits for the crash, and starts the app again. */
  crash: (testId: string) => Promise<void>;
}>({
  run: async ({ app, device, platform, screen }, provide) => {
    const id = `${process.env.OBSERVE_E2E_RUN_ID ?? 'observe'}-${randomUUID()}`;
    // Each test starts a new process, so that it has a session of its own.
    await app.open();
    await device.closeApp();
    await provide({
      id,
      async open(route, { phase = 'main', config, until = 'settled' } = {}) {
        const params = new URLSearchParams({ runId: id, phase, ...(config && { config }) });
        await device.openLink(`observe://${route}?${params}`);
        if (platform === 'ios') {
          // A fresh iOS simulator can ask to open the app before it delivers the link. The engine does
          // not answer that prompt.
          const { client, selection } = device.unstable_raw;
          const alert = await client.command.alert({ ...selection, action: 'get' });
          if (
            alert.launchConfirmationPrompt === true &&
            typeof alert.message === 'string' &&
            alert.message.includes('Observe')
          ) {
            await device.alert('accept');
          }
        }
        await expect(screen.getByTestId('e2e-run-status')).toHaveText(
          until === 'settled' ? `${phase}: settled` : new RegExp(`^${phase}: (recorded|settled)$`),
          { timeout: 30_000 }
        );
      },
    });
  },
  tap: async ({ screen }, provide) => {
    await provide(async (testId) => {
      const target = screen.getByTestId(testId);
      // The mobile engine does not scroll to a control before it taps it. A control that does not
      // show after a short wait is lower on the screen, or higher after an earlier scroll.
      await target.waitFor({ timeout: 1000 }).catch(() =>
        screen.scrollUntilVisible(target, { timeout: 10_000 }).catch(async () => {
          await screen.scrollTo('top');
          await screen.scrollUntilVisible(target);
        })
      );
      // A scroll can stop with the control under the tab bar, where a tap fails.
      await target.tap().catch(async () => {
        await screen.swipe({ direction: 'down' });
        await target.tap();
      });
    });
  },
  crash: async ({ app, device, platform, screen }, provide) => {
    await provide(async (testId) => {
      const target = screen.getByTestId(testId);
      await screen.scrollUntilVisible(target);
      // The engine fails a tap when the app process ends during it. The check below proves the
      // crash.
      await target.tap().catch(() => {});
      if (platform === 'ios') {
        // The UI of an app that is not running cannot be read, but its application state can.
        const { client, selection } = device.unstable_raw;
        await expect
          .poll(async () => {
            const state = await client.command.appState(selection);
            return state.platform === 'ios' ? state.state : undefined;
          })
          .toBe('notRunning');
      } else {
        // A read of the screen can hang while the process ends.
        await expect(target).not.toBeVisible({ timeout: 15_000 });
      }
      // A fresh launch also clears the Android crash dialog.
      await app.open();
    });
  },
});
