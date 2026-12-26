import spawnAsync from '@expo/spawn-async';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

import { getFailedFlowsFromJUnitReport } from './maestro-junit-report';

const MAESTRO_DRIVER_STARTUP_TIMEOUT = String(180_000);
const MAESTRO_CLI_NO_ANALYTICS = '1';

export const MAESTRO_ENV_VARS = {
  MAESTRO_DRIVER_STARTUP_TIMEOUT,
  MAESTRO_CLI_NO_ANALYTICS,
  MAESTRO_USE_GRAALJS: 'true',
};

export type StartMode = 'BUILD' | 'TEST' | 'BUILD_AND_TEST';

export const TEST_DURATION_LABEL = 'test duration';

export function getStartMode(programFilename: string): StartMode {
  const programIndex = process.argv.findIndex((argv) => argv === programFilename);
  const startModeArg = process.argv[programIndex + 1];
  if (startModeArg === '--build') {
    return 'BUILD';
  }
  if (startModeArg === '--test') {
    return 'TEST';
  }
  return 'BUILD_AND_TEST';
}

export interface MaestroFlowParams {
  appId: string;
  e2eDir: string;
}

export async function createMaestroFlowAsync({
  appId,
  e2eDir,
}: MaestroFlowParams): Promise<string> {
  const inputFile = await import('../../e2e/TestSuite-test.native.js');
  const testCases = inputFile.TESTS as string[];
  const MAESTRO_GENERATED_FLOW = 'maestro-generated.yaml';
  const workflowFile = path.join(e2eDir, MAESTRO_GENERATED_FLOW);

  const contents = [
    `\
appId: ${appId}
jsEngine: graaljs
---
- clearState
`,
  ];

  for (const testCase of testCases) {
    contents.push(`\
- openLink: bareexpo://test-suite/run?tests=${testCase}
# make sure we're running the right test. Wait rather than assert instantly: after
# clearState the app cold-starts, and the selection header may not have rendered yet.
- extendedWaitUntil:
    visible:
      id: "test_suite_selection_query_text"
      text: "${testCase}"
    timeout: 30000
- extendedWaitUntil:
    visible:
      id: "test_suite_text_results"
    timeout: 120000
- assertVisible:
    id: "test_suite_summary_result_text"
    text: "All tests passed!"
`);
  }

  await fs.writeFile(workflowFile, contents.join('\n'));
  return workflowFile;
}

export async function ensureDirAsync(dirPath: string): Promise<void> {
  try {
    await fs.mkdir(dirPath, { recursive: true });
  } catch (e: any) {
    if (e.code !== 'EEXIST') {
      throw e;
    }
  }
}

export async function retryAsync<T>(
  fn: (retryNumber: number) => Promise<T>,
  retries: number,
  delayAfterErrorMs: number = 5000
): Promise<T> {
  let lastError: Error | undefined;
  for (let i = 0; i < retries; ++i) {
    try {
      return await fn(i);
    } catch (e) {
      lastError = e as Error;
      await delayAsync(delayAfterErrorMs);
    }
  }
  throw lastError;
}

export async function fileExistsAsync(file: string): Promise<boolean> {
  return (await fs.stat(file).catch(() => null))?.isFile() ?? false;
}

export async function delayAsync(timeMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, timeMs));
}

export function prettyPrintTestSuiteLogs(logs: string[]) {
  const lastTestSuiteLog = logs.reverse().find((logItem) => logItem.includes('TEST-SUITE-END'));
  if (!lastTestSuiteLog) {
    return '';
  }
  const failures = readFailures(lastTestSuiteLog);
  if (!failures) {
    return '';
  }
  const result = [];
  result.push('  ❌ Test suite had following test failures:');
  failures.split('\n').forEach((failure) => {
    if (failure.length > 0) {
      result.push(`    ${failure}`);
    }
  });
  return result.join('\n');
}

