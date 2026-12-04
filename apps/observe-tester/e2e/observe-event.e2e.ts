import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

test('Observe dispatches an event from the Debug screen', async ({ app, device, screen }) => {
  test.setTimeout(60_000);
  const runId = process.env.OBSERVE_RUN_ID;
  if (!runId) throw new Error('Set OBSERVE_RUN_ID to identify the event for this run.');

  await app.open();
  await device.openLink(`observe://debug?workflowRunId=${encodeURIComponent(runId)}`);

  const send = screen.getByTestId('send-workflow-event');
  await expect(send).toBeVisible();
  await send.tap();
  await expect(screen.getByTestId('workflow-event-dispatched')).toBeVisible({ timeout: 45_000 });
});
