import { getConfig } from '@expo/config';
import { VaryingCacheStore } from '@expo/metro-config/build/cache-vary/VaryingCacheStore';
import DeltaCalculator from '@expo/metro/metro/DeltaBundler/DeltaCalculator';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

import { Log } from '../../../../log';
import {
  patchGetDeltaForCacheVary,
  patchTransformFileForCacheVary,
  resetAmbientValueTracking,
  withMetroCacheVary,
} from '../withMetroCacheVary';

jest.mock('@expo/config', () => ({
  ...jest.requireActual('@expo/config'),
  getConfig: jest.fn(),
}));

const originalEnv = process.env;

function mockExpoConfig(version: string) {
  jest.mocked(getConfig).mockReturnValue({ exp: { name: 'app', slug: 'app', version } } as any);
}

beforeEach(() => {
  process.env = { ...originalEnv };
  resetAmbientValueTracking();
  mockExpoConfig('1.0.0');
});

afterAll(() => {
  process.env = { ...originalEnv };
});

function makeStore() {
  return {
    get: jest.fn(async () => null),
    set: jest.fn(async () => {}),
    clear: jest.fn(),
  };
}

function makeTransformResult(
  key: string | null,
  dims?: { scheme: string; name: string; fp: string }[]
) {
  return {
    unstable_transformResultKey: key,
    dependencies: [],
    output: [{ data: { code: 'code', ...(dims ? { expoCacheVary: dims } : {}) } }],
  };
}

async function observeResult(result: any) {
  const bundler = { transformFile: jest.fn(async () => result) } as any;
  patchTransformFileForCacheVary(bundler);
  return bundler.transformFile('/file.js', {} as any);
}

describe(withMetroCacheVary, () => {
  it('wraps every resolved cache store', () => {
    const stores = [makeStore(), makeStore()];
    const config = { cacheStores: stores } as any;

    const result = withMetroCacheVary(config);

    expect(result.cacheStores).toHaveLength(2);
    for (const store of result.cacheStores) {
      expect(store).toBeInstanceOf(VaryingCacheStore);
    }
  });

  it('does not double-wrap stores that are already varying cache stores', () => {
    const store = new VaryingCacheStore(makeStore());
    const config = { cacheStores: [store] } as any;

    const result = withMetroCacheVary(config);

    expect(result.cacheStores).toEqual([store]);
  });

  it('delegates get/set to the wrapped store', async () => {
    const inner = makeStore();
    const config = withMetroCacheVary({ cacheStores: [inner] } as any);
    const key = Buffer.alloc(20, 1);

    await config.cacheStores[0]!.get(key);
    expect(inner.get).toHaveBeenCalledWith(key);
  });

  it('publishes a fingerprint of the public Expo config to the transformer', () => {
    withMetroCacheVary({ projectRoot: '/app', cacheStores: [] } as any);
    const fingerprint = process.env.__EXPO_APP_CONFIG_FINGERPRINT;

    expect(fingerprint).toMatch(/^[0-9a-f]{40}$/);
    expect(getConfig).toHaveBeenLastCalledWith('/app', {
      isPublicConfig: true,
      skipSDKVersionRequirement: true,
    });

    mockExpoConfig('2.0.0');
    withMetroCacheVary({ projectRoot: '/app', cacheStores: [] } as any);

    expect(process.env.__EXPO_APP_CONFIG_FINGERPRINT).not.toEqual(fingerprint);
  });

  it('serves a transform that inlined the Expo config only while the config is unchanged', async () => {
    const key = Buffer.alloc(32, 1);
    const sha1 = (value: string) => crypto.createHash('sha1').update(value).digest('hex');
    let cached: unknown = null;
    const inner = {
      ...makeStore(),
      get: jest.fn(async (k: Buffer) => (k.equals(key) ? cached : null)),
    };
    const config = { projectRoot: '/app', cacheStores: [inner] } as any;

    const [store] = withMetroCacheVary(config).cacheStores as any[];
    cached = makeTransformResult(null, [
      {
        scheme: 'env',
        name: '__EXPO_APP_CONFIG_FINGERPRINT',
        fp: sha1(JSON.stringify(process.env.__EXPO_APP_CONFIG_FINGERPRINT)),
      },
    ]);
    await expect(store.get(key)).resolves.toEqual(cached);

    mockExpoConfig('2.0.0');
    withMetroCacheVary(config);
    await expect(store.get(key)).resolves.toBeNull();
  });

  it('returns the config unchanged when EXPO_NO_CACHE_VARY is set', () => {
    process.env.EXPO_NO_CACHE_VARY = '1';
    const config = { cacheStores: [makeStore()] } as any;

    expect(withMetroCacheVary(config)).toBe(config);
  });
});