/**
 * Reads the `failures` field of a `[TEST-SUITE-END]` line. logcat cuts a line at about 4 KB, so
 * the JSON of a suite with many results does not parse. `failures` comes before `results` in the
 * line, so this field is usually complete.
 */
function readFailures(line: string): string | null {
  const match = line.match(/"failures":"((?:[^"\\]|\\.)*)(")?/);
  if (!match) {
    return null;
  }
  const [, escaped, closingQuote] = match;
  let failures: string;
  try {
    failures = JSON.parse(`"${escaped}"`);
  } catch {
    // The line ends inside an escape sequence.
    failures = escaped;
  }
  return closingQuote ? failures : `${failures}\n(the log line ends here)`;
}

// The test-suite app logs one line with this marker for each pending spec (`TestScreen.tsx`).
const PENDING_SPEC_MARKER = '[TEST-SUITE-PENDING]';

// The reasons Jasmine gives to specs that `xit` and `xdescribe` disable.
const DISABLED_SPEC_REASONS = new Set(['Temporarily disabled with xit', '']);

export type PendingSpec = { spec: string; reason: string };

/**
 * Reads the specs that the test-suite app skipped at run time, for example because a host they
 * need did not answer. Specs that `xit` or `xdescribe` disable are left out: they skip on
 * purpose (for example on the other platform) and would show in every run. A spec that is
 * logged more than once is returned once.
 */
export function findPendingSpecs(logs: string[]): PendingSpec[] {
  const specs = new Map<string, PendingSpec>();
  for (const line of logs) {
    const index = line.indexOf(PENDING_SPEC_MARKER);
    if (index === -1) {
      continue;
    }
    try {
      const { spec, reason = '' } = JSON.parse(line.slice(index + PENDING_SPEC_MARKER.length));
      if (DISABLED_SPEC_REASONS.has(reason)) {
        continue;
      }
      specs.set(spec, { spec, reason });
    } catch {
      // The log tool cut the line.
    }
  }
  return [...specs.values()];
}

/**
 * Prints the pending specs and adds one warning annotation for each reason. A pending spec does
 * not fail the run, so without this a passing run does not show that some specs did not run.
 */
export function reportPendingSpecs(logs: string[]): void {
  const specs = findPendingSpecs(logs);
  if (specs.length === 0) {
    return;
  }
  console.warn(`\n⚠️ ${specs.length} test(s) were skipped:`);
  const countByReason = new Map<string, number>();
  for (const { spec, reason } of specs) {
    console.warn(`  - ${spec} (${reason})`);
    countByReason.set(reason, (countByReason.get(reason) ?? 0) + 1);
  }
  for (const [reason, count] of countByReason) {
    annotate('warning', 'Skipped tests', `${count} test(s) skipped: ${reason}`);
  }
}

export async function printImageComparisonServerLogs(): Promise<void> {
  const dir = path.join(process.env.HOME || '', '.maestro', 'tests');
  try {
    const entries = await fs.readdir(dir);
    const matches = entries.filter((name) => name.startsWith('screenshot-server-logs'));
    if (matches.length === 0) {
      return;
    }
    const stats = await Promise.all(
      matches.map(async (name) => ({ name, mtime: (await fs.stat(path.join(dir, name))).mtimeMs }))
    );
    stats.sort((a, b) => b.mtime - a.mtime);
    const latest = path.join(dir, stats[0].name);
    const contents = await fs.readFile(latest, 'utf8');
    console.log(`\n\n  📜 Image comparison server logs (${latest}):\n`);
    console.log(contents);
  } catch (e: any) {
    console.warn(`\n  ⚠️  Could not read image comparison server logs: ${e?.message ?? e}`);
  }
}

