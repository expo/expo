// Runs upstream web-platform-tests `.any.js` files outside a browser. Each file gets its own
// testharness.js instance, bound to a fake global, the same way wptserve's classic worker wrapper
// (`tools/serve/serve.py`, `ClassicWorkerHandler`) loads the harness, the META scripts and the test.

export type WptSubtestStatus = 'PASS' | 'FAIL' | 'TIMEOUT' | 'NOTRUN' | 'PRECONDITION_FAILED';
export type WptHarnessStatus = 'OK' | 'ERROR' | 'TIMEOUT' | 'PRECONDITION_FAILED';

export type WptSubtestResult = {
  name: string;
  status: WptSubtestStatus;
  message: string | null;
};

export type WptFileResult = {
  path: string;
  harness: { status: WptHarnessStatus; message: string | null };
  subtests: WptSubtestResult[];
  durationMs: number;
};

export type WptRunnerOptions = {
  /** wptserve origin, for example `http://localhost:8000`. */
  serverOrigin: string;
  /** Reads a resource from wptserve without going through the fetch implementation under test. */
  loadTextAsync: (url: string) => Promise<string>;
  /** The fetch implementation under test. */
  fetch: typeof globalThis.fetch;
  /** Wall-clock limit for one file. `META: timeout=long` doubles it. */
  fileTimeoutMs?: number;
  /** Globals that the test sees instead of the app's, for example a prototype `Headers` class. */
  globalOverrides?: Record<string, unknown>;
};

const SUBTEST_STATUSES: WptSubtestStatus[] = [
  'PASS',
  'FAIL',
  'TIMEOUT',
  'NOTRUN',
  'PRECONDITION_FAILED',
];
const HARNESS_STATUSES: WptHarnessStatus[] = ['OK', 'ERROR', 'TIMEOUT', 'PRECONDITION_FAILED'];
const DEFAULT_FILE_TIMEOUT_MS = 30_000;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

type MetaDirectives = { scripts: string[]; title: string | null; isLongTimeout: boolean };

function parseMetaDirectives(source: string): MetaDirectives {
  const directives: MetaDirectives = { scripts: [], title: null, isLongTimeout: false };
  for (const line of source.split('\n')) {
    const match = /^\/\/\s*META:\s*(\w+)=(.*)$/.exec(line.trim());
    if (!match) {
      if (line.trim() !== '' && !line.trim().startsWith('//')) break;
      continue;
    }
    const [, key, value] = match;
    if (key === 'script') directives.scripts.push(value.trim());
    if (key === 'title') directives.title = value.trim();
    if (key === 'timeout' && value.trim() === 'long') directives.isLongTimeout = true;
  }
  return directives;
}

function isAbsoluteUrl(url: string): boolean {
  return /^[a-z][a-z\d+\-.]*:/i.test(url);
}

/**
 * A native app has no document base URL, so relative URLs in WPT would fail before they reach the
 * network. Resolve them against the test's location, like `deno test --location` does. A `Request`
 * keeps its own unresolved `url`, so the fetch call receives it as the init instead.
 */
function createFetchWithBaseUrl(fetchImpl: typeof fetch, baseUrl: string): typeof fetch {
  return function fetchWithBaseUrl(input: any, init?: any) {
    if (typeof input === 'string' || input instanceof URL) {
      const url = String(input);
      return fetchImpl(isAbsoluteUrl(url) ? url : new URL(url, baseUrl).href, init);
    }
    if (input != null && typeof input.url === 'string' && !isAbsoluteUrl(input.url)) {
      return fetchImpl(new URL(input.url, baseUrl).href, init ?? input);
    }
    return fetchImpl(input, init);
  } as typeof fetch;
}

function createLocation(href: string) {
  const url = new URL(href);
  return {
    href: url.href,
    origin: url.origin,
    protocol: url.protocol,
    host: url.host,
    hostname: url.hostname,
    port: url.port,
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    toString: () => url.href,
  };
}

