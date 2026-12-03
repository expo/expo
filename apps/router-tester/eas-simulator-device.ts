/// <reference types="node" />

import type { DeviceProvider } from '@e2e-dev/mobile';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

interface SimulatorResponse {
  id?: string;
  deviceRunSessionUrl?: string;
  remoteConfig?: {
    agentDeviceRemoteSessionUrl?: string;
    agentDeviceRemoteSessionToken?: string;
  };
}

async function simulator<T>(
  args: string[],
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
  signal?: AbortSignal
) {
  try {
    const eas = createRequire(join(cwd, 'package.json')).resolve('eas-cli/bin/run');
    const stdout = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, [eas, ...args, '--non-interactive', '--json'], {
        cwd,
        env: { NODE_ENV: process.env.NODE_ENV, ...env },
        signal,
        killSignal: 'SIGINT',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      let output = '';
      let error: Error | undefined;
      child.stdout.setEncoding('utf8').on('data', (chunk) => {
        output += chunk;
      });
      child.on('error', (cause) => {
        error = cause;
      });
      child.once('close', (code) => {
        // Wait for the CLI to finish its SIGINT cleanup before checking for orphaned sessions.
        if (error || code !== 0) {
          reject(error ?? new Error(`EAS CLI exited with code ${code}.`));
        } else {
          resolve(output);
        }
      });
    });
    return JSON.parse(stdout) as T;
  } catch {
    throw new Error(
      `EAS CLI could not complete ${args[0]}. Check the project's EAS access and simulator session logs.`
    );
  }
}

export function easSimulatorDevice(): DeviceProvider {
  // EAS reads the project from its working directory, and release gets no project root.
  let cwd = '';
  return {
    name: 'EAS Simulator',
    async acquire({ platform, projectRoot, env, runId, log, signal }) {
      const buildId = env.ROUTER_TESTER_EAS_BUILD_ID;
      if (!buildId) {
        throw new Error(
          'Set ROUTER_TESTER_EAS_BUILD_ID to a finished EAS build for this platform.'
        );
      }

      cwd = projectRoot;
      try {
        signal.throwIfAborted();
        const { id, deviceRunSessionUrl, remoteConfig } = await simulator<SimulatorResponse>(
          [
            'simulator:start',
            '--platform',
            platform,
            '--type',
            'agent-device',
            '--build-id',
            buildId,
            '--name',
            `Router Tester E2E (${platform}, ${runId})`,
            '--tag',
            runId,
            '--max-idle-time-minutes',
            '60',
          ],
          cwd,
          env,
          signal
        );
        signal.throwIfAborted();
        const baseUrl = remoteConfig?.agentDeviceRemoteSessionUrl;
        const authToken = remoteConfig?.agentDeviceRemoteSessionToken;
        if (!id || !baseUrl || !authToken) {
          throw new Error('EAS Simulator did not return an agent-device connection.');
        }

        if (deviceRunSessionUrl) {
          log(deviceRunSessionUrl);
        }
        return { id, daemon: { baseUrl, authToken } };
      } catch (error) {
        try {
          const { sessions } = await simulator<{ sessions: { id: string }[] }>(
            [
              'simulator:list',
              '--status',
              'new',
              '--status',
              'queued',
              '--status',
              'starting',
              '--status',
              'in-progress',
              '--type',
              'agent-device',
              '--tag',
              runId,
            ],
            cwd,
            env
          );
          const results = await Promise.allSettled(
            sessions.map(({ id }) => simulator(['simulator:stop', '--id', id], cwd, env))
          );
          if (results.some(({ status }) => status === 'rejected')) {
            log('Could not stop every EAS Simulator session for this run.');
          }
        } catch {
          log('Could not list EAS Simulator sessions for cleanup.');
        }
        throw error;
      }
    },
    async release({ id }, { env, signal }) {
      await simulator(['simulator:stop', '--id', id], cwd, env, signal);
    },
  };
}