describe(patchTransformFileForCacheVary, () => {
  const dims = [{ scheme: 'env', name: 'EXPO_PUBLIC_A', fp: 'abc' }];

  it('suffixes the transform result key deterministically from the embedded dims', async () => {
    const first = await observeResult(makeTransformResult('base-key', dims));
    const second = await observeResult(makeTransformResult('base-key', dims));

    expect(first.unstable_transformResultKey).toMatch(/^base-key::[0-9a-f]{40}$/);
    expect(second.unstable_transformResultKey).toBe(first.unstable_transformResultKey);
  });

  it('produces a different key when the embedded fps change', async () => {
    const first = await observeResult(makeTransformResult('base-key', dims));
    const changed = await observeResult(
      makeTransformResult('base-key', [{ scheme: 'env', name: 'EXPO_PUBLIC_A', fp: 'other' }])
    );

    expect(changed.unstable_transformResultKey).not.toBe(first.unstable_transformResultKey);
  });

  it('returns non-varying results untouched, preserving object identity', async () => {
    const original = makeTransformResult('base-key');
    await expect(observeResult(original)).resolves.toBe(original);
  });

  it('preserves the output/data object identity of varying results', async () => {
    const original = makeTransformResult('base-key', dims);
    const result = await observeResult(original);

    // Sibling instance patches (packedMap) install fields on `data` — only the top level may
    // be copied for the key rewrite.
    expect(result.output).toBe(original.output);
  });

  it('leaves results without a transform result key untouched', async () => {
    const original = makeTransformResult(null, dims);
    await expect(observeResult(original)).resolves.toBe(original);
  });

  it('is idempotent — patching twice wraps once', async () => {
    const bundler = {
      transformFile: jest.fn(async () => makeTransformResult('base-key', dims)),
    } as any;

    patchTransformFileForCacheVary(bundler);
    const patchedTransformFile = bundler.transformFile;
    patchTransformFileForCacheVary(bundler);

    const result = await bundler.transformFile('/file.js', {} as any);

    expect(bundler.transformFile).toBe(patchedTransformFile);
    expect(result.unstable_transformResultKey).toMatch(/^base-key::[0-9a-f]{40}$/);
    expect(result.unstable_transformResultKey).not.toMatch(/::[0-9a-f]{40}::[0-9a-f]{40}$/);
  });

  it('does nothing when EXPO_NO_CACHE_VARY is set', () => {
    process.env.EXPO_NO_CACHE_VARY = '1';
    const bundler = {
      transformFile: jest.fn(async () => makeTransformResult('base-key')),
    } as any;
    const before = bundler.transformFile;
    patchTransformFileForCacheVary(bundler);

    expect(bundler.transformFile).toBe(before);
  });

  it('composes with the packedMap transformFile patch in production order', async () => {
    const original = {
      unstable_transformResultKey: 'base-key',
      dependencies: [],
      output: [
        {
          data: {
            code: 'code',
            lineCount: 1,
            map: { __version: 1, __count: 0, __packed: [], __names: [] },
            expoCacheVary: dims,
          },
        },
      ],
    };
    const bundler = { transformFile: jest.fn(async () => original) } as any;

    patchTransformFileForCacheVary(bundler);

    const result = await bundler.transformFile('/file.js', {} as any);

    expect(result.unstable_transformResultKey).toMatch(/^base-key::[0-9a-f]{40}$/);
    expect(result.output[0].data.expoCacheVary).toEqual(dims);
  });
});

