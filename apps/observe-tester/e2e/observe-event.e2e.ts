/// <reference types="node" />

import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function execEasCli<T>(args: string[]): Promise<T> {
  const { stdout } = await execFileAsync(process.env.EAS_CLI_BINARY ?? 'eas', [...args, '--json'], {
    timeout: 15_000,
  });
  return JSON.parse(stdout);
}

test('Observe dispatches an event from the Debug screen', async ({ app, device, screen }) => {
  test.setTimeout(240_000);
  const runId = `${new Date().toISOString()}-${randomUUID()}`;

  await app.open();
  await device.openLink(`observe://debug?workflowRunId=${encodeURIComponent(runId)}`);

  const send = screen.getByTestId('send-workflow-event');
  await expect(send).toBeVisible();
  await send.tap();
  await expect(screen.getByTestId('workflow-event-dispatched')).toBeVisible({ timeout: 45_000 });

  await test.step('Verify the event in EAS Observe', async () => {
    const args = ['observe:events', 'workflow-check', '--property', `run_id=${runId}`];
    if (process.env.OBSERVE_PROJECT_ID) {
      args.push('--project-id', process.env.OBSERVE_PROJECT_ID);
    }

    await expect
      .poll(
        async () => {
          const { events } = await execEasCli<{ events: unknown[] }>(args);
          return events.length;
        },
        { timeout: 120_000, intervals: [10_000], message: `Observe event ${runId}` }
      )
      .toBeGreaterThan(0);
  });
});
