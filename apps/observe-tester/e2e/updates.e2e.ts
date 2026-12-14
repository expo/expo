import { expect } from 'e2e';

import { marker, names, poll, session } from './eas-observe';
import { test } from './fixtures';

const updateId = process.env.OBSERVE_E2E_UPDATE_ID;

test(
  'Sends an update download metric and attributes events to the loaded update',
  {
    timeout: 270_000,
    tags: ['ota', 'local-only'],
    skip: !updateId && 'Publish a fixture to the test channel and set OBSERVE_E2E_UPDATE_ID',
  },
  async ({ run, screen, tap }) => {
    await run.open('/');
    const { sessionId } = await marker(run.id);
    await tap('updates-check');
    await expect(screen.getByTestId('updates-download')).toBeVisible({ timeout: 30_000 });
    await tap('updates-download');
    await expect(screen.getByTestId('updates-launch')).toBeVisible({ timeout: 30_000 });
    await tap('metrics-dispatch');
    await poll(
      `update download duration in ${sessionId}`,
      () => session(sessionId),
      ({ entries }) => names(entries).includes('expo.updates.download_time')
    );
    await tap('updates-launch');
    await expect(screen.getByTestId('updates-current')).toHaveText(
      `Currently running ${updateId}`,
      { timeout: 30_000 }
    );
    await run.open('/', { phase: 'updated' });
    expect((await marker(run.id, 'updated')).appUpdateId).toBe(updateId);
  }
);
