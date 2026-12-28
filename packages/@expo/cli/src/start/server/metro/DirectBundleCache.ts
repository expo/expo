/**
 * Copyright © 2026 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ReadOnlyGraph } from '@expo/metro/metro/DeltaBundler';
import type { RevisionId } from '@expo/metro/metro/IncrementalBundler';
import type { GraphId } from '@expo/metro/metro/lib/getGraphId';

import { onMetroGraphUpdateError, type GraphUpdateBundler } from './serializeMetroGraphUpdates';

const DEFAULT_MAX_GRAPHS = 64;
const DEFAULT_MAX_OUTPUTS_PER_GRAPH = 8;
const MAX_EXTERNAL_MUTATION_RETRIES = 2;

export class DirectBundleCacheDisposedError extends Error {
  constructor() {
    super('DirectBundleCache has been disposed.');
    this.name = 'DirectBundleCacheDisposedError';
  }
}

export interface FileWatcherLike {
  addListener(event: 'change', listener: () => void): unknown;
  removeListener(event: 'change', listener: () => void): unknown;
}

export interface DirectBundleCacheRevision {
  readonly id: RevisionId;
  readonly graph?: ReadOnlyGraph;
}

export interface DirectBundleCacheBuildParams<
  TRevision extends DirectBundleCacheRevision,
  TResult,
> {
  graphId: GraphId;
  serializerKey: string;
  /**
   * Cache and coalesce serialized outputs when true (default). When false, still serializes turns
   * per `graphId` without reusing, coalescing, or storing outputs (for `modulesOnly` or custom
   * `getSourceUrl`).
   */
  cacheOutput?: boolean;
  /**
   * Re-initialize whenever files change instead of checking revision IDs. Used for React Server
   * Components while Metro's incremental graph update is bypassed there; unchanged requests still
   * reuse a known fresh registered graph rather than allocating a new one.
   */
  reinitializeOnChange?: boolean;
  /** Read the latest authoritative revision currently registered in Metro for this graphId. */
  getCurrentRevision: () => Promise<TRevision | null | undefined>;
  /** Initialize or incrementally update Metro's graph for this graphId. */
  updateGraph: () => Promise<{ revision: TRevision; delta?: unknown }>;
  /** Serialize the selected revision into the final bundle result. */
  serialize: (revision: TRevision, delta?: unknown) => Promise<TResult>;
}

interface SerializedSlot<TResult> {
  checkedAtGeneration: number;
  result: TResult;
}

interface ActiveTurn<TResult> {
  cacheOutput: boolean;
  serializerKey: string;
  startedAtGeneration: number;
  entryVersion: number;
  promise: Promise<TResult>;
  rejectOnDispose: (error: DirectBundleCacheDisposedError) => void;
}

interface GraphCacheEntry<TResult> {
  version: number;
  revisionId: RevisionId | null;
  outputs: Map<string, SerializedSlot<TResult>>;
  activeTurn: ActiveTurn<TResult> | null;
}

interface TurnContext {
  cacheOutput: boolean;
  startGeneration: number;
  startEntryVersion: number;
}

/**
 * Coordinates per-graph Metro updates and caches serialized development bundle outputs keyed by
 * `(graphId, serializerKey)`.
 *
 * Cached outputs are served in O(1) while Metro's file watcher generation is unchanged, and
 * overlapping requests for the same `(graphId, serializerKey)` at the same generation coalesce
 * onto a single build turn. Any watched file change or environment invalidation advances the
 * generation so every serializer slot revalidates once on its next request, regardless of whether
 * the active serializer is stock or customized. If an external Metro caller mutates the graph
 * during async serialization, serialization retries up to `MAX_EXTERNAL_MUTATION_RETRIES` times
 * and drops the cache entry if mutations continue.
 */
export class DirectBundleCache<TResult> {
  private readonly maxGraphs: number;
  private readonly graphs = new Map<GraphId, GraphCacheEntry<TResult>>();
  private readonly freshGraphGenerations = new WeakMap<ReadOnlyGraph, number>();
  private fileChangeGeneration = 0;
  private hasWatcher = false;
  private detachWatcher: (() => void) | null = null;
  private detachBundlerErrorListener: (() => void) | null = null;
  private disposed = false;

