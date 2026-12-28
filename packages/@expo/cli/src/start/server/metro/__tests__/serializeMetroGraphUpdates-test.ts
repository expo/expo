import type { MixedOutput, ReadOnlyGraph } from '@expo/metro/metro/DeltaBundler';
import DeltaCalculator from '@expo/metro/metro/DeltaBundler/DeltaCalculator';
import { EventEmitter } from 'node:events';
import path from 'node:path';

import { onMetroGraphUpdateError, serializeMetroGraphUpdates } from '../serializeMetroGraphUpdates';

describe(serializeMetroGraphUpdates, () => {
  it.each(['ok', 'error'] as const)(
    'serializes 3 overlapping updates against Metro DeltaCalculator and carries forward the latest revision when the second edit %s',
    async (yOutcome) => {
      const rootDir = path.resolve('/app');
      const entryPath = path.join(rootDir, 'entry.js');
      const xPath = path.join(rootDir, 'x.js');
      const yPath = path.join(rootDir, 'y.js');

      const watcher = new EventEmitter();
      const contents: Record<string, string> = {
        [entryPath]: 'entry',
        [xPath]: 'x-v1',
        [yPath]: 'y-v1',
      };
      let yBroken = false;
      const transformStarted: Record<string, ReturnType<typeof Promise.withResolvers<void>>> = {};
      const gates: Record<string, ReturnType<typeof Promise.withResolvers<void>>> = {};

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
              await gates[filePath].promise;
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
        const initialRevision = {
          id: `rev-${nextRev++}`,
          graphId: 'g1',
          graph: calculator.getGraph(),
        };
        // Mirror Metro IncrementalBundler's revision bookkeeping: delete revision.id on
        // non-empty deltas, and return the passed revision unchanged on empty deltas.
        const revisionsById = new Map([[initialRevision.id, Promise.resolve(initialRevision)]]);
        const revisionsByGraphId = new Map([
          [initialRevision.graphId, Promise.resolve(initialRevision)],
        ]);

        const bundler = {
          getRevisionByGraphId(graphId: string) {
            return revisionsByGraphId.get(graphId);
          },
          async updateGraph(revision: typeof initialRevision, reset: boolean) {
            const delta = await calculator.getDelta({ reset, shallow: false });
            if (delta.added.size > 0 || delta.modified.size > 0 || delta.deleted.size > 0) {
              revisionsById.delete(revision.id);
              const updated = { ...revision, id: `rev-${nextRev++}` };
              const updatedPromise = Promise.resolve(updated);
              revisionsById.set(updated.id, updatedPromise);
              revisionsByGraphId.set(updated.graphId, updatedPromise);
              return { revision: updated, delta };
            }
            return { revision, delta };
          },
        };
        serializeMetroGraphUpdates(bundler);
        // Wrapping the same bundler twice is a no-op
        serializeMetroGraphUpdates(bundler);

        // 1. Edit X and start update A with rev-1, pausing its transform of X
        contents[xPath] = 'x-v2';
        transformStarted[xPath] = Promise.withResolvers<void>();
        gates[xPath] = Promise.withResolvers<void>();
        watcher.emit('change', {
          rootDir,
          changes: { addedFiles: [], modifiedFiles: [['x.js', {}]], removedFiles: [] },
        });
        const requestA = bundler.updateGraph(initialRevision, false);
        await transformStarted[xPath]!.promise;

        // 2. Edit Y while A is running, then queue B and C holding the same initial rev-1
        contents[yPath] = 'y-v2';
        yBroken = yOutcome === 'error';
        transformStarted[yPath] = Promise.withResolvers<void>();
        gates[yPath] = Promise.withResolvers<void>();
        watcher.emit('change', {
          rootDir,
          changes: { addedFiles: [], modifiedFiles: [['y.js', {}]], removedFiles: [] },
        });
        const requestB = bundler.updateGraph(initialRevision, false);
        const requestC = bundler.updateGraph(initialRevision, false);

        // 3. Release A: B carries forward rev-2 and starts transforming Y while C stays queued behind B
        gates[xPath]!.resolve();
        await requestA;
        await transformStarted[yPath]!.promise;

        // 4. Release B: C must carry forward rev-3 (not deleted rev-1) and no intermediate rev-2 may leak
        gates[yPath]!.resolve();
        if (yOutcome === 'ok') {
          await requestB;
          const resultC = await requestC;
          const yModule = resultC.revision.graph.dependencies.get(yPath) as any;
          expect(resultC.revision.id).toBe('rev-3');
          expect(revisionsById.has(resultC.revision.id)).toBe(true);
          expect([...revisionsById.keys()]).toEqual(['rev-3']);
          expect(yModule.output[0].data.code).toBe('y-v2');
        } else {
          await expect(requestB).rejects.toThrow('SyntaxError in y.js');
          await expect(requestC).rejects.toThrow('SyntaxError in y.js');
        }
      } finally {
        calculator.end();
      }
    }
  );

  it.each(['empty', 'modified'] as const)(
    'carries forward rev-2 for a queued update even when graphId is replaced with a pending new graph (%s delta)',
    async (secondDeltaKind) => {
      const graphOld = createTestGraph();
      const initialRevision = { id: 'rev-1', graphId: 'g1', graph: graphOld };
      const revisionsById = new Map([[initialRevision.id, Promise.resolve(initialRevision)]]);
      // Never-resolving replacement graph promise to ensure queued B never awaits an unrelated graph
      const neverSettlingReplacement = new Promise<typeof initialRevision>(() => {});
      let graphIdRegistry: Promise<typeof initialRevision> = Promise.resolve(initialRevision);

      const firstStarted = Promise.withResolvers<void>();
      const releaseFirst = Promise.withResolvers<void>();
      let callNumber = 0;

      const bundler = {
        getRevisionByGraphId: () => graphIdRegistry,
        async updateGraph(revision: typeof initialRevision, _reset: boolean) {
          callNumber += 1;
          if (callNumber === 1) {
            firstStarted.resolve();
            await releaseFirst.promise;
            revisionsById.delete(revision.id);
            const rev2 = { ...revision, id: 'rev-2' };
            revisionsById.set(rev2.id, Promise.resolve(rev2));
            graphIdRegistry = Promise.resolve(rev2);
            return { revision: rev2, delta: { modified: new Map([['a.js', {}]]) } };
          }
          if (secondDeltaKind === 'modified') {
            revisionsById.delete(revision.id);
            const rev3 = { ...revision, id: 'rev-3' };
            revisionsById.set(rev3.id, Promise.resolve(rev3));
            return { revision: rev3, delta: { modified: new Map([['b.js', {}]]) } };
          }
          return { revision, delta: { modified: new Map() } };
        },
      };
      serializeMetroGraphUpdates(bundler);

      const requestA = bundler.updateGraph(initialRevision, false);
      await firstStarted.promise;
      const requestB = bundler.updateGraph(initialRevision, false);

      // Release A, then immediately register a pending replacement graph under the same graphId
      // before queued B runs
      releaseFirst.resolve();
      await requestA;
      graphIdRegistry = neverSettlingReplacement;

      const resultB = await requestB;
      if (secondDeltaKind === 'empty') {
        expect(resultB.revision.id).toBe('rev-2');
        expect(revisionsById.has('rev-2')).toBe(true);
        expect([...revisionsById.keys()]).toEqual(['rev-2']);
      } else {
        expect(resultB.revision.id).toBe('rev-3');
        expect(revisionsById.has('rev-3')).toBe(true);
        expect([...revisionsById.keys()]).toEqual(['rev-3']);
      }
    }
  );

  it('notifies error listeners before releasing the queue and supports unsubscribing', async () => {
    const events: string[] = [];
    const gate = Promise.withResolvers<void>();
    let failFirst = true;

    const graph = createTestGraph();
    const revision = { graphId: 'g-err', graph };
    const bundler = {
      async updateGraph(rev: typeof revision, _reset: boolean) {
        if (failFirst) {
          failFirst = false;
          await gate.promise;
          throw new Error('update failed');
        }
        events.push('second-started');
        return { revision: rev };
      },
    };
    serializeMetroGraphUpdates(bundler);

    const unsubscribe = onMetroGraphUpdateError(bundler, (graphId, failedGraph) => {
      expect(graphId).toBe('g-err');
      expect(failedGraph).toBe(graph);
      events.push('listener-called');
    });

    const first = bundler.updateGraph(revision, false);
    const second = bundler.updateGraph(revision, false);
    gate.resolve();

    await expect(first).rejects.toThrow('update failed');
    await second;
    expect(events).toEqual(['listener-called', 'second-started']);

    unsubscribe();
    failFirst = true;
    await expect(bundler.updateGraph(revision, false)).rejects.toThrow('update failed');
    expect(events).toEqual(['listener-called', 'second-started']);
  });

  it('allows updates on different graph objects to run concurrently', async () => {
    const graphAGate = Promise.withResolvers<void>();
    const graphAStarted = Promise.withResolvers<void>();
    const graphA = createTestGraph();
    const graphB = createTestGraph();
    let graphBCompleted = false;

    const bundler = {
      async updateGraph(revision: { graphId: string; graph: ReadOnlyGraph }, _reset: boolean) {
        if (revision.graph === graphA) {
          graphAStarted.resolve();
          await graphAGate.promise;
        } else {
          graphBCompleted = true;
        }
        return { revision };
      },
    };
    serializeMetroGraphUpdates(bundler);

    const requestA = bundler.updateGraph({ graphId: 'g-a', graph: graphA }, false);
    await graphAStarted.promise;

    await bundler.updateGraph({ graphId: 'g-b', graph: graphB }, false);
    expect(graphBCompleted).toBe(true);

    graphAGate.resolve();
    await requestA;
  });
});

function createTestGraph(): ReadOnlyGraph {
  return {
    entryPoints: new Set(),
    transformOptions: {} as ReadOnlyGraph['transformOptions'],
    dependencies: new Map(),
  };
}
