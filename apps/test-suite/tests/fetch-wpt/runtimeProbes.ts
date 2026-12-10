// Facts about the app's fetch globals that WPT does not report directly. Used to decide how
// Expo should provide `Headers`, `Request` and `Response` on native.

type HeadersConstructor = new (init?: HeadersInit) => Headers;

export type RuntimeProbeResult = {
  hermes: unknown;
  fetchResultIsResponse: boolean;
  fetchResultToStringTag: string;
  fetchResultHeadersIsHeaders: boolean;
  /** Operations in each timed sample. */
  benchmarkIterations: number;
  /** Median milliseconds for `benchmarkIterations` operations, by benchmark name. */
  benchmarks: Record<string, number>;
};

/** Typical request headers, in the unsorted order that app code writes them. */
const HEADER_INIT: [string, string][] = [
  ['Content-Type', 'application/json; charset=utf-8'],
  ['Authorization', 'Bearer example-access-token-0123456789abcdefghijklmnopqrstuvwxyz'],
  ['Accept', 'application/json'],
  ['User-Agent', 'ExpoApp/1.0 (iOS 18.0)'],
  ['X-Request-Id', '7f3c2a1e-4b5d-4e6f-8a9b-0c1d2e3f4a5b'],
  ['Cache-Control', 'no-cache'],
  ['Accept-Language', 'en-US,en;q=0.9'],
  ['If-None-Match', 'W/"5e15153d-120f"'],
  ['Cookie', 'session=abc123; theme=dark'],
  ['Origin', 'https://example.com'],
];
const HEADER_NAMES = HEADER_INIT.map(([name]) => name.toLowerCase());
const HEADER_INIT_RECORD: Record<string, string> = Object.fromEntries(HEADER_INIT);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const BENCHMARK_ITERATIONS = 2_000;
const BENCHMARK_SAMPLES = 7;

/** Returns the median milliseconds for one sample. `run` gets a different index on each call. */
function measure(run: (callIndex: number) => void): number {
  const samples: number[] = [];
  let callIndex = 0;
  for (let sample = 0; sample < BENCHMARK_SAMPLES; sample++) {
    const startedAt = performance.now();
    for (let index = 0; index < BENCHMARK_ITERATIONS; index++) run(callIndex++);
    samples.push(performance.now() - startedAt);
  }
  return Math.round(median(samples) * 100) / 100;
}

/**
 * Creates one `HEADER_INIT` copy for each benchmark call, with values that no earlier call used.
 * `newValueNames` lists the headers that get a new value; the other values stay the same.
 */
function createInitsWithNewValues(newValueNames: string[]): [string, string][][] {
  const inits: [string, string][][] = [];
  for (let index = 0; index < BENCHMARK_ITERATIONS * BENCHMARK_SAMPLES; index++) {
    inits.push(
      HEADER_INIT.map(([name, value]) =>
        newValueNames.includes(name) ? [name, `${value}-${index}`] : [name, value]
      )
    );
  }
  return inits;
}

/** Keeps the constructed object reachable, so the engine cannot skip the construction. */
let lastCreatedHeaders: Headers | null = null;

/** Builds, reads and iterates a 10-entry Headers object, the common patterns in app code. */
function benchmarkHeaders(HeadersClass: HeadersConstructor) {
  // A request ID changes on every request; the worst case changes every value.
  const initsWithNewRequestId = createInitsWithNewValues(['X-Request-Id']);
  const initsWithAllNewValues = createInitsWithNewValues(HEADER_INIT.map(([name]) => name));
  return {
    construct: measure(() => {
      lastCreatedHeaders = new HeadersClass(HEADER_INIT);
    }),
    constructNewRequestId: measure((callIndex) => {
      lastCreatedHeaders = new HeadersClass(initsWithNewRequestId[callIndex]);
    }),
    constructAllNewValues: measure((callIndex) => {
      lastCreatedHeaders = new HeadersClass(initsWithAllNewValues[callIndex]);
    }),
    constructFromRecord: measure(() => {
      lastCreatedHeaders = new HeadersClass(HEADER_INIT_RECORD);
    }),
    get: measure(() => {
      const headers = new HeadersClass(HEADER_INIT);
      for (const name of HEADER_NAMES) headers.get(name);
    }),
    iterate: measure(() => {
      const headers = new HeadersClass(HEADER_INIT);
      let count = 0;
      for (const _entry of headers as any) count++;
      if (count !== HEADER_INIT.length) throw new Error(`Expected 10 entries, got ${count}.`);
    }),
  };
}

export async function runRuntimeProbesAsync(options: {
  probeUrl: string;
  prototypeHeaders: HeadersConstructor;
}): Promise<RuntimeProbeResult> {
  const response = await fetch(options.probeUrl);
  await response.text();

  const benchmarks: RuntimeProbeResult['benchmarks'] = {};
  for (const [label, HeadersClass] of [
    ['global', globalThis.Headers],
    ['prototype', options.prototypeHeaders],
  ] as const) {
    for (const [operation, result] of Object.entries(benchmarkHeaders(HeadersClass))) {
      benchmarks[`${label}.${operation}`] = result;
    }
  }

  return {
    hermes: (globalThis as any).HermesInternal?.getRuntimeProperties?.() ?? null,
    fetchResultIsResponse: response instanceof Response,
    fetchResultToStringTag: Object.prototype.toString.call(response),
    fetchResultHeadersIsHeaders: response.headers instanceof Headers,
    benchmarkIterations: BENCHMARK_ITERATIONS,
    benchmarks,
  };
}