export function setupLogger(command: string, signal: AbortSignal): () => Promise<string[]> {
  const [cmd, ...params] = command.split(' ');
  const loggerProcess = spawnAsync(cmd, params);

  // Kill process when aborted
  signal.addEventListener(
    'abort',
    async () => {
      if (loggerProcess.child) {
        loggerProcess.child.kill('SIGTERM');
      }
      try {
        await loggerProcess;
      } catch {}
    },
    { once: true }
  );

  return async () => {
    try {
      const { output } = await loggerProcess;
      return output.flatMap((o) => o.split('\n'));
    } catch (error) {
      return error.output.flatMap((o) => o.split('\n'));
    }
  };
}

export const getCustomMaestroFlowsAsync = async (
  e2eDir: string,
  platform?: 'android' | 'ios'
): Promise<string[]> => {
  const ignore = ['maestro-generated.yaml', '_nested-flows/**'];

  // Exclude platform-specific files for other platforms
  if (platform === 'android') {
    ignore.push('**/*.ios.yaml');
  } else if (platform === 'ios') {
    ignore.push('**/*.android.yaml');
  }

  const yamlFiles = await Array.fromAsync(fs.glob('**/*.yaml', { cwd: e2eDir, exclude: ignore }));
  yamlFiles.sort();

  console.log(`detected maestro files for ${platform}:`, yamlFiles);
  return yamlFiles;
};

export interface Shard {
  /** 1-based index of this shard. */
  index: number;
  total: number;
}

/**
 * Parses the `E2E_SHARD` value (`<index>/<total>`, e.g. `1/2`) that splits the e2e flows across
 * several CI jobs. Returns null when no sharding is requested.
 */
export function parseShard(value: string | undefined): Shard | null {
  if (!value) {
    return null;
  }
  const match = /^(\d+)\/(\d+)$/.exec(value.trim());
  const index = match ? Number(match[1]) : NaN;
  const total = match ? Number(match[2]) : NaN;
  if (!(total >= 1 && index >= 1 && index <= total)) {
    throw new Error(
      `Invalid E2E_SHARD value "${value}". Expected "<index>/<total>" with 1 <= index <= total, e.g. "1/2".`
    );
  }
  return { index, total };
}

const DEFAULT_FLOW_DURATION_SECONDS = 20;

/**
 * Returns the flows that belong to the given shard. Flows are dealt out longest first onto the
 * shard with the least total duration so far, which keeps the shards balanced and assigns every
 * flow to exactly one shard. The result is deterministic for the same flows and durations, so
 * every shard job computes the same split. Flows missing from `durationsSeconds` count as 20s.
 */
export function selectShardFlows(
  flows: string[],
  shard: Shard,
  durationsSeconds: Record<string, number>
): string[] {
  const durationOf = (flow: string) => durationsSeconds[flow] ?? DEFAULT_FLOW_DURATION_SECONDS;
  const byDuration = [...flows].sort(
    (a, b) => durationOf(b) - durationOf(a) || (a < b ? -1 : a > b ? 1 : 0)
  );
  const loads: number[] = Array.from({ length: shard.total }, () => 0);
  const assigned = new Set<string>();
  for (const flow of byDuration) {
    const target = loads.indexOf(Math.min(...loads));
    loads[target] += durationOf(flow);
    if (target === shard.index - 1) {
      assigned.add(flow);
    }
  }
  return flows.filter((flow) => assigned.has(flow));
}

export type RunMaestroFlowsFunction = (
  flowRelativePaths: string[],
  options: { attempt: number }
) => Promise<string[]>;

/**
 * Emits a GitHub Actions annotation so that flow failures show up on the workflow summary and
 * the PR checks page. Does nothing outside of GitHub Actions.
 */
export function annotate(
  level: 'warning' | 'error',
  title: string,
  message: string,
  file?: string
): void {
  if (!process.env.GITHUB_ACTIONS) {
    return;
  }
  const properties = [`title=${title}`];
  if (file && process.env.GITHUB_WORKSPACE) {
    properties.push(`file=${path.relative(process.env.GITHUB_WORKSPACE, file)}`);
  }
  console.log(`::${level} ${properties.join(',')}::${message}`);
}

