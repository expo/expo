import chalk from 'chalk';

import * as Log from '../log';
import { waitForActionAsync } from '../utils/delay';
import { isPortListeningAsync } from '../utils/freeport';

const WAIT_LIMIT_MS = 60_000;
const POLL_INTERVAL_MS = 250;

/** Waits for the dev server that another process runs on the port to accept connections, and warns when it doesn't in time. */
export async function waitForReusedDevServerAsync(port: number): Promise<void> {
  if (await isPortListeningAsync(port)) {
    return;
  }

  Log.log(chalk`› Waiting for the dev server on port ${port} to start`);
  const isListening = await waitForActionAsync({
    action: () => isPortListeningAsync(port),
    interval: POLL_INTERVAL_MS,
    maxWaitTime: WAIT_LIMIT_MS,
  });
  if (!isListening) {
    Log.warn(
      chalk`No dev server is running on port ${port}, so the app can't load its JavaScript yet. Start one with {bold npx expo start --port ${port}}, then reload the app.`
    );
  }
}