describe(patchGetDeltaForCacheVary, () => {
  function graphModule(dims?: { scheme: string; name: string; fp: string }[]) {
    return {
      output: [{ data: { code: 'code', ...(dims ? { expoCacheVary: dims } : {}) } }],
    };
  }

  const envDim = (name: string) => ({ scheme: 'env', name, fp: 'fp' });

  function makeDeltaCalculator() {
    patchGetDeltaForCacheVary();

    const calculator = new (DeltaCalculator as any)(new Set<string>(), new EventEmitter(), {
      transformOptions: {},
    });
    const getChangedDependencies = jest.fn(async () => ({
      added: new Map(),
      modified: new Map(),
      deleted: new Set(),
    }));
    calculator._getChangedDependencies = getChangedDependencies;
    return { calculator, getChangedDependencies };
  }

  it('marks graphed modules whose observed env values changed', async () => {
    process.env.EXPO_PUBLIC_OBSERVED = 'one';
    await observeResult(makeTransformResult('k', [envDim('EXPO_PUBLIC_OBSERVED')]));

    const { calculator, getChangedDependencies } = makeDeltaCalculator();
    calculator._graph.dependencies.set(
      '/uses-env.js',
      graphModule([envDim('EXPO_PUBLIC_OBSERVED')])
    );
    calculator._graph.dependencies.set('/plain.js', graphModule());

    await calculator.getDelta({ reset: false, shallow: false });
    expect(getChangedDependencies).toHaveBeenLastCalledWith(new Set(), new Set(), new Set());

    process.env.EXPO_PUBLIC_OBSERVED = 'two';
    await calculator.getDelta({ reset: false, shallow: false });

    expect(getChangedDependencies).toHaveBeenLastCalledWith(
      new Set(['/uses-env.js']),
      new Set(),
      new Set()
    );
  });

  it('marks only modules whose dim names intersect the changed values', async () => {
    process.env.EXPO_PUBLIC_CHANGING = 'one';
    process.env.EXPO_PUBLIC_STABLE = 'same';
    await observeResult(
      makeTransformResult('k', [envDim('EXPO_PUBLIC_CHANGING'), envDim('EXPO_PUBLIC_STABLE')])
    );

    const { calculator, getChangedDependencies } = makeDeltaCalculator();
    calculator._graph.dependencies.set(
      '/changing.js',
      graphModule([envDim('EXPO_PUBLIC_CHANGING')])
    );
    calculator._graph.dependencies.set('/stable.js', graphModule([envDim('EXPO_PUBLIC_STABLE')]));
    await calculator.getDelta({ reset: false, shallow: false });

    process.env.EXPO_PUBLIC_CHANGING = 'two';
    await calculator.getDelta({ reset: false, shallow: false });

    expect(getChangedDependencies).toHaveBeenLastCalledWith(
      new Set(['/changing.js']),
      new Set(),
      new Set()
    );
  });

  it('detects changes that happened between observation and the first scan', async () => {
    process.env.EXPO_PUBLIC_EARLY = 'one';
    await observeResult(makeTransformResult('k', [envDim('EXPO_PUBLIC_EARLY')]));

    process.env.EXPO_PUBLIC_EARLY = 'two';
    const { calculator, getChangedDependencies } = makeDeltaCalculator();
    calculator._graph.dependencies.set('/early.js', graphModule([envDim('EXPO_PUBLIC_EARLY')]));

    await calculator.getDelta({ reset: false, shallow: false });
    expect(getChangedDependencies).toHaveBeenLastCalledWith(
      new Set(['/early.js']),
      new Set(),
      new Set()
    );
  });

  it('tracks a baseline per calculator so every graph observes the change', async () => {
    process.env.EXPO_PUBLIC_SHARED = 'one';
    await observeResult(makeTransformResult('k', [envDim('EXPO_PUBLIC_SHARED')]));

    const first = makeDeltaCalculator();
    const second = makeDeltaCalculator();
    for (const { calculator } of [first, second]) {
      calculator._graph.dependencies.set('/shared.js', graphModule([envDim('EXPO_PUBLIC_SHARED')]));
      await calculator.getDelta({ reset: false, shallow: false });
    }

    process.env.EXPO_PUBLIC_SHARED = 'two';
    await first.calculator.getDelta({ reset: false, shallow: false });
    await second.calculator.getDelta({ reset: false, shallow: false });

    expect(first.getChangedDependencies).toHaveBeenLastCalledWith(
      new Set(['/shared.js']),
      new Set(),
      new Set()
    );
    expect(second.getChangedDependencies).toHaveBeenLastCalledWith(
      new Set(['/shared.js']),
      new Set(),
      new Set()
    );
  });

  it('ignores dims of schemes other than env', async () => {
    await observeResult(makeTransformResult('k', [{ scheme: 'custom', name: 'x', fp: 'f' }]));

    const { calculator, getChangedDependencies } = makeDeltaCalculator();
    calculator._graph.dependencies.set(
      '/custom.js',
      graphModule([{ scheme: 'custom', name: 'x', fp: 'f' }])
    );

    await calculator.getDelta({ reset: false, shallow: false });
    expect(getChangedDependencies).toHaveBeenLastCalledWith(new Set(), new Set(), new Set());
  });

  it('is idempotent — patching twice wraps once', async () => {
    patchGetDeltaForCacheVary();
    const patchedGetDelta = (DeltaCalculator.prototype as any).getDelta;
    patchGetDeltaForCacheVary();

    expect((DeltaCalculator.prototype as any).getDelta).toBe(patchedGetDelta);
  });

  it('does nothing when EXPO_NO_CACHE_VARY is set', () => {
    process.env.EXPO_NO_CACHE_VARY = '1';
    const before = (DeltaCalculator.prototype as any).getDelta;
    patchGetDeltaForCacheVary();

    expect((DeltaCalculator.prototype as any).getDelta).toBe(before);
  });

  describe('against the real Metro DeltaCalculator', () => {
    it('marks changed modules through the real getDelta', async () => {
      process.env.EXPO_PUBLIC_REAL_DC_TEST = 'one';
      await observeResult(makeTransformResult('k', [envDim('EXPO_PUBLIC_REAL_DC_TEST')]));

      patchGetDeltaForCacheVary();

      const calculator = new (DeltaCalculator as any)(new Set<string>(), new EventEmitter(), {
        transformOptions: {},
      });
      expect(calculator._graph.dependencies).toBeInstanceOf(Map);
      expect(calculator._modifiedFiles).toBeInstanceOf(Set);

      calculator._graph.dependencies.set(
        '/stale.js',
        graphModule([envDim('EXPO_PUBLIC_REAL_DC_TEST')])
      );
      calculator._graph.dependencies.set('/plain.js', graphModule());

      const getChangedDependencies = jest.fn(async () => ({
        added: new Map(),
        modified: new Map(),
        deleted: new Set(),
      }));
      calculator._getChangedDependencies = getChangedDependencies;

      await calculator.getDelta({ reset: false, shallow: false });
      process.env.EXPO_PUBLIC_REAL_DC_TEST = 'two';
      await calculator.getDelta({ reset: false, shallow: false });

      expect(getChangedDependencies).toHaveBeenLastCalledWith(
        new Set(['/stale.js']),
        new Set(),
        new Set()
      );
    });

    it('detects env reload on a graph whose unchanged hits skipped getDelta even after another graph reloaded first', async () => {
      patchGetDeltaForCacheVary();
      const sha1 = (value: string | undefined) =>
        crypto
          .createHash('sha1')
          .update(value === undefined ? '' : JSON.stringify(value))
          .digest('hex');

      const sharedBundler = {
        transformFile: async (filePath: string) => {
          const current = process.env.EXPO_PUBLIC_MULTI_GRAPH;
          return {
            unstable_transformResultKey: `key:${filePath}`,
            dependencies: [],
            output: [
              {
                type: 'js/module',
                data: {
                  code: `${filePath}:${current ?? 'unset'}`,
                  expoCacheVary: [
                    {
                      scheme: 'env',
                      name: 'EXPO_PUBLIC_MULTI_GRAPH',
                      fp: sha1(current),
                    },
                  ],
                },
              },
            ],
          };
        },
      } as any;
      patchTransformFileForCacheVary(sharedBundler);

      const createCalculator = (entryPath: string) =>
        new DeltaCalculator(
          new Set([entryPath]),
          new EventEmitter() as any,
          {
            resolve: () => ({ type: 'sourceFile', filePath: entryPath }),
            transform: (filePath: string) => sharedBundler.transformFile(filePath, {}),
            transformOptions: { platform: 'web', dev: true } as any,
            onProgress: null,
            lazy: false,
            unstable_allowRequireContext: false,
            unstable_enablePackageExports: false,
            unstable_incrementalResolution: false,
            shallow: false,
          } as any
        );

      const calcA = createCalculator('/a.js');
      const calcB = createCalculator('/b.js');
      try {
        process.env.EXPO_PUBLIC_MULTI_GRAPH = 'one';
        await calcA.getDelta({ reset: true, shallow: false });
        await calcB.getDelta({ reset: true, shallow: false });
        expect((calcA.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
          '/a.js:one'
        );
        expect((calcB.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
          '/b.js:one'
        );

        // Simulate O(1) cache hits skipping intermediate getDelta scans on A and B, then env reload
        process.env.EXPO_PUBLIC_MULTI_GRAPH = 'two';
        // B updates first, overwriting the shared observed value to 'two'
        await calcB.getDelta({ reset: false, shallow: false });
        expect((calcB.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
          '/b.js:two'
        );

        // A must still know it was built at 'one' and retransform to 'two'
        await calcA.getDelta({ reset: false, shallow: false });
        expect((calcA.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
          '/a.js:two'
        );

        // Also verify unset -> defined transition across graphs
        delete process.env.EXPO_PUBLIC_MULTI_GRAPH;
        await calcB.getDelta({ reset: false, shallow: false });
        await calcA.getDelta({ reset: false, shallow: false });
        expect((calcA.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
          '/a.js:unset'
        );
      } finally {
        calcA.end();
        calcB.end();
      }
    });

    it('keeps mixed-fingerprint dimensions dirty across mid-build env reload and revert (one -> two -> one)', async () => {
      patchGetDeltaForCacheVary();
      const sha1 = (value: string | undefined) =>
        crypto
          .createHash('sha1')
          .update(value === undefined ? '' : JSON.stringify(value))
          .digest('hex');

      const bTransformGate = Promise.withResolvers<void>();
      const bTransformEntered = Promise.withResolvers<void>();
      let gateFirstB = true;

      const bundler = {
        transformFile: async (filePath: string) => {
          if (filePath === '/b.js' && gateFirstB) {
            gateFirstB = false;
            bTransformEntered.resolve();
            await bTransformGate.promise;
          }
          const current = process.env.EXPO_PUBLIC_MIXED;
          return {
            unstable_transformResultKey: `key:${filePath}`,
            dependencies:
              filePath === '/a.js'
                ? [{ name: './b', data: { key: './b', asyncType: null, locs: [] } }]
                : [],
            output: [
              {
                type: 'js/module',
                data: {
                  code: `${filePath}:${current ?? 'unset'}`,
                  expoCacheVary: [
                    {
                      scheme: 'env',
                      name: 'EXPO_PUBLIC_MIXED',
                      fp: sha1(current),
                    },
                  ],
                },
              },
            ],
          };
        },
      } as any;
      patchTransformFileForCacheVary(bundler);

      const calc = new DeltaCalculator(
        new Set(['/a.js']),
        new EventEmitter() as any,
        {
          resolve: () => ({ type: 'sourceFile', filePath: '/b.js' }),
          transform: (filePath: string) => bundler.transformFile(filePath, {}),
          transformOptions: { platform: 'web', dev: true } as any,
          onProgress: null,
          lazy: false,
          unstable_allowRequireContext: false,
          unstable_enablePackageExports: false,
          unstable_incrementalResolution: false,
          shallow: false,
        } as any
      );

      try {
        // 1. Build /a.js at 'one', reload to 'two' before /b.js transforms
        process.env.EXPO_PUBLIC_MIXED = 'one';
        const initialBuild = calc.getDelta({ reset: true, shallow: false });
        await bTransformEntered.promise;
        process.env.EXPO_PUBLIC_MIXED = 'two';
        bTransformGate.resolve();
        await initialBuild;

        expect((calc.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
          '/a.js:one'
        );
        expect((calc.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
          '/b.js:two'
        );

        // 2. Revert env back to 'one' before the next request: /b.js must still retransform to 'one'
        process.env.EXPO_PUBLIC_MIXED = 'one';
        await calc.getDelta({ reset: false, shallow: false });
        expect((calc.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
          '/a.js:one'
        );
        expect((calc.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
          '/b.js:one'
        );

        // 3. Also verify a single-reload case where env changes while /a.js is returning and /b.js builds at 'two'
        gateFirstB = true;
        const secondGate = Promise.withResolvers<void>();
        const secondEntered = Promise.withResolvers<void>();
        const aReturnGate = Promise.withResolvers<void>();
        const aTransformed = Promise.withResolvers<void>();
        let gateFirstA = true;
        const bundler2 = {
          transformFile: async (filePath: string) => {
            if (filePath === '/a.js' && gateFirstA) {
              gateFirstA = false;
              const captured = process.env.EXPO_PUBLIC_MIXED_SINGLE;
              const result = {
                unstable_transformResultKey: `key:${filePath}`,
                dependencies: [{ name: './b', data: { key: './b', asyncType: null, locs: [] } }],
                output: [
                  {
                    type: 'js/module',
                    data: {
                      code: `${filePath}:${captured}`,
                      expoCacheVary: [
                        {
                          scheme: 'env',
                          name: 'EXPO_PUBLIC_MIXED_SINGLE',
                          fp: sha1(captured),
                        },
                      ],
                    },
                  },
                ],
              };
              aTransformed.resolve();
              await aReturnGate.promise;
              return result;
            }
            if (filePath === '/b.js' && gateFirstB) {
              gateFirstB = false;
              secondEntered.resolve();
              await secondGate.promise;
            }
            const current = process.env.EXPO_PUBLIC_MIXED_SINGLE;
            return {
              unstable_transformResultKey: `key:${filePath}`,
              dependencies:
                filePath === '/a.js'
                  ? [{ name: './b', data: { key: './b', asyncType: null, locs: [] } }]
                  : [],
              output: [
                {
                  type: 'js/module',
                  data: {
                    code: `${filePath}:${current}`,
                    expoCacheVary: [
                      {
                        scheme: 'env',
                        name: 'EXPO_PUBLIC_MIXED_SINGLE',
                        fp: sha1(current),
                      },
                    ],
                  },
                },
              ],
            };
          },
        } as any;
        patchTransformFileForCacheVary(bundler2);

        const calc2 = new DeltaCalculator(
          new Set(['/a.js']),
          new EventEmitter() as any,
          {
            resolve: () => ({ type: 'sourceFile', filePath: '/b.js' }),
            transform: (filePath: string) => bundler2.transformFile(filePath, {}),
            transformOptions: { platform: 'web', dev: true } as any,
            onProgress: null,
            lazy: false,
            unstable_allowRequireContext: false,
            unstable_enablePackageExports: false,
            unstable_incrementalResolution: false,
            shallow: false,
          } as any
        );
        try {
          process.env.EXPO_PUBLIC_MIXED_SINGLE = 'one';
          const build2 = calc2.getDelta({ reset: true, shallow: false });
          await aTransformed.promise;
          process.env.EXPO_PUBLIC_MIXED_SINGLE = 'two';
          aReturnGate.resolve();
          await secondEntered.promise;
          secondGate.resolve();
          await build2;

          // Next getDelta at 'two' must retransform stale /a.js to 'two' even though /b.js matched 'two'
          await calc2.getDelta({ reset: false, shallow: false });
          expect((calc2.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
            '/a.js:two'
          );
          expect((calc2.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
            '/b.js:two'
          );
        } finally {
          calc2.end();
        }
      } finally {
        calc.end();
      }
    });

    it.each(['stay-two', 'revert-one'] as const)(
      'keeps dimension dirty when a warm partial incremental delta transforms only one module after a mid-build env reload (%s)',
      async (postReloadMode) => {
        patchGetDeltaForCacheVary();
        const sha1 = (value: string | undefined) =>
          crypto
            .createHash('sha1')
            .update(value === undefined ? '' : JSON.stringify(value))
            .digest('hex');

        const watcher = new EventEmitter();
        let gateWarmB = false;
        const warmBEntered = Promise.withResolvers<void>();
        const releaseWarmB = Promise.withResolvers<void>();
        const envName = `EXPO_PUBLIC_WARM_PARTIAL_${postReloadMode}`;

        const bundler = {
          transformFile: async (filePath: string) => {
            if (filePath === '/b.js' && gateWarmB) {
              gateWarmB = false;
              warmBEntered.resolve();
              await releaseWarmB.promise;
            }
            const current = process.env[envName];
            return {
              unstable_transformResultKey: `key:${filePath}`,
              dependencies:
                filePath === '/a.js'
                  ? [{ name: './b', data: { key: './b', asyncType: null, locs: [] } }]
                  : [],
              output: [
                {
                  type: 'js/module',
                  data: {
                    code: `${filePath}:${current}`,
                    expoCacheVary: [{ scheme: 'env', name: envName, fp: sha1(current) }],
                  },
                },
              ],
            };
          },
        } as any;
        patchTransformFileForCacheVary(bundler);

        const calc = new DeltaCalculator(
          new Set(['/a.js']),
          watcher as any,
          {
            resolve: () => ({ type: 'sourceFile', filePath: '/b.js' }),
            transform: (filePath: string) => bundler.transformFile(filePath, {}),
            transformOptions: { platform: 'web', dev: true } as any,
            onProgress: null,
            lazy: false,
            unstable_allowRequireContext: false,
            unstable_enablePackageExports: false,
            unstable_incrementalResolution: false,
            shallow: false,
          } as any
        );

        try {
          // 1. Cold build of A and B both at 'one'
          process.env[envName] = 'one';
          await calc.getDelta({ reset: true, shallow: false });
          expect((calc.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
            '/a.js:one'
          );
          expect((calc.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
            '/b.js:one'
          );

          // 2. Edit only B, pause B's warm transform after the pre-scan, reload env to 'two', then resume B
          gateWarmB = true;
          watcher.emit('change', {
            rootDir: '/',
            changes: { addedFiles: [], modifiedFiles: [['b.js', {}]], removedFiles: [] },
          });
          const warmPartialDelta = calc.getDelta({ reset: false, shallow: false });
          await warmBEntered.promise;
          process.env[envName] = 'two';
          releaseWarmB.resolve();
          await warmPartialDelta;

          // Graph now has mixed A:'one' and B:'two'
          expect((calc.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
            '/a.js:one'
          );
          expect((calc.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
            '/b.js:two'
          );

          // 3. Next getDelta must reconcile the stale module whether env stays 'two' or reverts to 'one'
          if (postReloadMode === 'revert-one') {
            process.env[envName] = 'one';
          }
          await calc.getDelta({ reset: false, shallow: false });
          const expected = postReloadMode === 'revert-one' ? 'one' : 'two';
          expect((calc.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
            `/a.js:${expected}`
          );
          expect((calc.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
            `/b.js:${expected}`
          );
        } finally {
          calc.end();
        }
      }
    );

    it('reconciles baseline when a scheduled retransform matches its old transform key and Metro omits it from modified', async () => {
      patchGetDeltaForCacheVary();
      const sha1 = (value: string | undefined) =>
        crypto
          .createHash('sha1')
          .update(value === undefined ? '' : JSON.stringify(value))
          .digest('hex');

      // Case 1: Single module built at 'one', reloaded to 'two', reverted to 'one' mid-transform
      // so Metro omits it from modified, then reloaded to 'two' before the next request
      const envSingle = 'EXPO_PUBLIC_OMITTED_SINGLE';
      let gateSingle = false;
      const singleEntered = Promise.withResolvers<void>();
      const releaseSingle = Promise.withResolvers<void>();

      const bundler1 = {
        transformFile: async (filePath: string) => {
          if (gateSingle) {
            gateSingle = false;
            singleEntered.resolve();
            await releaseSingle.promise;
          }
          const current = process.env[envSingle];
          return {
            unstable_transformResultKey: `key:${filePath}`,
            dependencies: [],
            output: [
              {
                type: 'js/module',
                data: {
                  code: `${filePath}:${current}`,
                  expoCacheVary: [{ scheme: 'env', name: envSingle, fp: sha1(current) }],
                },
              },
            ],
          };
        },
      } as any;
      patchTransformFileForCacheVary(bundler1);

      const calc1 = new DeltaCalculator(
        new Set(['/only.js']),
        new EventEmitter() as any,
        {
          resolve: () => ({ type: 'sourceFile', filePath: '/only.js' }),
          transform: (filePath: string) => bundler1.transformFile(filePath, {}),
          transformOptions: { platform: 'web', dev: true } as any,
          onProgress: null,
          lazy: false,
          unstable_allowRequireContext: false,
          unstable_enablePackageExports: false,
          unstable_incrementalResolution: false,
          shallow: false,
        } as any
      );
      try {
        process.env[envSingle] = 'one';
        await calc1.getDelta({ reset: true, shallow: false });
        expect((calc1.getGraph().dependencies.get('/only.js') as any).output[0].data.code).toBe(
          '/only.js:one'
        );

        process.env[envSingle] = 'two';
        gateSingle = true;
        const deltaPromise = calc1.getDelta({ reset: false, shallow: false });
        await singleEntered.promise;
        // Revert to 'one' before transform reads env -> identical key -> Metro omits from modified
        process.env[envSingle] = 'one';
        releaseSingle.resolve();
        const midDelta = await deltaPromise;
        expect(midDelta.modified.size).toBe(0);

        // Reload to 'two' before next request: baseline must be 'one', not 'two'
        process.env[envSingle] = 'two';
        await calc1.getDelta({ reset: false, shallow: false });
        expect((calc1.getGraph().dependencies.get('/only.js') as any).output[0].data.code).toBe(
          '/only.js:two'
        );
      } finally {
        calc1.end();
      }

      // Case 2: A+B built at 'one', reloaded to 'two'; A transforms at 'two', B briefly sees 'one'
      // (omitted from modified), then env restores to 'two' before getDelta returns -> next scan fixes B
      const envPair = 'EXPO_PUBLIC_OMITTED_PAIR';
      let gatePairB = false;
      const pairBEntered = Promise.withResolvers<void>();
      const releasePairB = Promise.withResolvers<void>();
      const pairBReadDone = Promise.withResolvers<void>();
      const releasePairBReturn = Promise.withResolvers<void>();

      const bundler2 = {
        transformFile: async (filePath: string) => {
          if (filePath === '/b.js' && gatePairB) {
            gatePairB = false;
            pairBEntered.resolve();
            await releasePairB.promise;
            const captured = process.env[envPair];
            const res = {
              unstable_transformResultKey: `key:${filePath}`,
              dependencies: [],
              output: [
                {
                  type: 'js/module',
                  data: {
                    code: `${filePath}:${captured}`,
                    expoCacheVary: [{ scheme: 'env', name: envPair, fp: sha1(captured) }],
                  },
                },
              ],
            };
            pairBReadDone.resolve();
            await releasePairBReturn.promise;
            return res;
          }
          const current = process.env[envPair];
          return {
            unstable_transformResultKey: `key:${filePath}`,
            dependencies:
              filePath === '/a.js'
                ? [{ name: './b', data: { key: './b', asyncType: null, locs: [] } }]
                : [],
            output: [
              {
                type: 'js/module',
                data: {
                  code: `${filePath}:${current}`,
                  expoCacheVary: [{ scheme: 'env', name: envPair, fp: sha1(current) }],
                },
              },
            ],
          };
        },
      } as any;
      patchTransformFileForCacheVary(bundler2);

      const calc2 = new DeltaCalculator(
        new Set(['/a.js']),
        new EventEmitter() as any,
        {
          resolve: () => ({ type: 'sourceFile', filePath: '/b.js' }),
          transform: (filePath: string) => bundler2.transformFile(filePath, {}),
          transformOptions: { platform: 'web', dev: true } as any,
          onProgress: null,
          lazy: false,
          unstable_allowRequireContext: false,
          unstable_enablePackageExports: false,
          unstable_incrementalResolution: false,
          shallow: false,
        } as any
      );
      try {
        process.env[envPair] = 'one';
        await calc2.getDelta({ reset: true, shallow: false });

        process.env[envPair] = 'two';
        gatePairB = true;
        const delta2Promise = calc2.getDelta({ reset: false, shallow: false });
        await pairBEntered.promise;
        // Briefly revert to 'one' while B reads env, then restore 'two' before getDelta completes
        process.env[envPair] = 'one';
        releasePairB.resolve();
        await pairBReadDone.promise;
        process.env[envPair] = 'two';
        releasePairBReturn.resolve();
        await delta2Promise;

        expect((calc2.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
          '/a.js:two'
        );
        expect((calc2.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
          '/b.js:one'
        );

        // Next getDelta must keep envPair dirty and retransform stale /b.js to 'two'
        await calc2.getDelta({ reset: false, shallow: false });
        expect((calc2.getGraph().dependencies.get('/a.js') as any).output[0].data.code).toBe(
          '/a.js:two'
        );
        expect((calc2.getGraph().dependencies.get('/b.js') as any).output[0].data.code).toBe(
          '/b.js:two'
        );
      } finally {
        calc2.end();
      }
    });

    it('warns once and stays conservatively dirty when delta or graph inspection throws unexpectedly', async () => {
      const warnSpy = jest.spyOn(Log, 'warn').mockImplementation(() => {});
      try {
        process.env.EXPO_PUBLIC_BROKEN_DELTA = 'one';
        await observeResult(makeTransformResult('k', [envDim('EXPO_PUBLIC_BROKEN_DELTA')]));

        const { calculator } = makeDeltaCalculator();
        calculator._graph.dependencies.set(
          '/uses-env.js',
          graphModule([envDim('EXPO_PUBLIC_BROKEN_DELTA')])
        );
        calculator._getChangedDependencies = jest.fn(async () => ({
          added: {},
          modified: new Map(),
          deleted: new Set(),
        }));

        // 1. Non-Map delta result warns once without failing builds and clears cached baselines
        //    so a mid-build change + revert still re-inspects the graph on the next delta
        calculator._expoSeenAmbient = new Map([['env:EXPO_PUBLIC_BROKEN_DELTA', 'one']]);
        await expect(calculator.getDelta({ reset: false, shallow: false })).resolves.toBeDefined();
        expect(calculator._expoSeenAmbient.size).toBe(0);
        await expect(calculator.getDelta({ reset: false, shallow: false })).resolves.toBeDefined();
        expect(warnSpy).toHaveBeenCalledTimes(1);

        // 2. Non-iterable post-delta graph dependencies warns and keeps a dirty dimension dirty
        resetAmbientValueTracking();
        warnSpy.mockClear();
        process.env.EXPO_PUBLIC_BROKEN_DELTA = 'one';
        await observeResult(makeTransformResult('k', [envDim('EXPO_PUBLIC_BROKEN_DELTA')]));
        const { calculator: dirtyCalc } = makeDeltaCalculator();
        dirtyCalc._expoDirtyAmbient = new Set(['env:EXPO_PUBLIC_BROKEN_DELTA']);
        let accessCount = 0;
        dirtyCalc._graph = {
          get dependencies() {
            accessCount += 1;
            return accessCount === 1 ? new Map() : ({ notIterable: true } as any);
          },
        };
        await expect(dirtyCalc.getDelta({ reset: false, shallow: false })).resolves.toBeDefined();
        expect(accessCount).toBe(2);
        expect(dirtyCalc._expoDirtyAmbient.has('env:EXPO_PUBLIC_BROKEN_DELTA')).toBe(true);
        expect(warnSpy).toHaveBeenCalledTimes(1);

        // 3. Non-iterable pre-scan dependencies marks unseen ambient dimensions dirty too
        const { calculator: preScanCalc } = makeDeltaCalculator();
        preScanCalc._graph = {
          dependencies: { notIterable: true },
        };
        preScanCalc._getChangedDependencies = jest.fn(async () => ({
          added: new Map(),
          modified: new Map(),
          deleted: new Set(),
        }));
        await expect(preScanCalc.getDelta({ reset: false, shallow: false })).resolves.toBeDefined();
        expect(preScanCalc._expoDirtyAmbient.has('env:EXPO_PUBLIC_BROKEN_DELTA')).toBe(true);
        expect(preScanCalc._expoSeenAmbient.has('env:EXPO_PUBLIC_BROKEN_DELTA')).toBe(false);
      } finally {
        warnSpy.mockRestore();
      }
    });
  });
});
