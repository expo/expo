// Runs the web-platform-tests fetch files listed in `fetch-wpt/manifest.json` against the global
// `fetch`, which is `expo/fetch` on iOS and Android. It needs a local wptserve; see
// `fetch-wpt/README.md`.

import { Headers as PrototypeHeaders } from 'expo/src/winter/fetch/Headers';

import type { JasmineInterface } from '../types';
import { gateOnHostAsync } from '../utils/HostReachability';
import { runWptFileAsync, type WptFileResult } from './fetch-wpt/WptTestRunner';
import manifest from './fetch-wpt/manifest.json';
import { runRuntimeProbesAsync } from './fetch-wpt/runtimeProbes';

export const name = 'FetchWPT';

const WPT_SERVER_ORIGIN = process.env.EXPO_PUBLIC_WPT_SERVER_ORIGIN ?? 'http://localhost:8000';
const FILE_TIMEOUT_MS = 30_000;
/** A regular expression that limits the run to matching test paths, for debugging one file. */
const TEST_PATH_FILTER = process.env.EXPO_PUBLIC_WPT_TEST_FILTER;
/** When set, the tests see the prototype `Headers` from `expo/src/winter/fetch/Headers`. */
const USE_PROTOTYPE_HEADERS = process.env.EXPO_PUBLIC_WPT_HEADERS_PROTOTYPE === '1';
const LOG_PREFIX = '[FETCH-WPT]';
const MAX_LOGGED_MESSAGE_LENGTH = 300;

/**
 * Files that leave work running that never yields the JS thread, so no later file can run. They
 * run after every other file.
 */
const FILES_THAT_BLOCK_THE_JS_THREAD: Record<string, string> = {
  // "Readable stream synchronously cancels with AbortError if aborted before reading" passes an
  // endless request body stream; expo/fetch buffers request bodies before it checks the signal.
  '/fetch/api/abort/general.any.js': 'buffers an endless request body stream',
};

/** Loads test sources through React Native's XMLHttpRequest, so a broken fetch cannot hide them. */
function loadTextAsync(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('GET', url);
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        resolve(request.responseText);
      } else {
        reject(new Error(`HTTP ${request.status} for ${url}`));
      }
    };
    request.onerror = () => reject(new Error(`Network error for ${url}`));
    request.send();
  });
}

function truncate(message: string | null): string | null {
  return message && message.length > MAX_LOGGED_MESSAGE_LENGTH
    ? `${message.slice(0, MAX_LOGGED_MESSAGE_LENGTH)}…`
    : message;
}

/** Logs one line per subtest; device log pipelines truncate long lines. */
function logResult(result: WptFileResult) {
  console.log(
    `${LOG_PREFIX} ${JSON.stringify({
      type: 'file',
      path: result.path,
      harness: result.harness.status,
      message: truncate(result.harness.message),
      subtests: result.subtests.length,
      durationMs: result.durationMs,
    })}`
  );
  for (const subtest of result.subtests) {
    console.log(
      `${LOG_PREFIX} ${JSON.stringify({
        type: 'subtest',
        path: result.path,
        name: subtest.name,
        status: subtest.status,
        message: truncate(subtest.message),
      })}`
    );
  }
}

export async function test({ describe, it, expect, ...t }: JasmineInterface) {
  const wptServer = await gateOnHostAsync(
    { describe, it, pending: t.pending },
    `${WPT_SERVER_ORIGIN}/fetch/api/resources/top.txt`
  );

  wptServer.describe(`web-platform-tests ${manifest.wptCommit.slice(0, 12)}`, () => {
    const selectedPaths = TEST_PATH_FILTER
      ? manifest.tests.filter((testPath) => new RegExp(TEST_PATH_FILTER).test(testPath))
      : manifest.tests;
    const isBlocking = (testPath: string) => testPath in FILES_THAT_BLOCK_THE_JS_THREAD;
    const testPaths = [
      ...selectedPaths.filter((testPath) => !isBlocking(testPath)),
      ...selectedPaths.filter(isBlocking),
    ];
    it('runtime probes', async () => {
      const result = await runRuntimeProbesAsync({
        probeUrl: `${WPT_SERVER_ORIGIN}/fetch/api/resources/top.txt`,
        prototypeHeaders: PrototypeHeaders as any,
      });
      console.log(`${LOG_PREFIX} ${JSON.stringify({ type: 'probe', ...result })}`);
    });

    for (const testPath of testPaths) {
      it(
        testPath,
        async () => {
          const result = await runWptFileAsync(testPath, {
            serverOrigin: WPT_SERVER_ORIGIN,
            loadTextAsync,
            fetch: globalThis.fetch,
            fileTimeoutMs: FILE_TIMEOUT_MS,
            globalOverrides: USE_PROTOTYPE_HEADERS ? { Headers: PrototypeHeaders } : {},
          });
          logResult(result);
          const failures = result.subtests
            .filter((subtest) => subtest.status !== 'PASS')
            .map((subtest) => `${subtest.status} ${subtest.name}: ${subtest.message}`);
          expect(result.harness.message ?? result.harness.status).toBe('OK');
          expect(failures).toEqual([]);
        },
        FILE_TIMEOUT_MS * 2 + 5_000
      );
    }
  });
}
