import type { MixedOutput, ReadOnlyGraph } from '@expo/metro/metro/DeltaBundler';
import DeltaCalculator from '@expo/metro/metro/DeltaBundler/DeltaCalculator';
import { EventEmitter } from 'node:events';
import path from 'node:path';

import { DirectBundleCache, DirectBundleCacheDisposedError } from '../DirectBundleCache';
import { serializeMetroGraphUpdates } from '../serializeMetroGraphUpdates';

interface FakeRevision {
  id: string;
  version: number;
  graph?: ReadOnlyGraph;
}

describe(DirectBundleCache, () => {
  it('reuses cached output across unchanged requests and revalidates once after a watched file change', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const currentRevision: FakeRevision = { id: 'r1', version: 1 };
    let buildNumber = 0;
    const updateGraph = jest.fn(async () => ({ revision: currentRevision }));
    const serialize = jest.fn(async () => `bundle-${++buildNumber}`);
    const params = {
      graphId: 'g1',
      serializerKey: 'k1',
      getCurrentRevision: async () => currentRevision,
      updateGraph,
      serialize,
    };

    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-1');
    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-1');
    expect(updateGraph).toHaveBeenCalledTimes(1);
    expect(serialize).toHaveBeenCalledTimes(1);

    // Any watched file change revalidates the slot once, then subsequent unchanged requests hit cache
    watcher.emit('change');
    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-2');
    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-2');
    expect(updateGraph).toHaveBeenCalledTimes(2);
    expect(serialize).toHaveBeenCalledTimes(2);
  });

  it('revalidates each serializer slot independently on file change', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<{ key: string; label: string }>();
    cache.attachWatcher(watcher);

    const revision: FakeRevision = { id: 'r1', version: 1 };
    let label = 'v1';
    let gateNextSerialize: Promise<void> | null = null;
    const serializeStarted = new Map<string, PromiseWithResolvers<void>>();
    const serialize = jest.fn(async (key: string) => {
      serializeStarted.get(key)?.resolve();
      const gate = gateNextSerialize;
      if (gate) {
        gateNextSerialize = null;
        await gate;
      }
      return { key, label };
    });
    const buildForKey = (serializerKey: string) =>
      cache.getOrBuild({
        graphId: 'g-slots',
        serializerKey,
        getCurrentRevision: async () => revision,
        updateGraph: async () => ({ revision }),
        serialize: () => serialize(serializerKey),
      });

    await expect(buildForKey('k-nomap')).resolves.toEqual({ key: 'k-nomap', label: 'v1' });
    await expect(buildForKey('k-map')).resolves.toEqual({ key: 'k-map', label: 'v1' });
    expect(serialize).toHaveBeenCalledTimes(2);

    // Sequential reads after a watched change: refreshing k-nomap must not leave k-map stale
    label = 'v2';
    watcher.emit('change');
    const sequentialFirst = await buildForKey('k-nomap');
    const sequentialSecond = await buildForKey('k-map');
    expect(sequentialFirst.label).toBe('v2');
    expect(sequentialSecond.label).toBe('v2');
    expect(serialize).toHaveBeenCalledTimes(4);
    await expect(buildForKey('k-nomap')).resolves.toBe(sequentialFirst);
    await expect(buildForKey('k-map')).resolves.toBe(sequentialSecond);
    expect(serialize).toHaveBeenCalledTimes(4);

    // Queued read while first slot is mid-refresh: both slots must refresh to v3
    label = 'v3';
    watcher.emit('change');
    const firstEntered = Promise.withResolvers<void>();
    const releaseFirst = Promise.withResolvers<void>();
    serializeStarted.set('k-nomap', firstEntered);
    gateNextSerialize = releaseFirst.promise;
    const queuedFirstPromise = buildForKey('k-nomap');
    await firstEntered.promise;
    const queuedSecondPromise = buildForKey('k-map');
    releaseFirst.resolve();

    const [queuedFirst, queuedSecond] = await Promise.all([
      queuedFirstPromise,
      queuedSecondPromise,
    ]);
    expect(queuedFirst.label).toBe('v3');
    expect(queuedSecond.label).toBe('v3');
    expect(serialize).toHaveBeenCalledTimes(6);
    await expect(buildForKey('k-nomap')).resolves.toBe(queuedFirst);
    await expect(buildForKey('k-map')).resolves.toBe(queuedSecond);
    expect(serialize).toHaveBeenCalledTimes(6);
  });

  it('coalesces overlapping requests for the same graphId and serializerKey', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const currentRevision: FakeRevision = { id: 'r1', version: 1 };
    const gate = Promise.withResolvers<void>();
    let activeUpdates = 0;
    let maxConcurrentUpdates = 0;

    const updateGraph = jest.fn(async () => {
      activeUpdates += 1;
      maxConcurrentUpdates = Math.max(maxConcurrentUpdates, activeUpdates);
      await gate.promise;
      activeUpdates -= 1;
      return { revision: currentRevision };
    });
    const serialize = jest.fn(async (revision: FakeRevision) => `bundle-v${revision.version}`);

    const params = {
      graphId: 'g1',
      serializerKey: 'k1',
      getCurrentRevision: async () => currentRevision,
      updateGraph,
      serialize,
    };

    const requests = Array.from({ length: 20 }, () => cache.getOrBuild(params));
    gate.resolve();

    const results = await Promise.all(requests);
    expect(results).toEqual(Array(20).fill('bundle-v1'));
    expect(maxConcurrentUpdates).toBe(1);
    expect(updateGraph).toHaveBeenCalledTimes(1);
    expect(serialize).toHaveBeenCalledTimes(1);
  });

  it('does not drop an edit that lands mid-build and never overlaps updateGraph calls', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    let currentRevision: FakeRevision = { id: 'r1', version: 1 };
    let pendingEdit = false;
    const firstBuildStarted = Promise.withResolvers<void>();
    const releaseFirstBuild = Promise.withResolvers<void>();
    let activeTurns = 0;
    let maxActiveTurns = 0;
    let callCount = 0;

    const updateGraph = jest.fn(async () => {
      activeTurns += 1;
      maxActiveTurns = Math.max(maxActiveTurns, activeTurns);
      callCount += 1;
      if (callCount === 1) {
        const revision = currentRevision;
        firstBuildStarted.resolve();
        await releaseFirstBuild.promise;
        return { revision };
      }
      if (pendingEdit) {
        pendingEdit = false;
        currentRevision = { id: 'r2', version: 2 };
      }
      return { revision: currentRevision };
    });
    const serialize = jest.fn(async (revision: FakeRevision) => {
      const output = `bundle-v${revision.version}`;
      activeTurns -= 1;
      return output;
    });

    const params = {
      graphId: 'g1',
      serializerKey: 'k1',
      getCurrentRevision: async () => currentRevision,
      updateGraph,
      serialize,
    };

    const firstRequest = cache.getOrBuild(params);
    await firstBuildStarted.promise;

    // File edits on disk while the first build is still running
    pendingEdit = true;
    watcher.emit('change');
    const secondRequest = cache.getOrBuild(params);

    releaseFirstBuild.resolve();

    await expect(firstRequest).resolves.toBe('bundle-v1');
    await expect(secondRequest).resolves.toBe('bundle-v2');
    expect(maxActiveTurns).toBe(1);
    expect(updateGraph).toHaveBeenCalledTimes(2);
    expect(serialize).toHaveBeenCalledTimes(2);
  });

  it('re-serializes when an external Metro caller steals the delta and updateGraph returns a stale revision', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const revision1: FakeRevision = { id: 'r1', version: 1 };
    const revision2: FakeRevision = { id: 'r2', version: 2 };
    let authoritativeRevision: FakeRevision = revision1;

    const updateGraph = jest.fn(async () => ({ revision: revision1 }));
    const serialize = jest.fn(async (revision: FakeRevision) => `bundle-v${revision.version}`);

    const params = {
      graphId: 'g1',
      serializerKey: 'k1',
      getCurrentRevision: async () => authoritativeRevision,
      updateGraph,
      serialize,
    };

    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-v1');

    authoritativeRevision = revision2;
    watcher.emit('change');
    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-v2');
    expect(serialize).toHaveBeenCalledTimes(2);
  });

  it('retries serialization and never caches a torn snapshot when external HMR mutates the graph mid-serialize', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    let authoritativeRevision: FakeRevision = { id: 'r1', version: 1 };
    let serializeAttempt = 0;

    const updateGraph = jest.fn(async () => ({ revision: authoritativeRevision }));
    const serialize = jest.fn(async (revision: FakeRevision) => {
      serializeAttempt += 1;
      if (serializeAttempt === 1) {
        // External HMR mutates the graph in place while serialize(r1) is awaiting
        authoritativeRevision = { id: 'r2', version: 2 };
        return 'torn-v1';
      }
      return `clean-v${revision.version}`;
    });

    const params = {
      graphId: 'g1',
      serializerKey: 'k1',
      getCurrentRevision: async () => authoritativeRevision,
      updateGraph,
      serialize,
    };

    await expect(cache.getOrBuild(params)).resolves.toBe('clean-v2');
    await expect(cache.getOrBuild(params)).resolves.toBe('clean-v2');
    expect(serialize).toHaveBeenCalledTimes(2);
  });

  it('drops cached entry after exhausting external mutation retries', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    let version = 1;
    let keepMutating = true;

    const params = {
      graphId: 'g1',
      serializerKey: 'k1',
      getCurrentRevision: async () => ({ id: `r${version}`, version }),
      updateGraph: async () => ({ revision: { id: `r${version}`, version } }),
      serialize: jest.fn(async (revision: FakeRevision) => {
        if (keepMutating) {
          version += 1;
        }
        return `bundle-v${revision.version}`;
      }),
    };

    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-v3');
    // Exhausting retries must leave the cache empty so the next request rebuilds cleanly
    keepMutating = false;
    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-v4');
    expect(params.serialize).toHaveBeenCalledTimes(4);
  });

  it('drops cached outputs on error so subsequent requests keep failing until fixed', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const currentRevision: FakeRevision = { id: 'r1', version: 1 };
    let broken = false;

    const updateGraph = jest.fn(async () => {
      if (broken) {
        throw new Error('SyntaxError: unexpected token');
      }
      return { revision: currentRevision };
    });
    const serialize = jest.fn(async (revision: FakeRevision) => `bundle-v${revision.version}`);

    const params = {
      graphId: 'g1',
      serializerKey: 'k1',
      getCurrentRevision: async () => currentRevision,
      updateGraph,
      serialize,
    };

    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-v1');

    broken = true;
    watcher.emit('change');
    await expect(cache.getOrBuild(params)).rejects.toThrow('SyntaxError');
    await expect(cache.getOrBuild(params)).rejects.toThrow('SyntaxError');

    broken = false;
    watcher.emit('change');
    await expect(cache.getOrBuild(params)).resolves.toBe('bundle-v1');
    expect(serialize).toHaveBeenCalledTimes(2);
  });

  it('serializes the fresh graph for reinitializeOnChange (RSC) and refuses to cache if an older graph overwrites the registry', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const olderGraphG: FakeRevision = { id: 'rev-G', version: 1, graph: createTestGraph() };
    let registryRevision: FakeRevision = olderGraphG;
    let freshCounter = 1;

    const updateGraph = jest.fn(async () => {
      const freshF: FakeRevision = {
        id: `rev-F-${++freshCounter}`,
        version: freshCounter,
        graph: createTestGraph(),
      };
      // Simulate older HTTP update on G overwriting Metro's registry after F initialized
      registryRevision = freshCounter === 2 ? olderGraphG : freshF;
      return { revision: freshF };
    });
    const serialize = jest.fn(
      async (revision: FakeRevision) => `rsc-${revision.id}-v${revision.version}`
    );

    const params = {
      graphId: 'rsc-g1',
      serializerKey: 'k1',
      reinitializeOnChange: true,
      getCurrentRevision: async () => registryRevision,
      updateGraph,
      serialize,
    };

    // First build returns fresh F even though registry was overwritten by G, and must not cache G
    await expect(cache.getOrBuild(params)).resolves.toBe('rsc-rev-F-2-v2');
    // Next request without another file edit misses cache and builds a clean F3
    await expect(cache.getOrBuild(params)).resolves.toBe('rsc-rev-F-3-v3');
    // Once registry agrees with F3, unchanged requests take the fast path
    await expect(cache.getOrBuild(params)).resolves.toBe('rsc-rev-F-3-v3');
    expect(updateGraph).toHaveBeenCalledTimes(2);
    expect(serialize).toHaveBeenCalledTimes(2);
  });

  it('reuses a fresh registered RSC graph across unchanged uncached or evicted requests without allocating new graphs', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>({ maxGraphs: 1 });
    cache.attachWatcher(watcher);

    const registries = new Map<string, FakeRevision>();
    let initCount = 0;
    const serialize = jest.fn(async (revision: FakeRevision) => `ser:${revision.id}`);
    const makeParams = (graphId: string, cacheOutput: boolean) => ({
      graphId,
      serializerKey: 'k1',
      cacheOutput,
      reinitializeOnChange: true,
      getCurrentRevision: async () => registries.get(graphId) ?? null,
      updateGraph: async () => {
        initCount += 1;
        const revision: FakeRevision = {
          id: `${graphId}-r${initCount}`,
          version: initCount,
          graph: createTestGraph(),
        };
        registries.set(graphId, revision);
        return { revision };
      },
      serialize,
    });

    // Uncached RSC requests (e.g. modulesOnly or custom getSourceUrl) reuse the same graph while running serialize each time
    await expect(cache.getOrBuild(makeParams('rsc-uncached', false))).resolves.toBe(
      'ser:rsc-uncached-r1'
    );
    await expect(cache.getOrBuild(makeParams('rsc-uncached', false))).resolves.toBe(
      'ser:rsc-uncached-r1'
    );
    await expect(cache.getOrBuild(makeParams('rsc-uncached', false))).resolves.toBe(
      'ser:rsc-uncached-r1'
    );
    expect(initCount).toBe(1);
    expect(serialize).toHaveBeenCalledTimes(3);

    // Output cache eviction (maxGraphs: 1) also reuses the fresh registered graph rather than re-initializing
    await expect(cache.getOrBuild(makeParams('rsc-a', true))).resolves.toBe('ser:rsc-a-r2');
    await expect(cache.getOrBuild(makeParams('rsc-b', true))).resolves.toBe('ser:rsc-b-r3');
    await expect(cache.getOrBuild(makeParams('rsc-a', true))).resolves.toBe('ser:rsc-a-r2');
    expect(initCount).toBe(3);

    // File edit invalidates graph freshness and triggers a new graph initialization
    watcher.emit('change');
    await expect(cache.getOrBuild(makeParams('rsc-uncached', false))).resolves.toBe(
      'ser:rsc-uncached-r4'
    );
    expect(initCount).toBe(4);
  });

  it('does not invalidate unrelated RSC graphs when a separate graph fails updateGraph', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const failingGraphB = createTestGraph();
    const bundler = {
      async updateGraph(revision: { graph: ReadOnlyGraph; graphId: string }) {
        if (revision.graph === failingGraphB) {
          throw new Error('SyntaxError in client bundle B');
        }
        return { revision };
      },
    };
    serializeMetroGraphUpdates(bundler);
    cache.attachBundler(bundler);

    let rscInitCount = 0;
    let rscRevision: FakeRevision | null = null;
    const serializeRsc = jest.fn(async (revision: FakeRevision) => `rsc:${revision.id}`);
    const buildRsc = (cacheOutput: boolean) =>
      cache.getOrBuild({
        graphId: 'rsc-a',
        serializerKey: 'k1',
        cacheOutput,
        reinitializeOnChange: true,
        getCurrentRevision: async () => rscRevision,
        updateGraph: async () => {
          rscInitCount += 1;
          rscRevision = {
            id: `rsc-${rscInitCount}`,
            version: rscInitCount,
            graph: createTestGraph(),
          };
          return { revision: rscRevision };
        },
        serialize: serializeRsc,
      });

    await expect(buildRsc(true)).resolves.toBe('rsc:rsc-1');
    expect(rscInitCount).toBe(1);

    // Repeated failures on an unrelated graph B (absent from direct cache) must not force new RSC graphs
    for (let i = 0; i < 3; i++) {
      await expect(
        bundler.updateGraph({ graph: failingGraphB, graphId: 'client-b' })
      ).rejects.toThrow('SyntaxError in client bundle B');
      await expect(buildRsc(true)).resolves.toBe('rsc:rsc-1');
      await expect(buildRsc(false)).resolves.toBe('rsc:rsc-1');
    }
    expect(rscInitCount).toBe(1);
    expect(serializeRsc).toHaveBeenCalledTimes(4);
  });

  it('does not publish pre-invalidation output when invalidateAll runs during the final revision lookup', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const revision: FakeRevision = { id: 'r1', version: 1 };
    let envLabel = 'env-v1';
    let lookupCount = 0;
    const finalLookupEntered = Promise.withResolvers<void>();
    const releaseFinalLookup = Promise.withResolvers<void>();

    const updateGraph = jest.fn(async () => ({ revision }));
    const serialize = jest.fn(async () => `bundle:${envLabel}`);
    const getCurrentRevision = jest.fn(async () => {
      lookupCount += 1;
      if (lookupCount === 2) {
        finalLookupEntered.resolve();
        await releaseFinalLookup.promise;
      }
      return revision;
    });

    const params = {
      graphId: 'g1',
      serializerKey: 'k1',
      getCurrentRevision,
      updateGraph,
      serialize,
    };

    const firstRequest = cache.getOrBuild(params);
    await finalLookupEntered.promise;

    // Reload environment right while the final post-serialize revision lookup is suspended
    envLabel = 'env-v2';
    cache.invalidateAll();
    expect(watcher.listenerCount('change')).toBe(1);
    releaseFinalLookup.resolve();

    await expect(firstRequest).resolves.toBe('bundle:env-v1');
    // Next two requests must rebuild with env-v2 and then reuse env-v2 from cache
    await expect(cache.getOrBuild(params)).resolves.toBe('bundle:env-v2');
    await expect(cache.getOrBuild(params)).resolves.toBe('bundle:env-v2');
    expect(serialize).toHaveBeenCalledTimes(2);
  });

  it('evicts idle graphs and per-graph slots in LRU order', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>({ maxGraphs: 2 });
    cache.attachWatcher(watcher);

    const serialize = jest.fn(async (revision: FakeRevision) => `out-${revision.id}`);
    const buildGraph = (graphId: string) =>
      cache.getOrBuild({
        graphId,
        serializerKey: 'k1',
        getCurrentRevision: async () => ({ id: graphId, version: 1 }),
        updateGraph: async () => ({ revision: { id: graphId, version: 1 } }),
        serialize,
      });

    await buildGraph('g1');
    await buildGraph('g2');
    await buildGraph('g1');
    await buildGraph('g3');
    expect(serialize).toHaveBeenCalledTimes(3);
    await buildGraph('g1');
    expect(serialize).toHaveBeenCalledTimes(3);
    await buildGraph('g2');
    expect(serialize).toHaveBeenCalledTimes(4);

    // Per-graph slot LRU across 8 slots
    const slotWatcher = new EventEmitter();
    const slotCache = new DirectBundleCache<string>();
    slotCache.attachWatcher(slotWatcher);
    const revision: FakeRevision = { id: 'r1', version: 1 };
    const slotSerialize = jest.fn(async () => 'ok');
    const buildSlot = (serializerKey: string) =>
      slotCache.getOrBuild({
        graphId: 'g-slots',
        serializerKey,
        getCurrentRevision: async () => revision,
        updateGraph: async () => ({ revision }),
        serialize: slotSerialize,
      });

    for (let i = 0; i < 8; i++) {
      await buildSlot(`k${i}`);
    }
    expect(slotSerialize).toHaveBeenCalledTimes(8);
    // Touch k0 and k1 so k2 becomes least recently used
    await buildSlot('k0');
    await buildSlot('k1');
    expect(slotSerialize).toHaveBeenCalledTimes(8);
    // Adding k8 must evict k2 while keeping k0 and k1 cached
    await buildSlot('k8');
    expect(slotSerialize).toHaveBeenCalledTimes(9);
    await buildSlot('k0');
    await buildSlot('k1');
    expect(slotSerialize).toHaveBeenCalledTimes(9);
    await buildSlot('k2');
    expect(slotSerialize).toHaveBeenCalledTimes(10);
  });

  it('detaches watcher on dispose and rejects in-flight and queued work without repopulating the cache', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const revision: FakeRevision = { id: 'r1', version: 1, graph: createTestGraph() };
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const updateGraph = jest.fn(async () => {
      started.resolve();
      await release.promise;
      return { revision };
    });
    const serialize = jest.fn(async () => 'should-not-run');

    const build = (serializerKey: string) =>
      cache.getOrBuild({
        graphId: 'g1',
        serializerKey,
        reinitializeOnChange: true,
        getCurrentRevision: async () => revision,
        updateGraph,
        serialize,
      });

    const first = build('k1');
    await started.promise;
    const queuedA = build('k2');
    const queuedB = build('k3');

    cache.dispose();
    expect(watcher.listenerCount('change')).toBe(0);
    release.resolve();

    await expect(first).rejects.toThrow(DirectBundleCacheDisposedError);
    await expect(queuedA).rejects.toThrow(DirectBundleCacheDisposedError);
    await expect(queuedB).rejects.toThrow(DirectBundleCacheDisposedError);
    expect(updateGraph).toHaveBeenCalledTimes(1);
    expect(serialize).toHaveBeenCalledTimes(0);
    expect((cache as any).graphs.size).toBe(0);
    await expect(build('k4')).rejects.toThrow(DirectBundleCacheDisposedError);
    expect((cache as any).graphs.size).toBe(0);
  });

  it('immediately rejects active, coalesced, and queued callers on dispose even when serialization never settles', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const revision: FakeRevision = { id: 'r1', version: 1 };
    const serializeEntered = Promise.withResolvers<void>();
    const neverSettlingGate = Promise.withResolvers<string>();

    const build = (serializerKey: string) =>
      cache.getOrBuild({
        graphId: 'g-hung',
        serializerKey,
        getCurrentRevision: async () => revision,
        updateGraph: async () => ({ revision }),
        serialize: async () => {
          serializeEntered.resolve();
          return await neverSettlingGate.promise;
        },
      });

    const active = build('k1');
    await serializeEntered.promise;
    const coalesced = build('k1');
    const queued = build('k2');

    // Dispose WITHOUT releasing neverSettlingGate — every caller must reject immediately
    cache.dispose();
    // Calling dispose() twice stays idempotent
    cache.dispose();

    await expect(active).rejects.toThrow(DirectBundleCacheDisposedError);
    await expect(coalesced).rejects.toThrow(DirectBundleCacheDisposedError);
    await expect(queued).rejects.toThrow(DirectBundleCacheDisposedError);
    expect((cache as any).graphs.size).toBe(0);
  });

  it('normalizes rejected updates after dispose to DirectBundleCacheDisposedError without altering live errors', async () => {
    const liveCache = new DirectBundleCache<string>();
    liveCache.attachWatcher(new EventEmitter());
    await expect(
      liveCache.getOrBuild({
        graphId: 'g-live',
        serializerKey: 'k1',
        getCurrentRevision: async () => null,
        updateGraph: async () => {
          throw new Error('SyntaxError: live build failure');
        },
        serialize: async () => 'never',
      })
    ).rejects.toThrow('SyntaxError: live build failure');

    const closingCache = new DirectBundleCache<string>();
    closingCache.attachWatcher(new EventEmitter());
    const updateEntered = Promise.withResolvers<void>();
    const releaseUpdate = Promise.withResolvers<void>();
    const firstRequest = closingCache.getOrBuild({
      graphId: 'g-close',
      serializerKey: 'k1',
      getCurrentRevision: async () => null,
      updateGraph: async () => {
        updateEntered.resolve();
        await releaseUpdate.promise;
        throw new Error('Graph not found');
      },
      serialize: async () => 'never',
    });
    await updateEntered.promise;
    const secondRequest = closingCache.getOrBuild({
      graphId: 'g-close',
      serializerKey: 'k1',
      getCurrentRevision: async () => null,
      updateGraph: async () => ({ revision: { id: 'r1', version: 1 } }),
      serialize: async () => 'never',
    });
    closingCache.dispose();
    releaseUpdate.resolve();
    await expect(firstRequest).rejects.toThrow(DirectBundleCacheDisposedError);
    await expect(secondRequest).rejects.toThrow(DirectBundleCacheDisposedError);
  });

  it('serializes turns without caching or coalescing when cacheOutput is false', async () => {
    const watcher = new EventEmitter();
    const cache = new DirectBundleCache<string>();
    cache.attachWatcher(watcher);

    const revision: FakeRevision = { id: 'r1', version: 1 };
    const gate = Promise.withResolvers<void>();
    let active = 0;
    let maxActive = 0;
    let counter = 0;

    const params = {
      graphId: 'g1',
      serializerKey: 'k1',
      cacheOutput: false,
      getCurrentRevision: async () => revision,
      updateGraph: async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        if (counter === 0) {
          await gate.promise;
        }
        return { revision };
      },
      serialize: async () => {
        counter += 1;
        active -= 1;
        return `uncached-${counter}`;
      },
    };

    const first = cache.getOrBuild(params);
    const second = cache.getOrBuild(params);
    gate.resolve();

    await expect(first).resolves.toBe('uncached-1');
    await expect(second).resolves.toBe('uncached-2');
    expect(maxActive).toBe(1);
  });

  it.each(['ok', 'error'] as const)(
    'coordinates with serializeMetroGraphUpdates against Metro DeltaCalculator when the second edit %s',
    async (yOutcome) => {
      const rootDir = path.resolve('/app');
      const entryPath = path.join(rootDir, 'entry.js');
      const xPath = path.join(rootDir, 'x.js');
      const yPath = path.join(rootDir, 'y.js');

      const watcher = new EventEmitter();
      const contents: Record<string, string> = {
        [entryPath]: 'entry-v1',
        [xPath]: 'x-v1',
        [yPath]: 'y-v1',
      };
      const gates: Record<string, PromiseWithResolvers<void> | undefined> = {};
      const transformStarted: Record<string, PromiseWithResolvers<void> | undefined> = {};
      let yBroken = false;

      const calculator = new DeltaCalculator<MixedOutput>(
        new Set([entryPath]),
        watcher as any,
        {
          resolve: (_from: string, dep: { name: string }) => ({
            type: 'sourceFile',
            filePath: dep.name === './x' ? xPath : yPath,
          }),
          transform: async (filePath: string) => {
            transformStarted[filePath]?.resolve();
            if (gates[filePath]) {
              await gates[filePath]!.promise;
            }
            if (filePath === yPath && yBroken) {
              throw new Error('SyntaxError in y.js');
            }
            const deps =
              filePath === entryPath
                ? [
                    { name: './x', data: { key: './x', asyncType: null, locs: [] } },
                    { name: './y', data: { key: './y', asyncType: null, locs: [] } },
                  ]
                : [];
            return {
              dependencies: deps,
              output: [{ type: 'js/module', data: { code: contents[filePath] } }],
            };
          },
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
        await calculator.getDelta({ reset: true, shallow: false });
        let nextRev = 1;
        let currentRevision = {
          id: `rev-${nextRev++}`,
          graphId: 'g1',
          date: new Date(),
          prepend: [],
          graph: calculator.getGraph(),
        };

        const bundler = {
          getRevisionByGraphId: () => Promise.resolve(currentRevision),
          async updateGraph(revision: typeof currentRevision, reset: boolean) {
            const delta = await calculator.getDelta({ reset, shallow: false });
            if (delta.added.size > 0 || delta.modified.size > 0 || delta.deleted.size > 0) {
              currentRevision = {
                ...revision,
                id: `rev-${nextRev++}`,
                date: new Date(),
              };
              return { revision: currentRevision, delta };
            }
            return { revision, delta };
          },
        };
        serializeMetroGraphUpdates(bundler);

        const cache = new DirectBundleCache<string>();
        cache.attachWatcher(watcher);
        cache.attachBundler(bundler);
        const directRead = () =>
          cache.getOrBuild({
            graphId: 'g1',
            serializerKey: 'k1',
            getCurrentRevision: () => bundler.getRevisionByGraphId(),
            updateGraph: () => bundler.updateGraph(currentRevision, false),
            serialize: async (revision) => {
              const yModule = revision.graph.dependencies.get(yPath) as any;
              return `${revision.id}:${yModule.output[0].data.code}`;
            },
          });

        await expect(directRead()).resolves.toBe('rev-1:y-v1');

        // 1. Edit X and start external update A, pausing its transform of X
        contents[xPath] = 'x-v2';
        transformStarted[xPath] = Promise.withResolvers<void>();
        gates[xPath] = Promise.withResolvers<void>();
        watcher.emit('change', {
          rootDir,
          changes: { addedFiles: [], modifiedFiles: [['x.js', {}]], removedFiles: [] },
        });
        const requestA = bundler.updateGraph(currentRevision, false);
        await transformStarted[xPath]!.promise;

        // 2. Edit Y while A is running, then start external update B and direct request D
        contents[yPath] = 'y-v2';
        yBroken = yOutcome === 'error';
        transformStarted[yPath] = Promise.withResolvers<void>();
        gates[yPath] = Promise.withResolvers<void>();
        watcher.emit('change', {
          rootDir,
          changes: { addedFiles: [], modifiedFiles: [['y.js', {}]], removedFiles: [] },
        });
        const requestB = bundler.updateGraph(currentRevision, false);
        const requestD = directRead();

        // 3. Release A; B starts transforming Y while D waits behind B
        gates[xPath]!.resolve();
        await requestA;
        await transformStarted[yPath]!.promise;

        // 4. Release B and verify D and a subsequent direct request without new edits
        gates[yPath]!.resolve();
        if (yOutcome === 'ok') {
          await requestB;
          await expect(requestD).resolves.toBe('rev-3:y-v2');
          await expect(directRead()).resolves.toBe('rev-3:y-v2');
        } else {
          await expect(requestB).rejects.toThrow('SyntaxError in y.js');
          await expect(requestD).rejects.toThrow('SyntaxError in y.js');
          await expect(directRead()).rejects.toThrow('SyntaxError in y.js');

          // Fixing Y recovers cleanly
          yBroken = false;
          contents[yPath] = 'y-v3';
          delete transformStarted[yPath];
          delete gates[yPath];
          watcher.emit('change', {
            rootDir,
            changes: { addedFiles: [], modifiedFiles: [['y.js', {}]], removedFiles: [] },
          });
          await expect(directRead()).resolves.toBe('rev-3:y-v3');
        }
      } finally {
        calculator.end();
      }
    }
  );

  it('invalidates cached graph output when an external updateGraph throws after mutating the graph', async () => {
    const rootDir = path.resolve('/app');
    const entryPath = path.join(rootDir, 'entry.js');
    const watcher = new EventEmitter();
    let code = 'v1';
    let throwHook = false;

    const calculator = new DeltaCalculator<MixedOutput>(
      new Set([entryPath]),
      watcher as any,
      {
        resolve: () => ({ type: 'sourceFile', filePath: entryPath }),
        transform: async () => ({
          dependencies: [],
          output: [{ type: 'js/module', data: { code } }],
        }),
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
      await calculator.getDelta({ reset: true, shallow: false });
      let nextRev = 1;
      let currentRevision = {
        id: `rev-${nextRev++}`,
        graphId: 'g-hook',
        date: new Date(),
        prepend: [],
        graph: calculator.getGraph(),
      };

      const bundler = {
        getRevisionByGraphId: () => Promise.resolve(currentRevision),
        async updateGraph(revision: typeof currentRevision, reset: boolean) {
          const delta = await calculator.getDelta({ reset, shallow: false });
          // Simulate experimentalSerializerHook throwing AFTER getDelta already mutated the graph
          if (throwHook && delta.modified.size > 0) {
            throw new Error('experimentalSerializerHook failed');
          }
          if (delta.added.size > 0 || delta.modified.size > 0 || delta.deleted.size > 0) {
            currentRevision = { ...revision, id: `rev-${nextRev++}`, date: new Date() };
            return { revision: currentRevision, delta };
          }
          return { revision, delta };
        },
      };
      serializeMetroGraphUpdates(bundler);

      const cache = new DirectBundleCache<string>();
      cache.attachWatcher(watcher);
      cache.attachBundler(bundler);
      const directRead = () =>
        cache.getOrBuild({
          graphId: 'g-hook',
          serializerKey: 'k1',
          getCurrentRevision: () => bundler.getRevisionByGraphId(),
          updateGraph: () => bundler.updateGraph(currentRevision, false),
          serialize: async (revision) => {
            const entryModule = revision.graph.dependencies.get(entryPath) as any;
            return `${revision.id}:${entryModule.output[0].data.code}`;
          },
        });

      await expect(directRead()).resolves.toBe('rev-1:v1');

      // External update mutates graph to v2 then throws before publishing rev-2
      code = 'v2';
      throwHook = true;
      watcher.emit('change', {
        rootDir,
        changes: { addedFiles: [], modifiedFiles: [['entry.js', {}]], removedFiles: [] },
      });
      await expect(bundler.updateGraph(currentRevision, false)).rejects.toThrow(
        'experimentalSerializerHook failed'
      );

      // Subsequent direct reads must serialize the mutated v2 graph instead of reusing cached v1
      await expect(directRead()).resolves.toBe('rev-1:v2');
      await expect(directRead()).resolves.toBe('rev-1:v2');
    } finally {
      calculator.end();
    }
  });
});

function createTestGraph(): ReadOnlyGraph {
  return {
    entryPoints: new Set(),
    transformOptions: {} as ReadOnlyGraph['transformOptions'],
    dependencies: new Map(),
  };
}
