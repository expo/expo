import { expect } from 'e2e';

import { eas, errorEntries, hasMessage, marker, poll, session } from './eas-observe';
import { test } from './fixtures';

test(
  'Sends an Android native crash after relaunch',
  { platforms: ['android'], timeout: 270_000 },
  async ({ run, screen, tap }) => {
    await run.open('debug');
    const { sessionId } = await marker(run.id);
    await tap('crash-fatalError');
    await expect(screen.getByTestId('crash-fatalError')).not.toBeVisible();
    await run.open('debug', { phase: 'restarted' });
    await poll(
      `native crash in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        entries.some((entry) => hasMessage(entry, 'Intentional crash for crash-reporting test'))
    );
  }
);

test('Sends an uncaught fatal JS error', { timeout: 270_000 }, async ({ run, screen, tap }) => {
  await run.open('debug');
  const { sessionId } = await marker(run.id);
  await tap('js-error-error');
  await expect(screen.getByTestId('js-error-error')).not.toBeVisible();
  await run.open('debug', { phase: 'restarted' });
  const [error] = await errorEntries(sessionId, ['Plain Error thrown a few frames down']);
  const detail = await eas<{ event: { isFatal?: boolean } }>('event', error.id);
  expect(detail.event.isFatal).toBe(true);
});