  constructor(options: { maxGraphs?: number } = {}) {
    this.maxGraphs = options.maxGraphs ?? DEFAULT_MAX_GRAPHS;
  }

  /** Subscribe to Metro's file watcher so unchanged requests take the O(1) cache path. */
  attachWatcher(watcher: FileWatcherLike): void {
    if (this.disposed) {
      return;
    }
    this.detachWatcher?.();
    const onChange = (): void => {
      this.fileChangeGeneration += 1;
    };
    watcher.addListener('change', onChange);
    this.hasWatcher = true;
    this.detachWatcher = (): void => {
      watcher.removeListener('change', onChange);
    };
  }

  /** Invalidate cached output for a graph whenever any caller's `updateGraph()` fails on it. */
  attachBundler(bundler: GraphUpdateBundler): void {
    if (this.disposed) {
      return;
    }
    this.detachBundlerErrorListener?.();
    this.detachBundlerErrorListener = onMetroGraphUpdateError(bundler, (graphId, graph) => {
      this.invalidateGraph(graphId, graph);
    });
  }

  /** Invalidate one graph without advancing global generation or invalidating unrelated graphs. */
  invalidateGraph(graphId: GraphId, graph?: ReadOnlyGraph): void {
    if (graph) {
      this.freshGraphGenerations.delete(graph);
    }
    const entry = this.graphs.get(graphId);
    if (!entry) {
      return;
    }
    entry.version += 1;
    this.resetEntry(entry);
    if (!entry.activeTurn) {
      this.graphs.delete(graphId);
    }
  }

  /** Invalidate all cached serialized bundles without detaching the file watcher. */
  invalidateAll(): void {
    this.fileChangeGeneration += 1;
    for (const [graphId, entry] of this.graphs) {
      entry.version += 1;
      this.resetEntry(entry);
      if (!entry.activeTurn) {
        this.graphs.delete(graphId);
      }
    }
  }

  /** Permanently detach listeners, drop cached outputs, and reject any pending or future work. */
  dispose(): void {
    this.disposed = true;
    this.detachWatcher?.();
    this.detachWatcher = null;
    this.detachBundlerErrorListener?.();
    this.detachBundlerErrorListener = null;
    this.hasWatcher = false;
    const disposedError = new DirectBundleCacheDisposedError();
    for (const entry of this.graphs.values()) {
      entry.activeTurn?.rejectOnDispose(disposedError);
    }
    this.invalidateAll();
  }

  /** Return a cached serialized bundle when unchanged, or coordinate one fresh update and build. */
  async getOrBuild<TRevision extends DirectBundleCacheRevision>(
    params: DirectBundleCacheBuildParams<TRevision, TResult>
  ): Promise<TResult> {
    const cacheOutput = params.cacheOutput ?? true;

    while (true) {
      this.assertNotDisposed();

      const entry = this.getOrCreateEntry(params.graphId);

      // Return immediately when the watcher confirms no file changed since this slot was built
      if (cacheOutput && this.hasWatcher && entry.revisionId != null) {
        const slot = this.getOutputSlot(entry, params.serializerKey);
        if (slot && slot.checkedAtGeneration === this.fileChangeGeneration) {
          return slot.result;
        }
      }

      if (entry.activeTurn) {
        if (this.canCoalesceTurn(entry, params.serializerKey, cacheOutput)) {
          return await entry.activeTurn.promise;
        }
        // Wait for the running turn to finish so Metro never mutates the graph during serialization
        await entry.activeTurn.promise.catch(() => {});
        continue;
      }

      const context: TurnContext = {
        cacheOutput,
        startGeneration: this.fileChangeGeneration,
        startEntryVersion: entry.version,
      };
      const {
        promise: turnPromise,
        resolve: resolveTurn,
        reject: rejectTurn,
      } = Promise.withResolvers<TResult>();
      // Prevent unhandled rejections if callers detach on dispose() before the underlying build settles
      turnPromise.catch(() => {});
      const turn: ActiveTurn<TResult> = {
        cacheOutput,
        serializerKey: params.serializerKey,
        startedAtGeneration: context.startGeneration,
        entryVersion: context.startEntryVersion,
        promise: turnPromise,
        rejectOnDispose: rejectTurn,
      };
      entry.activeTurn = turn;
      this.runTurn(entry, params, context).then(resolveTurn, rejectTurn);

      try {
        return await turnPromise;
      } finally {
        if (entry.activeTurn === turn) {
          entry.activeTurn = null;
        }
        if (
          !entry.activeTurn &&
          entry.outputs.size === 0 &&
          this.graphs.get(params.graphId) === entry
        ) {
          this.graphs.delete(params.graphId);
        }
        this.evictIfNeeded();
      }
    }
  }