export async function runWptFileAsync(
  testPath: string,
  options: WptRunnerOptions
): Promise<WptFileResult> {
  const startedAt = Date.now();
  const testUrl = new URL(testPath, options.serverOrigin).href;
  const errorResult = (message: string): WptFileResult => ({
    path: testPath,
    harness: { status: 'ERROR', message },
    subtests: [],
    durationMs: Date.now() - startedAt,
  });

  let harnessSource: string;
  let scriptSources: string[];
  let testSource: string;
  let directives: MetaDirectives;
  try {
    [harnessSource, testSource] = await Promise.all([
      options.loadTextAsync(new URL('/resources/testharness.js', options.serverOrigin).href),
      options.loadTextAsync(testUrl),
    ]);
    directives = parseMetaDirectives(testSource);
    scriptSources = await Promise.all(
      directives.scripts.map((script) => options.loadTextAsync(new URL(script, testUrl).href))
    );
  } catch (error: any) {
    return errorResult(`Could not load the test from wptserve: ${error?.message ?? error}`);
  }

  // wptserve serves `x.any.js` as `x.any.worker.html`; keep that location so `get_title()` and
  // relative URLs match the upstream runs.
  const location = createLocation(testUrl.replace(/\.any\.js$/, '.any.worker.html'));
  // Defined as own data properties: plain assignment would call accessors that the app's global
  // object defines, and React Native's `location` setter throws.
  const fakeGlobal: Record<string, any> = Object.create(globalThis);
  const defineGlobal = (name: string, value: unknown) =>
    Object.defineProperty(fakeGlobal, name, {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  defineGlobal('self', fakeGlobal);
  defineGlobal('location', location);
  defineGlobal('fetch', createFetchWithBaseUrl(options.fetch, location.href));
  defineGlobal('GLOBAL', {
    isWindow: () => false,
    isWorker: () => true,
    isShadowRealm: () => false,
  });
  defineGlobal('META_TITLE', directives.title);
  for (const [name, value] of Object.entries(options.globalOverrides ?? {})) {
    defineGlobal(name, value);
  }

  try {
    // `get_title()` in testharness.js reads `location` and `META_TITLE` as free identifiers.
    // eslint-disable-next-line no-new-func -- the test sources are only known at run time
    new Function('self', 'location', 'META_TITLE', harnessSource)(
      fakeGlobal,
      location,
      directives.title
    );
  } catch (error: any) {
    return errorResult(`testharness.js failed to evaluate: ${error?.message ?? error}`);
  }

  const timeoutMs =
    (options.fileTimeoutMs ?? DEFAULT_FILE_TIMEOUT_MS) * (directives.isLongTimeout ? 2 : 1);

  return new Promise<WptFileResult>((resolve) => {
    let settled = false;
    const finish = (result: WptFileResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // Some tests patch `Object.prototype.then`; without a prototype, the result is not a thenable.
      resolve(Object.assign(Object.create(null), result));
    };
    const timer = setTimeout(() => {
      // Asks testharness.js to time out the remaining tests and report them.
      try {
        fakeGlobal.timeout?.();
      } catch {}
      setTimeout(
        () => finish(errorResult(`The file did not finish within ${timeoutMs} ms.`)),
        1000
      );
    }, timeoutMs);

    fakeGlobal.add_completion_callback((tests: any[], status: any) => {
      finish({
        path: testPath,
        harness: {
          status: HARNESS_STATUSES[status.status] ?? 'ERROR',
          message: status.message ?? null,
        },
        subtests: tests.map((test) => ({
          name: test.name,
          status: SUBTEST_STATUSES[test.status] ?? 'FAIL',
          message: test.message ?? null,
        })),
        durationMs: Date.now() - startedAt,
      });
    });

    // Test files call harness functions as free identifiers, so pass every exposed name in as a
    // parameter of the function that evaluates the META scripts and the test.
    const exposedNames = Object.keys(fakeGlobal).filter(
      (name) => IDENTIFIER.test(name) && name !== 'self' && name !== 'location'
    );
    const body = [...scriptSources, testSource, 'done();'].join('\n;\n');
    try {
      // eslint-disable-next-line no-new-func -- the test sources are only known at run time
      new Function('self', 'location', ...exposedNames, body)(
        fakeGlobal,
        location,
        ...exposedNames.map((name) => fakeGlobal[name])
      );
    } catch (error: any) {
      // A syntax error, or an unsupported language feature, fails the whole file at load time.
      finish(
        errorResult(`The test failed to evaluate: ${error?.name}: ${error?.message ?? error}`)
      );
    }
  });
}