export const runCustomMaestroFlowsAsync = async (
  e2eDir: string,
  platform: 'android' | 'ios',
  runFlowsAsync: RunMaestroFlowsFunction,
  retryDelayMs: number = 5000,
  selectFlows: (flows: string[]) => string[] = (flows) => flows
) => {
  const maxAttempts = 3;

  let flows = selectFlows(await getCustomMaestroFlowsAsync(e2eDir, platform));
  for (let attempt = 1; flows.length > 0; ++attempt) {
    console.log(`Custom e2e flows attempt ${attempt} of ${maxAttempts}: ${flows.join(', ')}`);
    let failedFlows: string[];
    try {
      failedFlows = await runFlowsAsync(flows, { attempt });
    } catch (error) {
      if (!(error instanceof MaestroNoResultsError) || attempt >= maxAttempts) {
        throw error;
      }
      // maestro failed before reporting any flow results (e.g. its iOS driver didn't start in
      // time), which says nothing about the flows themselves, so run all of them again.
      annotate(
        'warning',
        'Maestro failed to run the flows',
        `attempt ${attempt} of ${maxAttempts}: ${error.message}`
      );
      console.warn(`⚠️ Retrying all flows, maestro produced no results: ${error.message}`);
      await delayAsync(retryDelayMs);
      continue;
    }
    if (failedFlows.length === 0) {
      return;
    }
    if (attempt >= maxAttempts) {
      for (const failedFlow of failedFlows) {
        annotate(
          'error',
          'e2e flow failed',
          `${failedFlow} kept failing after ${maxAttempts} attempts`,
          path.join(e2eDir, failedFlow)
        );
      }
      throw new Error(
        `Custom e2e flows kept failing after ${maxAttempts} attempts: ${failedFlows.join(', ')}`
      );
    }
    for (const failedFlow of failedFlows) {
      annotate(
        'warning',
        'Flaky e2e flow',
        `${failedFlow} failed on attempt ${attempt} of ${maxAttempts}`,
        path.join(e2eDir, failedFlow)
      );
    }
    console.warn(`⚠️ Retrying failed flows: ${failedFlows.join(', ')}`);
    flows = failedFlows;
    await delayAsync(retryDelayMs);
  }
};

/**
 * Thrown when maestro exits with an error before reporting any flow results, for example when
 * its driver fails to start. The flows never ran, so it's safe to retry them.
 */
export class MaestroNoResultsError extends Error {
  name = 'MaestroNoResultsError';
}

export interface RunMaestroOptions {
  /** Global maestro CLI arguments selecting the device, e.g. `['--device', deviceId]`. */
  deviceArgs: string[];
  flowRelativePaths: string[];
  e2eDir: string;
  /**
   * Whether maestro should reinstall its on-device driver before running. Only the first
   * invocation in a session needs it; skipping the reinstall saves about a minute per invocation.
   */
  reinstallDriver: boolean;
  /** How long a wedged maestro may outlive its own JUnit report before it gets killed. */
  reportGracePeriodMs?: number;
  /** Hard ceiling on the whole invocation, for runs that never produce a report. */
  invocationTimeoutMs?: number;
}

/**
 * Runs the given flows in a single maestro invocation (flows execute in the given order and
 * a failed flow doesn't stop the following ones) and returns the relative paths of failed flows.
 * Throws `MaestroNoResultsError` if maestro fails without producing flow results, e.g. when it
 * can't reach the device.
 *
 * Maestro writes the JUnit report only after all flows have finished, so a process that
 * outlives the report is just wedged on exit (Maestro 2.4.0 can crash its main thread while
 * finalizing logs and then hang forever on a non-daemon thread). A watchdog kills the process
 * once the report has been around for the grace period and the results are read as usual;
 * the invocation timeout backstops runs that never write a report at all.
 */
