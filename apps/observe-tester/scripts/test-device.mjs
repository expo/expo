import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const projectId = process.env.OBSERVE_E2E_PROJECT_ID;
const cli = process.env.OBSERVE_E2E_CLI ?? 'eas';
const args = process.argv.slice(2);
const list = args[0] === '--list';
const fixtureOrigin = 'https://observability--observe-tester-fixtures.expo.app';
const env = {
  ...process.env,
  E2E_TELEMETRY_DISABLED: '1',
  OBSERVE_E2E_HTTP_URL: process.env.OBSERVE_E2E_HTTP_URL ?? fixtureOrigin,
  OBSERVE_E2E_IMAGE_URL:
    process.env.OBSERVE_E2E_IMAGE_URL ?? `${fixtureOrigin}/fixtures/oversized.png`,
  OBSERVE_E2E_RUN_ID: randomUUID(),
  OBSERVE_E2E_STARTED_AT: new Date(Date.now() - 60_000).toISOString(),
};

function check(command, flags, options) {
  const result = spawnSync(command, flags, { encoding: 'utf8', env, ...options });
  if (result.error || result.status !== 0) {
    throw new Error(
      `${command} ${flags[0]} failed: ${result.error?.message || result.stderr?.trim() || result.status}`
    );
  }
  return result.stdout;
}

try {
  if (!list && !args.includes('--help') && !args.includes('-h')) {
    if (!projectId || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(projectId)) {
      throw new Error('Set OBSERVE_E2E_PROJECT_ID to the UUID of the test EAS project.');
    }
    const commands = ['events', 'session', 'metrics', 'event', 'errors', 'traces', 'trace'];
    for (const command of commands) {
      const help = check(cli, [`observe:${command}`, '--help'], { timeout: 15_000 });
      if (command === 'events' && !help.includes('--property')) {
        throw new Error('Install EAS CLI 27.11.0 or later with observe:events --property support.');
      }
    }
    const queryFlags = ['--project-id', projectId, '--json', '--non-interactive'];
    const testEnvironment = ['--environment', 'observe-tester-e2e'];
    check(
      cli,
      ['observe:events', 'observe-e2e.marker', '--limit', '1', ...testEnvironment, ...queryFlags],
      {
        timeout: 30_000,
      }
    );
    check(cli, ['observe:session', '00000000-0000-4000-8000-000000000000', ...queryFlags], {
      timeout: 30_000,
    });
    check(
      cli,
      ['observe:traces', '--all-spans', '--limit', '1', ...testEnvironment, ...queryFlags],
      {
        timeout: 30_000,
      }
    );
    console.info(`Observe test run ${env.OBSERVE_E2E_RUN_ID}`);
    for (const [name, reason] of [
      ['network', !env.OBSERVE_E2E_HTTP_URL && 'set OBSERVE_E2E_HTTP_URL'],
      ['oversized image', !env.OBSERVE_E2E_IMAGE_URL && 'set OBSERVE_E2E_IMAGE_URL'],
      ['OTA', !env.OBSERVE_E2E_UPDATE_ID && 'set OBSERVE_E2E_UPDATE_ID'],
    ]) {
      if (reason) console.info(`Omitting ${name} cases (${reason}).`);
    }
  }
  check('e2e', list ? ['list', ...args.slice(1)] : ['run', ...args], { stdio: 'inherit' });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