  private canCoalesceTurn(
    entry: GraphCacheEntry<TResult>,
    serializerKey: string,
    cacheOutput: boolean
  ): boolean {
    const turn = entry.activeTurn;
    return (
      turn != null &&
      cacheOutput &&
      turn.cacheOutput &&
      turn.serializerKey === serializerKey &&
      turn.startedAtGeneration === this.fileChangeGeneration &&
      turn.entryVersion === entry.version
    );
  }

  private async runTurn<TRevision extends DirectBundleCacheRevision>(
    entry: GraphCacheEntry<TResult>,
    params: DirectBundleCacheBuildParams<TRevision, TResult>,
    context: TurnContext
  ): Promise<TResult> {
    try {
      const { revision, delta } = await this.resolveGraphRevision(entry, params, context);

      if (!context.cacheOutput || !this.isCurrentTurn(entry, context)) {
        const result = await params.serialize(revision, delta);
        this.assertNotDisposed();
        return result;
      }

      this.syncEntryRevision(entry, revision.id);
      return await this.serializeWithRetries(entry, params, context, revision, delta);
    } catch (e) {
      if (this.disposed) {
        throw e instanceof DirectBundleCacheDisposedError
          ? e
          : new DirectBundleCacheDisposedError();
      }
      if (this.isCurrentTurn(entry, context)) {
        // Drop cached outputs on failure so subsequent requests keep surfacing the error until fixed
        this.resetEntry(entry);
      }
      throw e;
    }
  }

  private async resolveGraphRevision<TRevision extends DirectBundleCacheRevision>(
    entry: GraphCacheEntry<TResult>,
    params: DirectBundleCacheBuildParams<TRevision, TResult>,
    context: TurnContext
  ): Promise<{ revision: TRevision; delta?: unknown }> {
    // For forced-initialization paths (RSC), reuse an already-registered graph when no file or
    // environment change occurred since it was built, even when output caching is disabled or the
    // serialized output was evicted by the LRU limit
    if (params.reinitializeOnChange && this.hasWatcher) {
      const currentRevision = await params.getCurrentRevision();
      this.assertNotDisposed();
      if (
        currentRevision?.graph &&
        this.freshGraphGenerations.get(currentRevision.graph) === this.fileChangeGeneration
      ) {
        return { revision: currentRevision };
      }
    }

    const updated = await params.updateGraph();
    this.assertNotDisposed();

    if (params.reinitializeOnChange) {
      if (this.hasWatcher && updated.revision.graph) {
        const registeredRevision = await params.getCurrentRevision();
        this.assertNotDisposed();
        if (
          this.isCurrentTurn(entry, context) &&
          registeredRevision?.id === updated.revision.id &&
          registeredRevision.graph === updated.revision.graph
        ) {
          this.freshGraphGenerations.set(updated.revision.graph, context.startGeneration);
        }
      }
      // Serialize the freshly initialized graph directly so a stale concurrent update cannot swap it
      return updated;
    }

    // Re-read Metro's authoritative revision because an external caller can consume the delta and
    // leave updateGraph() returning the previous revision wrapper
    const currentRevision = context.cacheOutput ? await params.getCurrentRevision() : undefined;
    this.assertNotDisposed();
    return {
      revision: currentRevision ?? updated.revision,
      delta: updated.delta,
    };
  }

