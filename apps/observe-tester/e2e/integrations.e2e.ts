import { expect } from 'e2e';
import { setTimeout as delay } from 'node:timers/promises';

import { fixtureOrigin } from '../utils/fixtureHost';
import { errorEntries, events, marker, names, poll, property, session } from './eas-observe';
import { test } from './fixtures';

test(
  'Sends integration warnings and errors and observes a JS long task',
  { timeout: 270_000 },
  async ({ device, run, tap }) => {
    await run.open('examples/reanimated');
    await tap('reanimated-run-all');
    await run.open('debug', { phase: 'long-task' });
    await tap('hang-js-1s');
    // The button blocks JS for one second. Observe records the long task after the block ends.
    await delay(2000);
    await device.home();
    const { sessionId } = await marker(run.id);
    await poll(
      `Reanimated warning and JS long task in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        ['reanimated.warning', 'js.long_task'].every((name) => names(entries).includes(name))
    );
    const [error] = await errorEntries(sessionId, [
      'Sample error from the React Native runtime (observe-tester)',
    ]);
    expect(error.name).toBe('reanimated.error');
  }
);

test(
  'Sends an oversized image event with its query parameters removed',
  { timeout: 180_000 },
  async ({ device, run, screen }) => {
    await run.open('examples/expo-image/too-big-image');
    await expect(screen.getByTestId('too-big-image-loaded')).toBeVisible({ timeout: 30_000 });
    await device.home();
    const { sessionId } = await marker(run.id);
    const received = await poll(
      `oversized image in ${sessionId}`,
      () => events('expo-image.oversized', sessionId),
      (items) => items.length > 0
    );
    expect(
      received.some(
        (item) =>
          property(item.properties, 'url')?.value === `${fixtureOrigin}/fixtures/oversized.png` &&
          property(item.properties, 'urlSanitized')?.value === 'true'
      )
    ).toBe(true);
  }
);
