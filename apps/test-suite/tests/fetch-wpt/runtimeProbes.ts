// Facts about the app's fetch globals that WPT does not report directly. Used to decide how
// Expo should provide `Headers`, `Request` and `Response` on native.

type HeadersConstructor = new (init?: HeadersInit) => Headers;

export type RuntimeProbeResult = {
  hermes: unknown;
  fetchResultIsResponse: boolean;
  fetchResultToStringTag: string;
  fetchResultHeadersIsHeaders: boolean;
  benchmarks: Record<string, { iterations: number; medianMs: number }>;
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

function measure(iterations: number, run: () => void): { iterations: number; medianMs: number } {
  const samples: number[] = [];
  for (let sample = 0; sample < 7; sample++) {
    const startedAt = performance.now();
    for (let index = 0; index < iterations; index++) run();
    samples.push(performance.now() - startedAt);
  }
  return { iterations, medianMs: Math.round(median(samples) * 100) / 100 };
}

/** Keeps the constructed object reachable, so the engine cannot skip the construction. */
let lastCreatedHeaders: Headers | null = null;

/** Builds, reads and iterates a 10-entry Headers object, the common patterns in app code. */
function benchmarkHeaders(HeadersClass: HeadersConstructor) {
  const iterations = 2_000;
  return {
    construct: measure(iterations, () => {
      lastCreatedHeaders = new HeadersClass(HEADER_INIT);
    }),
    constructFromRecord: measure(iterations, () => {
      lastCreatedHeaders = new HeadersClass(HEADER_INIT_RECORD);
    }),
    get: measure(iterations, () => {
      const headers = new HeadersClass(HEADER_INIT);
      for (const name of HEADER_NAMES) headers.get(name);
    }),
    iterate: measure(iterations, () => {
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
    benchmarks,
  };
}
