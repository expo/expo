import { getConfig } from '@expo/config';
import chalk from 'chalk';

import * as Log from '../log';
import { startInterfaceAsync } from '../start/interface/startInterface';
import type { BundlerStartOptions } from '../start/server/BundlerDevServer';
import { DevServerManager } from '../start/server/DevServerManager';
import { waitForActionAsync } from '../utils/delay';
import { env } from '../utils/env';
import { isPortListeningAsync } from '../utils/freeport';
import { isInteractive } from '../utils/interactive';
import type { EnvironmentMode } from '../utils/nodeEnv';

const EXTERNAL_DEV_SERVER_WAIT_LIMIT_MS = 60_000;
const EXTERNAL_DEV_SERVER_POLL_INTERVAL_MS = 250;

export async function startBundlerAsync(
  projectRoot: string,
  {
    port,
    headless,
    scheme,
    mode,
  }: {
    port: number;
    headless?: boolean;
    scheme?: string;
    mode: EnvironmentMode;
  }
): Promise<DevServerManager> {
  const options: BundlerStartOptions = {
    port,
    headless,
    devClient: true,
    minify: false,
    mode,

    location: {
      scheme,
    },
  };

  const devServerManager = await DevServerManager.startMetroAsync(projectRoot, options);

  if (headless && mode === 'development') {
    await waitForExternalDevServerAsync(port);
  }

  // Present the Terminal UI.
  if (!headless && isInteractive()) {
    // Only read the config if we are going to use the results.
    const { exp } = getConfig(projectRoot, {
      // We don't need very many fields here, just use the lightest possible read.
      skipSDKVersionRequirement: true,
      skipPlugins: true,
    });
    await startInterfaceAsync(devServerManager, {
      platforms: exp.platforms ?? [],
    });
  } else {
    // Display the server location in CI...
    const url = devServerManager.getDefaultDevServer()?.getDevServerUrl();

    if (url) {
      if (env.__EXPO_E2E_TEST) {
        // Print the URL to stdout for tests
        console.info(`[__EXPO_E2E_TEST:server] ${JSON.stringify({ url })}`);
      }
      Log.log(chalk`Waiting on {underline ${url}}`);
    }
  }

  if (!options.headless) {
    await devServerManager.watchEnvironmentVariables();
    await devServerManager.bootstrapTypeScriptAsync();
  }

  return devServerManager;
}

async function waitForExternalDevServerAsync(port: number) {
  if (await isPortListeningAsync(port)) {
    return;
  }

  Log.log(chalk`\u203A Waiting for the dev server on port ${port} to start`);
  const isListening = await waitForActionAsync({
    action: () => isPortListeningAsync(port),
    interval: EXTERNAL_DEV_SERVER_POLL_INTERVAL_MS,
    maxWaitTime: EXTERNAL_DEV_SERVER_WAIT_LIMIT_MS,
  });
  if (!isListening) {
    Log.warn(
      chalk`No dev server is running on port ${port}, so the app can't load its JavaScript yet. Start one with {bold npx expo start --port ${port}}, then reload the app.`
    );
  }
}
