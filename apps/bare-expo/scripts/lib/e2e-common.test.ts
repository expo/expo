import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from 'bun:test';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

import {
  annotate,
  findPendingSpecs,
  MaestroNoResultsError,
  parseShard,
  prettyPrintTestSuiteLogs,
  reportPendingSpecs,
  runCustomMaestroFlowsAsync,
  runMaestroAsync,
  selectShardFlows,
} from './e2e-common';

// A stand-in `maestro` binary that mimics Maestro's failure modes: it optionally writes the
// JUnit report passed via --output and then hangs forever, like Maestro 2.4.0 wedging on exit
// after its flows have finished.
const FAKE_MAESTRO = `#!/bin/bash
report=""
previous=""
for arg in "$@"; do
  if [ "$previous" = "--output" ]; then
    report="$arg"
  fi
  previous="$arg"
done
if [ -n "$FAKE_MAESTRO_REPORT" ] && [ -n "$report" ]; then
  printf '%s' "$FAKE_MAESTRO_REPORT" > "$report"
fi
if [ "$FAKE_MAESTRO_WEDGE" = "1" ]; then
  # exec so that the watchdog's signal hits the sleeping process directly instead of
  # orphaning it behind the killed shell
  exec sleep 1000
fi
exit "\${FAKE_MAESTRO_EXIT_CODE:-1}"
`;

function makeReport(testcases: string): string {
  return `<?xml version='1.0' encoding='UTF-8'?>
<testsuites>
  <testsuite name="Test Suite" tests="2" failures="1" time="2.0">
${testcases}
  </testsuite>
</testsuites>`;
}

const CLEAN_REPORT = makeReport(`
    <testcase id="test" name="test" classname="test" time="1.0" status="SUCCESS"/>
    <testcase id="playback-test" name="playback-test" classname="playback-test" time="1.0" status="SUCCESS"/>
`);

const FAILING_REPORT = makeReport(`
    <testcase id="test" name="test" classname="test" time="1.0" status="SUCCESS"/>
    <testcase id="playback-test" name="playback-test" classname="playback-test" time="1.0" status="ERROR">
      <failure>Element not found</failure>
    </testcase>
`);

const FLOWS = ['expo-image/test.yaml', 'expo-video/playback-test.yaml'];

describe(runMaestroAsync, () => {
  let fixtureDir: string;
  let originalPath: string | undefined;

  beforeAll(async () => {
    fixtureDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fake-maestro-'));
    const fakeMaestroPath = path.join(fixtureDir, 'maestro');
    await fs.writeFile(fakeMaestroPath, FAKE_MAESTRO, { mode: 0o755 });
    originalPath = process.env.PATH;
    process.env.PATH = `${fixtureDir}:${originalPath}`;
  });

  afterAll(async () => {
    process.env.PATH = originalPath;
    await fs.rm(fixtureDir, { recursive: true, force: true });
  });

  it('returns failed flows when maestro exits non-zero with a report', async () => {
    process.env.FAKE_MAESTRO_REPORT = FAILING_REPORT;
    process.env.FAKE_MAESTRO_WEDGE = '0';
    const failedFlows = await runMaestroAsync({
      deviceArgs: [],
      flowRelativePaths: FLOWS,
      e2eDir: fixtureDir,
      reinstallDriver: true,
    });
    expect(failedFlows).toEqual(['expo-video/playback-test.yaml']);
  });

  it('kills a wedged maestro after a clean report and treats the run as passed', async () => {
    process.env.FAKE_MAESTRO_REPORT = CLEAN_REPORT;
    process.env.FAKE_MAESTRO_WEDGE = '1';
    const failedFlows = await runMaestroAsync({
      deviceArgs: [],
      flowRelativePaths: FLOWS,
      e2eDir: fixtureDir,
      reinstallDriver: true,
      reportGracePeriodMs: 300,
    });
    expect(failedFlows).toEqual([]);
  }, 15000);

  it('kills a wedged maestro after a failing report and returns the failed flows', async () => {
    process.env.FAKE_MAESTRO_REPORT = FAILING_REPORT;
    process.env.FAKE_MAESTRO_WEDGE = '1';
    const failedFlows = await runMaestroAsync({
      deviceArgs: [],
      flowRelativePaths: FLOWS,
      e2eDir: fixtureDir,
      reinstallDriver: true,
      reportGracePeriodMs: 300,
    });
    expect(failedFlows).toEqual(['expo-video/playback-test.yaml']);
  }, 15000);

  it('throws when maestro hangs without ever writing a report', async () => {
    delete process.env.FAKE_MAESTRO_REPORT;
    process.env.FAKE_MAESTRO_WEDGE = '1';
    await expect(
      runMaestroAsync({
        deviceArgs: [],
        flowRelativePaths: FLOWS,
        e2eDir: fixtureDir,
        reinstallDriver: true,
        invocationTimeoutMs: 1500,
      })
    ).rejects.toThrow('was killed');
  }, 15000);

  it('throws when maestro fails without a report', async () => {
    delete process.env.FAKE_MAESTRO_REPORT;
    process.env.FAKE_MAESTRO_WEDGE = '0';
    await expect(
      runMaestroAsync({
        deviceArgs: [],
        flowRelativePaths: FLOWS,
        e2eDir: fixtureDir,
        reinstallDriver: true,
      })
    ).rejects.toThrow(MaestroNoResultsError);
  });
});

