/// <reference types="node" />

import type { DeviceProvider } from '@e2e-dev/mobile';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

interface SimulatorResponse {
  id?: string;
  deviceRunSessionUrl?: string;
  remoteConfig?: {
    agentDeviceRemoteSessionUrl?: string;
    agentDeviceRemoteSessionToken?: string;
  };
}

async function simulator(
  args: string[],
  cwd: string,
  env: Readonly<Record<string, string | undefined>>
) {
  try {
    const { stdout } = await exec(
      'npx',
      ['--yes', 'eas-cli@27.11.0', ...args, '--non-interactive', '--json'],
      { cwd, env: { NODE_ENV: process.env.NODE_ENV, ...env }, encoding: 'utf8' }
    );
    return JSON.parse(stdout) as SimulatorResponse;
  } catch {
    throw new Error(
      `EAS CLI could not complete ${args[0]}. Check the project's EAS access and simulator session logs.`
    );
  }
}

export function easSimulatorDevice(): DeviceProvider {
  return {
    name: 'EAS Simulator',
    async acquire({ platform, projectRoot, env, runId, log }) {
      const buildId = env.ROUTER_TESTER_EAS_BUILD_ID;
      if (!buildId) {
        throw new Error(
          'Set ROUTER_TESTER_EAS_BUILD_ID to a finished EAS build for this platform.'
        );
      }

      const { id, deviceRunSessionUrl, remoteConfig } = await simulator(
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
        ],
        projectRoot,
        env
      );
      const baseUrl = remoteConfig?.agentDeviceRemoteSessionUrl;
      const authToken = remoteConfig?.agentDeviceRemoteSessionToken;
      if (!id || !baseUrl || !authToken) {
        if (id) {
          await simulator(['simulator:stop', '--id', id], projectRoot, env);
        }
        throw new Error('EAS Simulator did not return an agent-device connection.');
      }

      if (deviceRunSessionUrl) {
        log(deviceRunSessionUrl);
      }
      return { id, daemon: { baseUrl, authToken } };
    },
    async release({ id }, { env }) {
      await simulator(['simulator:stop', '--id', id], process.cwd(), env);
    },
  };
}
