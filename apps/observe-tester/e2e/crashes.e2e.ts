import { expect } from 'e2e';

import { eas, errorEntries, hasMessage, marker, poll, session } from './eas-observe';
import { test } from './fixtures';

test(
  'Sends an Android native crash after relaunch',
  { platforms: ['android'], timeout: 270_000 },
  async ({ crash, run }) => {
    await run.open('debug');
    const { sessionId } = await marker(run.id);
    await crash('crash-fatalError');
    await run.open('debug', { phase: 'restarted' });
    await poll(
      `native crash in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) =>
        entries.some((entry) => hasMessage(entry, 'Intentional crash for crash-reporting test'))
    );
  }
);

test('Sends an uncaught fatal JS error', { timeout: 270_000 }, async ({ crash, run }) => {
  await run.open('debug');
  const { sessionId } = await marker(run.id);
  await crash('js-error-error');
  await run.open('debug', { phase: 'restarted' });
  const [error] = await errorEntries(sessionId, ['Plain Error thrown a few frames down']);
  const detail = await eas<{ event: { isFatal?: boolean } }>('event', error.id);
  expect(detail.event.isFatal).toBe(true);
});