describe(runCustomMaestroFlowsAsync, () => {
  let e2eDir: string;

  beforeAll(async () => {
    e2eDir = await fs.mkdtemp(path.join(os.tmpdir(), 'e2e-flows-'));
    for (const flow of FLOWS) {
      await fs.mkdir(path.join(e2eDir, path.dirname(flow)), { recursive: true });
      await fs.writeFile(path.join(e2eDir, flow), '');
    }
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await fs.rm(e2eDir, { recursive: true, force: true });
  });

  it('retries only the failed flows', async () => {
    const calls: string[][] = [];
    await runCustomMaestroFlowsAsync(
      e2eDir,
      'ios',
      async (flows) => {
        calls.push(flows);
        return calls.length === 1 ? ['expo-video/playback-test.yaml'] : [];
      },
      0
    );
    expect(calls).toEqual([FLOWS, ['expo-video/playback-test.yaml']]);
  });

  it('retries all flows when maestro produces no results', async () => {
    const calls: string[][] = [];
    await runCustomMaestroFlowsAsync(
      e2eDir,
      'ios',
      async (flows) => {
        calls.push(flows);
        if (calls.length === 1) {
          throw new MaestroNoResultsError('iOS driver not ready in time');
        }
        return [];
      },
      0
    );
    expect(calls).toEqual([FLOWS, FLOWS]);
  });

  it('gives up when maestro keeps producing no results', async () => {
    let calls = 0;
    await expect(
      runCustomMaestroFlowsAsync(
        e2eDir,
        'ios',
        async () => {
          calls++;
          throw new MaestroNoResultsError('iOS driver not ready in time');
        },
        0
      )
    ).rejects.toThrow(MaestroNoResultsError);
    expect(calls).toBe(3);
  });

  it('does not retry other errors', async () => {
    let calls = 0;
    await expect(
      runCustomMaestroFlowsAsync(
        e2eDir,
        'ios',
        async () => {
          calls++;
          throw new Error('The maestro binary was not found on PATH');
        },
        0
      )
    ).rejects.toThrow('not found on PATH');
    expect(calls).toBe(1);
  });
});

describe(parseShard, () => {
  it('returns null when sharding is not requested', () => {
    expect(parseShard(undefined)).toBeNull();
    expect(parseShard('')).toBeNull();
  });

  it('parses an index and a total', () => {
    expect(parseShard('2/3')).toEqual({ index: 2, total: 3 });
  });

  it.each(['0/2', '3/2', '1', '1/0', 'a/b', '1/2/3'])('rejects %p', (value) => {
    expect(() => parseShard(value)).toThrow(/E2E_SHARD/);
  });
});

describe(selectShardFlows, () => {
  const flows = ['a.yaml', 'b.yaml', 'c.yaml', 'd.yaml', 'e.yaml', 'unknown.yaml'];
  const durations = { 'a.yaml': 90, 'b.yaml': 50, 'c.yaml': 40, 'd.yaml': 30, 'e.yaml': 10 };

  it('runs every flow in exactly one shard', () => {
    for (const total of [1, 2, 3, 7]) {
      const shards = Array.from({ length: total }, (_, i) =>
        selectShardFlows(flows, { index: i + 1, total }, durations)
      );
      expect(shards.flat().sort()).toEqual([...flows].sort());
    }
  });

  it('balances the shards by duration', () => {
    const first = selectShardFlows(flows, { index: 1, total: 2 }, durations);
    const second = selectShardFlows(flows, { index: 2, total: 2 }, durations);
    // Longest first onto the least loaded shard; flows without a known duration count as 20s.
    expect(first).toEqual(['a.yaml', 'd.yaml']);
    expect(second).toEqual(['b.yaml', 'c.yaml', 'e.yaml', 'unknown.yaml']);
  });

  it('keeps the original order within a shard', () => {
    expect(selectShardFlows(['e.yaml', 'a.yaml'], { index: 1, total: 1 }, durations)).toEqual([
      'e.yaml',
      'a.yaml',
    ]);
  });
});

describe(annotate, () => {
  const originalActions = process.env.GITHUB_ACTIONS;
  const originalWorkspace = process.env.GITHUB_WORKSPACE;

  afterEach(() => {
    process.env.GITHUB_ACTIONS = originalActions;
    process.env.GITHUB_WORKSPACE = originalWorkspace;
    jest.restoreAllMocks();
  });

  it('emits a workflow command with a repo-relative file path', () => {
    process.env.GITHUB_ACTIONS = 'true';
    process.env.GITHUB_WORKSPACE = '/repo';
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    annotate(
      'error',
      'e2e flow failed',
      'playback-test kept failing',
      '/repo/apps/bare-expo/e2e/expo-video/playback-test.yaml'
    );
    expect(log).toHaveBeenCalledWith(
      '::error title=e2e flow failed,file=apps/bare-expo/e2e/expo-video/playback-test.yaml::playback-test kept failing'
    );
  });

  it('omits the file property without a workspace', () => {
    process.env.GITHUB_ACTIONS = 'true';
    delete process.env.GITHUB_WORKSPACE;
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    annotate('warning', 'Flaky e2e flow', 'test failed on attempt 1', '/somewhere/test.yaml');
    expect(log).toHaveBeenCalledWith('::warning title=Flaky e2e flow::test failed on attempt 1');
  });

  it('does nothing outside of GitHub Actions', () => {
    delete process.env.GITHUB_ACTIONS;
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    annotate('error', 'title', 'message');
    expect(log).not.toHaveBeenCalled();
  });
});

