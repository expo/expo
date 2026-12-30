/**
 * Copyright © 2026 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ReadOnlyGraph } from '@expo/metro/metro/DeltaBundler';
import type { GraphId } from '@expo/metro/metro/lib/getGraphId';

export interface GraphUpdateRevision {
  readonly graph: ReadOnlyGraph;
  readonly graphId: GraphId;
}

export interface GraphUpdateBundler<
  TRevision extends GraphUpdateRevision = never,
  TResult = unknown,
> {
  updateGraph(revision: TRevision, reset: boolean): Promise<TResult>;
}

export type GraphUpdateErrorListener = (graphId: GraphId, graph: ReadOnlyGraph) => void;

const graphUpdateErrorListeners = new WeakMap<GraphUpdateBundler, Set<GraphUpdateErrorListener>>();

/**
 * Serialize `IncrementalBundler.updateGraph()` per graph object across direct, HTTP, and HMR
 * callers. Metro's `DeltaCalculator.getDelta()` awaits its active build promise once (`if` rather
 * than `while`), so a third caller can otherwise take empty pending-file sets while a second
 * caller is still transforming or failing on an edit.
 */
export function serializeMetroGraphUpdates<TRevision extends GraphUpdateRevision, TResult>(
  bundler: GraphUpdateBundler<TRevision, TResult>
): void {
  if (graphUpdateErrorListeners.has(bundler)) {
    return;
  }

  const listeners = new Set<GraphUpdateErrorListener>();
  graphUpdateErrorListeners.set(bundler, listeners);

  const queues = new WeakMap<ReadOnlyGraph, Promise<void>>();
  const latestRevisions = new WeakMap<ReadOnlyGraph, TRevision>();
  const originalUpdateGraph = bundler.updateGraph.bind(bundler);

  bundler.updateGraph = async (revision: TRevision, reset: boolean): Promise<TResult> => {
    const graph = revision.graph;
    const previous = queues.get(graph) ?? Promise.resolve();
    const { promise: current, resolve: release } = Promise.withResolvers<void>();
    const tail = previous.then(() => current);
    queues.set(graph, tail);

    await previous;
    try {
      // Carry forward the latest revision produced for this graph object so queued callers never
      // pass an already-deleted revision ID back into Metro's IncrementalBundler.updateGraph() or
      // await a replacement graph registered under the same graphId
      const activeRevision = latestRevisions.get(graph) ?? revision;
      const result = await originalUpdateGraph(activeRevision, reset);
      const updatedRevision = (result as { revision?: TRevision } | null | undefined)?.revision;
      if (updatedRevision && updatedRevision.graph === graph) {
        latestRevisions.set(graph, updatedRevision);
      }
      return result;
    } catch (e) {
      // Notify subscribers before releasing the queue in case the update mutated the graph and
      // then threw before publishing a new revision ID
      for (const listener of listeners) {
        listener(revision.graphId, graph);
      }
      throw e;
    } finally {
      release();
      if (queues.get(graph) === tail) {
        queues.delete(graph);
      }
    }
  };
}

/** Subscribe to failed `updateGraph()` calls on a bundler wrapped with `serializeMetroGraphUpdates`. */
export function onMetroGraphUpdateError(
  bundler: GraphUpdateBundler,
  listener: GraphUpdateErrorListener
): () => void {
  const listeners = graphUpdateErrorListeners.get(bundler);
  if (!listeners) {
    return (): void => {};
  }
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}
