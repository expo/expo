import { expect } from 'e2e';
import { setTimeout as delay } from 'node:timers/promises';

import { events, marker, markers, poll, property } from './eas-observe';
import { test } from './fixtures';

test(
  'Dispatches automatically on background and starts a new main session after restart',
  { timeout: 270_000 },
  async ({ device, platform, run, tap }) => {
    // The dispatch of the link is done before the tap. Only the background dispatch sends the
    // event.
    const sendOnBackground = async (phase: string, severity: string) => {
      await run.open('debug', { phase });
      await tap(`log-event-${severity}`);
      await device.home();
      const found = await marker(run.id, phase);
      await poll(
        `${severity} event sent on background in ${found.sessionId}`,
        () => events(`debug.${severity}_button_pressed`, found.sessionId),
        (items) => items.length > 0
      );
      return found;
    };
    const first = await sendOnBackground('main', 'info');
    const resumed = await sendOnBackground('resumed', 'warn');
    expect(resumed.sessionId).toBe(first.sessionId);
    if (platform === 'ios') {
      const firstForeground = property(first.properties, 'foreground_id')?.value;
      const secondForeground = property(resumed.properties, 'foreground_id')?.value;
      expect(firstForeground).toBeTruthy();
      expect(secondForeground).toBeTruthy();
      expect(secondForeground).not.toBe(firstForeground);
    }
    await device.closeApp();
    const restarted = await sendOnBackground('restarted', 'debug');
    expect(restarted.sessionId).not.toBe(first.sessionId);
  }
);

test(
  'Dispatches queued events after Android connectivity returns',
  { platforms: ['android'], tags: ['local-only'], timeout: 180_000 },
  async ({ device, run }) => {
    try {
      await device.setAirplaneMode(true);
      // The dispatch cannot end while the device is offline.
      await run.open('debug', { until: 'recorded' });
      await device.home();
      // An online background dispatch reaches EAS Observe within a few seconds. A marker that is
      // still missing after this wait stayed on the offline device.
      await delay(20_000);
      // `poll` retries a failed CLI call.
      expect(
        await poll(
          `markers of ${run.id}`,
          () => markers(run.id),
          () => true
        )
      ).toEqual([]);
    } finally {
      await device.setAirplaneMode(false);
    }
    await marker(run.id);
  }
);

test(
  'Drops disabled events and sends new events once dispatch is re-enabled',
  { timeout: 180_000 },
  async ({ device, run, tap }) => {
    await run.open('debug', { config: 'dispatch-disabled' });
    await tap('log-event-trace');
    // Each link dispatches. This dispatch drops the event, because dispatch is disabled.
    await run.open('debug', { phase: 'dropped', config: 'dispatch-disabled' });
    await run.open('debug', { phase: 'resumed', config: 'default' });
    await tap('log-event-info');
    await device.home();
    const { sessionId } = await marker(run.id, 'resumed');
    await poll(
      `event after re-enabling dispatch in ${sessionId}`,
      () => events('debug.info_button_pressed', sessionId),
      (items) => items.length > 0
    );
    expect(await events('debug.trace_button_pressed', sessionId)).toEqual([]);
  }
);