describe(findPendingSpecs, () => {
  it('reads specs skipped at run time from iOS and Android log lines once each', () => {
    const logs = [
      '2026-11-22 00:12:19.567 BareExpo[1:2] [com.facebook.react.log:javascript] [TEST-SUITE-PENDING] {"spec":"Fetch Response types skipped: httpbin.io is unreachable","reason":"httpbin.io is unreachable, skipping specs that depend on it"}',
      '11-22 00:12:19.567  5492  5547 I ReactNativeJS: [TEST-SUITE-PENDING] {"spec":"ImageView prefetch prefetches an image","reason":"images.unsplash.com is unreachable, skipping specs that depend on it"}',
      '11-22 00:12:19.567  5492  5547 I ReactNativeJS: [TEST-SUITE-PENDING] {"spec":"ImageView prefetch prefetches an image","reason":"images.unsplash.com is unreachable, skipping specs that depend on it"}',
      '11-22 00:12:19.600  5492  5547 I ReactNativeJS: {"magic":"[TEST-SUITE-END]","failed":0}',
      '11-22 00:12:19.601  5492  5547 I ReactNativeJS: [TEST-SUITE-PENDING] {"spec":"cut off',
      '[TEST-SUITE-PENDING] {"spec":"Local file should fetch ios app info.plist","reason":"Temporarily disabled with xit"}',
      '[TEST-SUITE-PENDING] {"spec":"SQLite in an xdescribe suite","reason":""}',
    ];
    expect(findPendingSpecs(logs)).toEqual([
      {
        spec: 'Fetch Response types skipped: httpbin.io is unreachable',
        reason: 'httpbin.io is unreachable, skipping specs that depend on it',
      },
      {
        spec: 'ImageView prefetch prefetches an image',
        reason: 'images.unsplash.com is unreachable, skipping specs that depend on it',
      },
    ]);
  });
});

describe(reportPendingSpecs, () => {
  const originalActions = process.env.GITHUB_ACTIONS;

  afterEach(() => {
    process.env.GITHUB_ACTIONS = originalActions;
    jest.restoreAllMocks();
  });

  it('adds one warning annotation for each skip reason', () => {
    process.env.GITHUB_ACTIONS = 'true';
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const line = (spec: string, host: string) =>
      `[TEST-SUITE-PENDING] ${JSON.stringify({ spec, reason: `${host} is unreachable` })}`;
    reportPendingSpecs([
      line('Image loads an image', 'images.unsplash.com'),
      line('ImageView onLoad emits an event', 'images.unsplash.com'),
      line('Fetch Response types', 'httpbin.io'),
    ]);
    expect(log.mock.calls).toEqual([
      ['::warning title=Skipped tests::2 test(s) skipped: images.unsplash.com is unreachable'],
      ['::warning title=Skipped tests::1 test(s) skipped: httpbin.io is unreachable'],
    ]);
  });

  it('does nothing when no spec was pending', () => {
    process.env.GITHUB_ACTIONS = 'true';
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    reportPendingSpecs(['{"magic":"[TEST-SUITE-END]","failed":0}']);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe(prettyPrintTestSuiteLogs, () => {
  it('prints the failures from a result line that logcat cut', () => {
    const line =
      '11-22 00:12:19.567  5492  5547 I ReactNativeJS: {"magic":"[TEST-SUITE-END]","failed":1,' +
      '"failures":"+++ SQLite opens a database\\nExpected 1 to be 2.\\n",' +
      '"results":"--- SQLite closes a database\\n+++ SQLite opens a databa';
    expect(prettyPrintTestSuiteLogs([line])).toBe(
      [
        '  ❌ Test suite had following test failures:',
        '    +++ SQLite opens a database',
        '    Expected 1 to be 2.',
      ].join('\n')
    );
  });

  it('says so when logcat cut the failures', () => {
    const line =
      'I ReactNativeJS: {"magic":"[TEST-SUITE-END]","failed":2,' +
      '"failures":"+++ SQLite opens a database\\nExpected 1 to be 2.\\n+++ SQLite cl';
    expect(prettyPrintTestSuiteLogs([line])).toBe(
      [
        '  ❌ Test suite had following test failures:',
        '    +++ SQLite opens a database',
        '    Expected 1 to be 2.',
        '    +++ SQLite cl',
        '    (the log line ends here)',
      ].join('\n')
    );
  });
});