  private async serializeWithRetries<TRevision extends DirectBundleCacheRevision>(
    entry: GraphCacheEntry<TResult>,
    params: DirectBundleCacheBuildParams<TRevision, TResult>,
    context: TurnContext,
    initialRevision: TRevision,
    initialDelta: unknown
  ): Promise<TResult> {
    let revision = initialRevision;
    let retries = 0;

    while (true) {
      const result = await params.serialize(revision, retries === 0 ? initialDelta : undefined);
      this.assertNotDisposed();
      if (!this.isCurrentTurn(entry, context)) {
        return result;
      }

      const postSerializeRevision = await params.getCurrentRevision();
      this.assertNotDisposed();
      if (!this.isCurrentTurn(entry, context)) {
        return result;
      }

      if (params.reinitializeOnChange) {
        // Decline to cache if another caller replaced the registry entry while this fresh graph built
        if (postSerializeRevision?.id !== revision.id) {
          this.resetEntry(entry);
          return result;
        }
      } else if (postSerializeRevision && postSerializeRevision.id !== revision.id) {
        // Retry up to the bound when an external caller mutated the graph during async serialization
        if (retries < MAX_EXTERNAL_MUTATION_RETRIES) {
          retries += 1;
          revision = postSerializeRevision;
          this.syncEntryRevision(entry, revision.id);
          continue;
        }
        this.resetEntry(entry);
        return result;
      }

      // Record the generation captured before updateGraph() so edits arriving mid-build stay pending
      this.setOutputSlot(entry, params.serializerKey, {
        checkedAtGeneration: context.startGeneration,
        result,
      });
      return result;
    }
  }

  private isCurrentTurn(entry: GraphCacheEntry<TResult>, context: TurnContext): boolean {
    return !this.disposed && entry.version === context.startEntryVersion;
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new DirectBundleCacheDisposedError();
    }
  }

  private syncEntryRevision(entry: GraphCacheEntry<TResult>, revisionId: RevisionId): void {
    if (entry.revisionId !== revisionId) {
      entry.outputs.clear();
      entry.revisionId = revisionId;
    }
  }

  private resetEntry(entry: GraphCacheEntry<TResult>): void {
    entry.outputs.clear();
    entry.revisionId = null;
  }

  private getOrCreateEntry(graphId: GraphId): GraphCacheEntry<TResult> {
    let entry = this.graphs.get(graphId);
    if (!entry) {
      entry = {
        version: 0,
        revisionId: null,
        outputs: new Map(),
        activeTurn: null,
      };
      this.graphs.set(graphId, entry);
    } else {
      this.graphs.delete(graphId);
      this.graphs.set(graphId, entry);
    }
    return entry;
  }

  private getOutputSlot(
    entry: GraphCacheEntry<TResult>,
    serializerKey: string
  ): SerializedSlot<TResult> | undefined {
    const slot = entry.outputs.get(serializerKey);
    if (!slot) {
      return undefined;
    }
    entry.outputs.delete(serializerKey);
    entry.outputs.set(serializerKey, slot);
    return slot;
  }

  private setOutputSlot(
    entry: GraphCacheEntry<TResult>,
    serializerKey: string,
    slot: SerializedSlot<TResult>
  ): void {
    entry.outputs.delete(serializerKey);
    entry.outputs.set(serializerKey, slot);
    if (entry.outputs.size > DEFAULT_MAX_OUTPUTS_PER_GRAPH) {
      const oldestKey = entry.outputs.keys().next().value;
      if (oldestKey !== undefined) {
        entry.outputs.delete(oldestKey);
      }
    }
  }

  private evictIfNeeded(): void {
    if (this.graphs.size <= this.maxGraphs) {
      return;
    }
    for (const [graphId, entry] of this.graphs) {
      if (this.graphs.size <= this.maxGraphs) {
        break;
      }
      if (!entry.activeTurn) {
        this.graphs.delete(graphId);
      }
    }
  }
}