export async function runMaestroAsync({
  deviceArgs,
  flowRelativePaths,
  e2eDir,
  reinstallDriver,
  reportGracePeriodMs = 15_000,
  invocationTimeoutMs = 20 * 60_000,
}: RunMaestroOptions): Promise<string[]> {
  const reportPath = path.join(
    await fs.mkdtemp(path.join(os.tmpdir(), 'maestro-report-')),
    'report.xml'
  );
  const args = [
    ...deviceArgs,
    'test',
    ...(reinstallDriver ? [] : ['--no-reinstall-driver']),
    '--format',
    'junit',
    '--output',
    reportPath,
    ...flowRelativePaths.map((flowRelativePath) => path.join(e2eDir, flowRelativePath)),
  ];
  const maestroProcess = spawnAsync('maestro', args, {
    stdio: 'inherit',
    cwd: e2eDir,
    env: {
      ...process.env,
      ...MAESTRO_ENV_VARS,
    },
  });

  let killedReason: 'report-grace-period' | 'invocation-timeout' | null = null;
  const watchdogTimers: NodeJS.Timeout[] = [];
  const killMaestro = (reason: NonNullable<typeof killedReason>) => {
    killedReason = reason;
    maestroProcess.child?.kill('SIGTERM');
    watchdogTimers.push(
      setTimeout(() => {
        maestroProcess.child?.kill('SIGKILL');
      }, 5_000)
    );
  };
  const reportPollTimer = setInterval(async () => {
    if (await fileExistsAsync(reportPath)) {
      clearInterval(reportPollTimer);
      watchdogTimers.push(
        setTimeout(() => {
          return killMaestro('report-grace-period');
        }, reportGracePeriodMs)
      );
    }
  }, 1000);
  watchdogTimers.push(
    setTimeout(() => {
      return killMaestro('invocation-timeout');
    }, invocationTimeoutMs)
  );

  try {
    await maestroProcess;
    return [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
      throw new Error(
        `The maestro binary was not found on PATH, so the flows never ran. The "Install ` +
          `Maestro" workflow step probably failed to download it; check that step's logs ` +
          `and re-run the job.`,
        { cause: error }
      );
    }
    const reportContents = await fs.readFile(reportPath, 'utf8').catch(() => null);
    if (reportContents == null) {
      if (killedReason === 'invocation-timeout') {
        throw new Error(
          `maestro exceeded the invocation timeout of ${invocationTimeoutMs}ms and was killed ` +
            `before producing any flow results.`,
          { cause: error }
        );
      }
      throw new MaestroNoResultsError(
        `maestro failed without producing any flow results: ${(error as Error).message}`,
        { cause: error }
      );
    }
    const failedFlows = getFailedFlowsFromJUnitReport(reportContents, flowRelativePaths);
    if (failedFlows.length === 0) {
      if (killedReason != null) {
        // maestro finished all flows and wrote a clean report, but wedged on exit; the kill
        // is ours, not a test failure.
        console.warn('⚠️ maestro did not exit after writing a clean report and was killed.');
        return [];
      }
      // maestro failed even though no flow was reported as failed, so something is wrong with
      // the run itself and retrying the flows wouldn't help.
      throw error;
    }
    return failedFlows;
  } finally {
    clearInterval(reportPollTimer);
    for (const timer of watchdogTimers) {
      clearTimeout(timer);
    }
    if (process.env.CI && (await fileExistsAsync(reportPath))) {
      // ~/.maestro/tests is uploaded as a workflow artifact, so keep the JUnit report of every
      // invocation around for debugging.
      const artifactsDir = path.join(os.homedir(), '.maestro', 'tests');
      await fs.mkdir(artifactsDir, { recursive: true });
      await fs.copyFile(reportPath, path.join(artifactsDir, `maestro-report-${Date.now()}.xml`));
    }
    await fs.rm(path.dirname(reportPath), { recursive: true, force: true });
  }
}

export function startGroup(label: string) {
  if (process.env.CI) {
    console.log(`::group::${label}`);
  }
}

export function endGroup() {
  if (process.env.CI) {
    console.log('::endgroup::');
  }
}
