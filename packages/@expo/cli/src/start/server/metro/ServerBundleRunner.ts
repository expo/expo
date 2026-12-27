/**
 * Copyright © 2026 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { StatusError } from 'expo-server';
import { ImmutableRequest } from 'expo-server/private';
import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import process from 'node:process';
import { inspect, types } from 'node:util';
import { SHARE_ENV, Worker } from 'node:worker_threads';

import { SilentError } from '../../../utils/errors';
import { logServerConsoleCall, type ConsoleMethod } from '../serverLogLikeMetro';
import { IS_METRO_BUNDLE_ERROR_SYMBOL, logMetroError } from './metroErrorInterface';

export interface ServerBundleWorkerData {
  projectRoot: string;
  globalPrefix: string;
  requireCycleIgnorePatterns?: readonly RegExp[];
  consoleColors: boolean;
}

export interface ServerBundleInput {
  filename: string;
  src: string;
  sourceMap?: string;
  revisionOrder?: number;
}

export interface SerializedScope {
  origin?: string | null;
  environment?: string | null;
  requestHeaders: [string, string][];
}

export interface SerializedRequest {
  url: string;
  method: string;
  headers: [string, string][];
  immutable: boolean;
  hasBody: boolean;
  aborted: boolean;
}

export interface SerializedResponse {
  status: number;
  statusText: string;
  headers: [string, string][];
  streamId?: number;
}

export interface SerializedError {
  raw?: unknown;
  name?: string;
  message?: string;
  stack?: string;
  isStatusError?: boolean;
  status?: number;
  body?: string;
  code?: string;
}

export type HeaderUpdate =
  | { type: 'headers'; entries: [string, string][] }
  | { type: 'record'; record: Record<string, string | string[]> }
  | { type: 'callback'; callbackId: number };

export interface ScopeEffects {
  headerUpdates: HeaderUpdate[];
  deferredGroupId?: number;
}

export type EvalResult =
  | { kind: 'render'; exportFunctions: string[] }
  | { kind: 'loader'; hasLoader: boolean }
  | {
      kind: 'route';
      isNull: boolean;
      exportFunctions: string[];
      unstable_settings?: unknown;
    };

export type InvokeResult =
  | { kind: 'metadata'; metadataId: number | null }
  | { kind: 'string'; text: string }
  | { kind: 'stream'; streamId: number }
  | { kind: 'response'; response: SerializedResponse; thrown?: boolean }
  | { kind: 'json'; json: string }
  | { kind: 'void' }
  | { kind: 'non-response' };

export type ParentToWorkerMessage =
  | {
      type: 'eval';
      id: number;
      filename: string;
      src: string;
      sourceMap?: string;
      kind: 'render' | 'loader' | 'route';
    }
  | {
      type: 'invoke';
      id: number;
      filename: string;
      kind: 'resolveMetadata' | 'getStreamingContent' | 'loader' | 'route';
      exportName?: string;
      scope?: SerializedScope;
      request?: SerializedRequest;
      route?: { file: string; page: string; generated?: boolean };
      params?: Record<string, string | string[]>;
      location?: string;
      renderOptions?: {
        loader?: { data?: unknown; key?: string };
        metadataId?: number;
        metadata?: unknown;
        assets?: unknown;
        output?: 'static' | 'server';
        hydrate?: boolean;
      };
    }
  | { type: 'release-metadata'; metadataId: number }
  | {
      type: 'run-header-callback';
      id: number;
      callbackId: number;
      entries: [string, string][];
    }
  | { type: 'drop-header-callback'; callbackId: number }
  | { type: 'run-deferred'; groupId: number }
  | { type: 'drop-deferred'; groupId: number }
  | { type: 'abort'; id: number }
  | { type: 'stream-pull'; streamId: number }
  | { type: 'stream-cancel'; streamId: number; reason?: string }
  | { type: 'req-body-chunk'; streamId: number; chunk: unknown }
  | { type: 'req-body-end'; streamId: number }
  | { type: 'req-body-error'; streamId: number; message: string };

export type WorkerToParentMessage =
  | { type: 'eval-result'; id: number; result: EvalResult }
  | { type: 'invoke-result'; id: number; result: InvokeResult; scopeEffects?: ScopeEffects }
  | { type: 'header-callback-result'; id: number; entries: [string, string][] }
  | { type: 'error'; id: number; error: SerializedError }
  | { type: 'console'; level: ConsoleMethod; args: unknown[]; stack?: string }
  | { type: 'task-start'; taskId: number; invokeId: number }
  | { type: 'task-end'; taskId: number }
  | { type: 'deferred-done'; groupId: number }
  | { type: 'stream-chunk'; streamId: number; chunk: unknown }
  | { type: 'stream-end'; streamId: number }
  | { type: 'stream-canceled'; streamId: number }
  | { type: 'stream-error'; streamId: number; error: SerializedError }
  | { type: 'req-body-pull'; streamId: number }
  | { type: 'req-body-cancel'; streamId: number; reason?: string };

interface ExpoServerScope {
  origin?: string | null;
  environment?: string | null;
  requestHeaders?: Headers;
  waitUntil?(promise: Promise<unknown>): void;
  deferTask?(fn: () => Promise<unknown> | void): void;
  setResponseHeaders?(
    updateHeaders:
      | Headers
      | Record<string, string | string[]>
      | ((headers: Headers) => Headers | void | Promise<Headers | void>)
  ): void;
}

interface CachedBundle {
  input: ServerBundleInput;
  evalPromise: Promise<EvalResult>;
}

interface PendingRpc {
  resolve: (value: any) => void;
  reject: (error: unknown) => void;
}

interface OutputStreamEntry {
  controller: ReadableStreamDefaultController<any> | null;
  canceled: boolean;
  cancel: (reason?: string) => void;
  finish: () => void;
}

interface RequestBodyEntry {
  getReader: () => ReadableStreamDefaultReader<Uint8Array> | null;
  reader: ReadableStreamDefaultReader<Uint8Array> | null;
  done: boolean;
  holds: number;
  ended: boolean;
  finish: () => void;
  release: () => void;
}

interface WorkerMetadataHandle {
  session: WorkerSession;
  metadataId: number;
  released: boolean;
  consume: () => void;
  release: () => void;
}

interface WorkerSession {
  id: number;
  worker: Worker;
  bundles: Map<string, CachedBundle>;
  pendingRpcs: Map<number, PendingRpc>;
  outputStreams: Map<number, OutputStreamEntry>;
  requestBodies: Map<number, RequestBodyEntry>;
  metadataHandles: Map<number, WorkerMetadataHandle>;
  activeTasks: Map<number, () => void>;
  pendingDeferred: Map<number, () => void>;
  activeCount: number;
  retired: boolean;
  terminating: boolean;
  terminatePromise: Promise<number> | null;
}

interface ServerRequestCleanupContext {
  cleanups: Set<() => void>;
  ended: boolean;
}

const WORKER_METADATA_HANDLE = Symbol('expo.serverWorkerMetadata');

const requestCleanupStorage = new AsyncLocalStorage<ServerRequestCleanupContext>();

function registerRequestCleanup(
  context: ServerRequestCleanupContext | undefined,
  cleanup: () => void
): void {
  if (!context) {
    return;
  }
  if (context.ended) {
    cleanup();
    return;
  }
  context.cleanups.add(cleanup);
}

/**
 * Tracks per-request cleanup callbacks so every resource a request holds in a worker (streams,
 * request bodies, metadata handles, header callbacks, and deferred tasks) is released when the
 * HTTP response finishes.
 */
export async function runWithServerRequestCleanup<T>(fn: () => Promise<T>): Promise<T> {
  const context: ServerRequestCleanupContext = {
    cleanups: new Set(),
    ended: false,
  };
  try {
    return await requestCleanupStorage.run(context, fn);
  } finally {
    context.ended = true;
    for (const cleanup of [...context.cleanups]) {
      cleanup();
    }
    context.cleanups.clear();
  }
}

export interface ServerBundleRunnerStats {
  activeWorkerId: number | null;
  retiringWorkerCount: number;
  totalWorkersCreated: number;
}

export interface ServerBundleRunnerOptions {
  projectRoot: string;
  globalPrefix?: string;
  requireCycleIgnorePatterns?: readonly RegExp[];
  createWorker?: (workerData: ServerBundleWorkerData) => Worker;
}

/**
 * Runs development Node server bundles (SSR renderer, route loaders, API routes, and middleware)
 * inside a replaceable worker thread.
 *
 * Unchanged bundles reuse their evaluated module in the active worker. When any bundle changes,
 * the active worker rotates to a fresh isolate while the retired worker drains its in-flight
 * requests, streams, and background tasks, then terminates to release all retained memory,
 * parsed source maps, and idle keep-alive sockets.
 */
export class ServerBundleRunner {
  private readonly projectRoot: string;
  private readonly globalPrefix: string;
  private readonly requireCycleIgnorePatterns?: readonly RegExp[];
  private readonly createWorker?: (workerData: ServerBundleWorkerData) => Worker;

  private activeSession: WorkerSession | null = null;
  private readonly retiringSessions = new Set<WorkerSession>();
  private readonly latestByFile = new Map<string, ServerBundleInput>();
  private nextWorkerId = 1;
  private nextRpcId = 1;
  private closed = false;

  constructor(options: ServerBundleRunnerOptions) {
    this.projectRoot = options.projectRoot;
    this.globalPrefix = options.globalPrefix ?? '';
    this.requireCycleIgnorePatterns = options.requireCycleIgnorePatterns;
    this.createWorker = options.createWorker;
  }

  getStats(): ServerBundleRunnerStats {
    return {
      activeWorkerId: this.activeSession?.id ?? null,
      retiringWorkerCount: this.retiringSessions.size,
      totalWorkersCreated: this.nextWorkerId - 1,
    };
  }

  /** Retire the current worker so future requests start from a fresh environment (e.g. after `.env` reload). */
  invalidateAll(): void {
    if (this.activeSession) {
      this.retireSession(this.activeSession);
    }
  }

  /** Terminate the active worker and all retiring workers immediately. */
  async close(): Promise<void> {
    this.closed = true;
    this.latestByFile.clear();
    const sessions: WorkerSession[] = [];
    if (this.activeSession) {
      sessions.push(this.activeSession);
      this.activeSession = null;
    }
    for (const session of this.retiringSessions) {
      sessions.push(session);
    }
    this.retiringSessions.clear();
    await Promise.all(sessions.map((session) => this.terminateSession(session)));
  }

  async loadRenderModule(input: ServerBundleInput): Promise<Record<string, any>> {
    const { session, evalResult } = await this.ensureBundle(input, 'render');
    if (evalResult.kind !== 'render') {
      throw new Error('Unexpected worker eval result for render module.');
    }

    const proxy: Record<string, any> = {};

    if (evalResult.exportFunctions.includes('resolveMetadata')) {
      proxy.resolveMetadata = this.wrapMetroError(async (options: any) => {
        const { session: targetSession, result } = await this.invoke({
          session,
          bundle: { input, kind: 'render' },
          filename: input.filename,
          kind: 'resolveMetadata',
          request: options?.request,
          route: options?.route,
          params: options?.params,
        });
        if (result.kind !== 'metadata') {
          throw new Error('Unexpected worker result for resolveMetadata.');
        }
        if (result.metadataId == null) {
          return null;
        }
        const handle = targetSession.metadataHandles.get(result.metadataId);
        if (!handle) {
          throw new Error('Resolved metadata handle was already released.');
        }
        return { [WORKER_METADATA_HANDLE]: handle };
      });
    }

    if (evalResult.exportFunctions.includes('getStreamingContent')) {
      proxy.getStreamingContent = this.wrapMetroError(async (location: URL, options: any = {}) => {
        const metadataHandle = getMetadataHandle(options?.metadata);
        if (metadataHandle) {
          if (metadataHandle.released) {
            throw new Error('Resolved metadata handle was already released.');
          }
          // Hand off the metadata ref to keep its worker alive until `invoke` acquires its own ref
          metadataHandle.consume();
        }

        let invokedInWorker = false;
        try {
          const { session: targetSession, result } = await this.invoke({
            session: metadataHandle ? metadataHandle.session : session,
            bundle: metadataHandle ? undefined : { input, kind: 'render' },
            filename: input.filename,
            kind: 'getStreamingContent',
            request: options?.request,
            route: options?.route,
            params: options?.params,
            location: location instanceof URL ? location.href : String(location),
            renderOptions: {
              loader: options?.loader,
              ...(metadataHandle
                ? { metadataId: metadataHandle.metadataId }
                : options?.metadata !== undefined
                  ? { metadata: options.metadata }
                  : {}),
              assets: options?.assets,
              output: options?.output,
              hydrate: options?.hydrate,
            },
          });
          invokedInWorker = true;

          if (result.kind === 'string') {
            return result.text;
          }
          if (result.kind === 'stream') {
            return this.createOutputStream(targetSession, result.streamId);
          }
          throw new Error('Unexpected worker result for getStreamingContent.');
        } finally {
          if (metadataHandle) {
            if (!invokedInWorker && !metadataHandle.session.terminating) {
              metadataHandle.session.worker.postMessage({
                type: 'release-metadata',
                metadataId: metadataHandle.metadataId,
              } satisfies ParentToWorkerMessage);
            }
            this.releaseRef(metadataHandle.session);
          }
        }
      });
    }

    return proxy;
  }

  async loadLoaderModule(
    input: ServerBundleInput
  ): Promise<{ loader?: (...args: any[]) => Promise<any> }> {
    const { session, evalResult } = await this.ensureBundle(input, 'loader');
    if (evalResult.kind !== 'loader') {
      throw new Error('Unexpected worker eval result for loader module.');
    }

    if (!evalResult.hasLoader) {
      return {};
    }

    return {
      loader: this.wrapMetroError(
        async (request: any, params: Record<string, string | string[]>) => {
          const { session: targetSession, result } = await this.invoke({
            session,
            bundle: { input, kind: 'loader' },
            filename: input.filename,
            kind: 'loader',
            request,
            params: params ?? {},
          });

          if (result.kind === 'response') {
            return this.deserializeResponse(targetSession, result.response);
          }
          if (result.kind === 'json') {
            return JSON.parse(result.json);
          }
          return undefined;
        }
      ),
    };
  }

  async loadRouteModule(input: ServerBundleInput): Promise<Record<string, any> | null> {
    const { session, evalResult } = await this.ensureBundle(input, 'route');
    if (evalResult.kind !== 'route') {
      throw new Error('Unexpected worker eval result for route module.');
    }
    if (evalResult.isNull) {
      return null;
    }

    const proxy: Record<string, any> = {};
    if (evalResult.unstable_settings !== undefined) {
      proxy.unstable_settings = evalResult.unstable_settings;
    }

    for (const exportName of evalResult.exportFunctions) {
      proxy[exportName] = async (request: any, params?: Record<string, string | string[]>) => {
        const { session: targetSession, result } = await this.invoke({
          session,
          bundle: { input, kind: 'route' },
          filename: input.filename,
          kind: 'route',
          exportName,
          request,
          params,
        });

        if (result.kind === 'void') {
          return undefined;
        }
        if (result.kind === 'response') {
          return this.deserializeResponse(targetSession, result.response);
        }
        return {};
      };
    }

    return proxy;
  }

  private wrapMetroError<TArgs extends any[], TReturn>(
    fn: (...args: TArgs) => Promise<TReturn>
  ): (...args: TArgs) => Promise<TReturn> {
    return async (...args: TArgs): Promise<TReturn> => {
      try {
        return await fn(...args);
      } catch (e: any) {
        if (e instanceof Response) {
          throw e;
        }
        await logMetroError(this.projectRoot, { error: e });
        if (e?.[IS_METRO_BUNDLE_ERROR_SYMBOL]) {
          throw e;
        }
        if (e != null && typeof e === 'object' && !isError(e)) {
          throw e;
        }
        throw new SilentError(isError(e) || typeof e === 'string' ? e : String(e));
      }
    };
  }

  private async ensureBundle(
    input: ServerBundleInput,
    kind: 'render' | 'loader' | 'route'
  ): Promise<{ session: WorkerSession; evalResult: EvalResult }> {
    if (this.closed) {
      throw new Error('ServerBundleRunner has been closed.');
    }

    const latest = this.latestByFile.get(input.filename);
    const effectiveInput =
      latest &&
      input.revisionOrder != null &&
      latest.revisionOrder != null &&
      input.revisionOrder < latest.revisionOrder
        ? latest
        : input;
    if (effectiveInput.revisionOrder != null) {
      this.latestByFile.set(effectiveInput.filename, effectiveInput);
    }

    let session = this.activeSession;
    if (!session || session.terminating) {
      session = this.createSession();
    }

    const existing = session.bundles.get(effectiveInput.filename);
    if (existing) {
      if (
        existing.input.src === effectiveInput.src &&
        existing.input.sourceMap === effectiveInput.sourceMap
      ) {
        existing.input = effectiveInput;
        return { session, evalResult: await existing.evalPromise };
      }
      // Rotate to a fresh worker isolate so the old one drains and terminates
      this.retireSession(session);
      session = this.createSession();
    }

    const evalPromise = this.evalInSession(session, effectiveInput, kind);
    session.bundles.set(effectiveInput.filename, {
      input: effectiveInput,
      evalPromise,
    });

    try {
      const evalResult = await evalPromise;
      return { session, evalResult };
    } catch (e) {
      if (session.bundles.get(effectiveInput.filename)?.evalPromise === evalPromise) {
        session.bundles.delete(effectiveInput.filename);
      }
      this.retireSession(session);
      throw e;
    }
  }

  private async sendRpc<T>(
    session: WorkerSession,
    id: number,
    message: ParentToWorkerMessage
  ): Promise<T> {
    const { promise, resolve, reject } = Promise.withResolvers<T>();
    session.pendingRpcs.set(id, { resolve, reject });
    try {
      session.worker.postMessage(message);
      return await promise;
    } finally {
      session.pendingRpcs.delete(id);
    }
  }

  private async evalInSession(
    session: WorkerSession,
    input: ServerBundleInput,
    kind: 'render' | 'loader' | 'route'
  ): Promise<EvalResult> {
    const id = this.nextRpcId++;
    this.acquireRef(session);
    try {
      return await this.sendRpc<EvalResult>(session, id, {
        type: 'eval',
        id,
        filename: input.filename,
        src: input.src,
        sourceMap: input.sourceMap,
        kind,
      });
    } finally {
      this.releaseRef(session);
    }
  }

  private async invoke(params: {
    session: WorkerSession;
    bundle?: { input: ServerBundleInput; kind: 'render' | 'loader' | 'route' };
    filename: string;
    kind: 'resolveMetadata' | 'getStreamingContent' | 'loader' | 'route';
    exportName?: string;
    request?: Request | ImmutableRequest;
    route?: { file: string; page: string; generated?: boolean };
    params?: Record<string, string | string[]>;
    location?: string;
    renderOptions?: Extract<ParentToWorkerMessage, { type: 'invoke' }>['renderOptions'];
  }): Promise<{ session: WorkerSession; result: InvokeResult }> {
    let session = params.session;
    while (session.terminating) {
      if (!params.bundle) {
        throw new Error('Server bundle worker was terminated before invocation.');
      }
      const ensured = await this.ensureBundle(params.bundle.input, params.bundle.kind);
      session = ensured.session;
    }

    const id = this.nextRpcId++;
    const mainScope = getCurrentExpoServerScope();
    const requestContext = requestCleanupStorage.getStore();
    const serializedScope = serializeScope(mainScope);
    const { serialized: serializedRequest, cleanupAfterInvoke } = this.prepareRequest(
      session,
      id,
      params.request,
      requestContext
    );

    this.acquireRef(session);
    try {
      const payload = await this.sendRpc<{ result: InvokeResult; scopeEffects?: ScopeEffects }>(
        session,
        id,
        {
          type: 'invoke',
          id,
          filename: params.filename,
          kind: params.kind,
          exportName: params.exportName,
          scope: serializedScope,
          request: serializedRequest,
          route: params.route,
          params: params.params,
          location: params.location,
          renderOptions: params.renderOptions,
        }
      );

      if (!session.terminating) {
        this.applyScopeEffects(session, id, mainScope, requestContext, payload.scopeEffects);
        if (payload.result.kind === 'stream') {
          this.registerOutputStream(session, payload.result.streamId, requestContext);
        } else if (payload.result.kind === 'response' && payload.result.response.streamId != null) {
          this.registerOutputStream(session, payload.result.response.streamId, requestContext);
        } else if (payload.result.kind === 'metadata' && payload.result.metadataId != null) {
          this.registerMetadataHandle(session, payload.result.metadataId, requestContext);
        }
      }

      if (payload.result.kind === 'response' && payload.result.thrown) {
        throw this.deserializeResponse(session, payload.result.response);
      }

      return { session, result: payload.result };
    } finally {
      cleanupAfterInvoke();
      this.releaseRef(session);
    }
  }

  private prepareRequest(
    session: WorkerSession,
    invokeId: number,
    request: Request | ImmutableRequest | undefined,
    requestContext: ServerRequestCleanupContext | undefined
  ): { serialized: SerializedRequest | undefined; cleanupAfterInvoke: () => void } {
    if (!request) {
      return { serialized: undefined, cleanupAfterInvoke: () => {} };
    }

    const isImmutable = request instanceof ImmutableRequest;
    const method = request.method;
    const hasBody =
      method !== 'GET' && method !== 'HEAD' && (isImmutable || (request as Request).body != null);

    let bodyEntry: RequestBodyEntry | undefined;
    if (hasBody) {
      const finish = (): void => {
        if (!bodyEntry || bodyEntry.done) {
          return;
        }
        bodyEntry.done = true;
        session.requestBodies.delete(invokeId);
        requestContext?.cleanups.delete(onRequestEnd);
      };
      const release = (): void => {
        if (!bodyEntry || bodyEntry.done) {
          return;
        }
        const activeReader = bodyEntry.reader;
        finish();
        if (activeReader) {
          void activeReader.cancel().catch(() => {});
          if (!session.terminating) {
            session.worker.postMessage({
              type: 'req-body-error',
              streamId: invokeId,
              message: 'Request body was closed before reading completed.',
            } satisfies ParentToWorkerMessage);
          }
        }
      };
      const onRequestEnd = (): void => {
        if (!bodyEntry || bodyEntry.done) {
          return;
        }
        bodyEntry.ended = true;
        if (bodyEntry.holds === 0) {
          release();
        }
      };
      bodyEntry = {
        getReader: () => {
          const source = isImmutable ? request.clone() : (request as Request);
          return source.body ? (source.body as ReadableStream<Uint8Array>).getReader() : null;
        },
        reader: null,
        done: false,
        holds: 0,
        ended: false,
        finish,
        release,
      };
      session.requestBodies.set(invokeId, bodyEntry);
      registerRequestCleanup(requestContext, onRequestEnd);
    }

    const signal = request.signal;
    const onAbort = (): void => {
      if (!session.terminating) {
        session.worker.postMessage({
          type: 'abort',
          id: invokeId,
        } satisfies ParentToWorkerMessage);
      }
    };
    if (signal && !signal.aborted) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanupAfterInvoke = (): void => {
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
      // Drop unread body entries when called outside `runWithServerRequestCleanup` and no task holds them
      if (!requestContext && bodyEntry && !bodyEntry.reader) {
        bodyEntry.ended = true;
        if (bodyEntry.holds === 0) {
          bodyEntry.release();
        }
      }
    };

    return {
      serialized: {
        url: request.url,
        method,
        headers: [...request.headers.entries()],
        immutable: isImmutable,
        hasBody,
        aborted: !!signal?.aborted,
      },
      cleanupAfterInvoke,
    };
  }

  private holdRequestBody(session: WorkerSession, invokeId: number): () => void {
    const entry = session.requestBodies.get(invokeId);
    if (!entry || entry.done) {
      return () => {};
    }
    entry.holds++;
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      entry.holds--;
      if (entry.holds === 0 && entry.ended) {
        entry.release();
      }
    };
  }

  private registerMetadataHandle(
    session: WorkerSession,
    metadataId: number,
    requestContext: ServerRequestCleanupContext | undefined
  ): void {
    this.acquireRef(session);
    const handle: WorkerMetadataHandle = {
      session,
      metadataId,
      released: false,
      consume: () => {
        if (handle.released) {
          return;
        }
        handle.released = true;
        session.metadataHandles.delete(metadataId);
        requestContext?.cleanups.delete(handle.release);
      },
      release: () => {
        if (handle.released) {
          return;
        }
        handle.released = true;
        session.metadataHandles.delete(metadataId);
        requestContext?.cleanups.delete(handle.release);
        if (!session.terminating) {
          session.worker.postMessage({
            type: 'release-metadata',
            metadataId,
          } satisfies ParentToWorkerMessage);
        }
        this.releaseRef(session);
      },
    };
    session.metadataHandles.set(metadataId, handle);
    registerRequestCleanup(requestContext, handle.release);
  }

  private registerOutputStream(
    session: WorkerSession,
    streamId: number,
    requestContext: ServerRequestCleanupContext | undefined
  ): void {
    this.acquireRef(session);
    let finished = false;
    const finish = (): void => {
      if (finished) {
        return;
      }
      finished = true;
      requestContext?.cleanups.delete(cleanup);
      session.outputStreams.delete(streamId);
      this.releaseRef(session);
    };
    const entry: OutputStreamEntry = {
      controller: null,
      canceled: false,
      finish,
      cancel: (reason?: string) => {
        if (finished || entry.canceled) {
          return;
        }
        entry.canceled = true;
        entry.controller = null;
        requestContext?.cleanups.delete(cleanup);
        if (session.terminating) {
          finish();
          return;
        }
        // Hold the worker reference until the worker acknowledges abort dispatch
        session.worker.postMessage({
          type: 'stream-cancel',
          streamId,
          reason,
        } satisfies ParentToWorkerMessage);
      },
    };
    const cleanup = (): void => {
      if (entry.controller) {
        try {
          entry.controller.close();
        } catch {}
      }
      entry.cancel();
    };
    session.outputStreams.set(streamId, entry);
    registerRequestCleanup(requestContext, cleanup);
  }

  private createOutputStream(session: WorkerSession, streamId: number): ReadableStream<Uint8Array> {
    return new ReadableStream<any>({
      start: (controller) => {
        const entry = session.outputStreams.get(streamId);
        if (!entry || entry.canceled || session.terminating) {
          controller.error(new Error('Server bundle worker terminated before stream started.'));
          return;
        }
        entry.controller = controller;
      },
      pull: () => {
        const entry = session.outputStreams.get(streamId);
        if (entry && !entry.canceled && !session.terminating) {
          session.worker.postMessage({
            type: 'stream-pull',
            streamId,
          } satisfies ParentToWorkerMessage);
        }
      },
      cancel: (reason) => {
        const entry = session.outputStreams.get(streamId);
        entry?.cancel(
          reason instanceof Error ? reason.message : reason != null ? String(reason) : undefined
        );
      },
    }) as ReadableStream<Uint8Array>;
  }

  private deserializeResponse(session: WorkerSession, serialized: SerializedResponse): Response {
    if (serialized.status === 0) {
      return Response.error();
    }
    const body =
      serialized.streamId != null ? this.createOutputStream(session, serialized.streamId) : null;
    return new Response(body, {
      status: serialized.status,
      statusText: serialized.statusText,
      headers: new Headers(serialized.headers),
    });
  }

  private runHeaderCallback(
    session: WorkerSession,
    callbackId: number,
    entries: [string, string][]
  ): Promise<[string, string][]> {
    if (session.terminating) {
      return Promise.reject(
        new Error('Server bundle worker was terminated before running response header callback.')
      );
    }
    const id = this.nextRpcId++;
    return this.sendRpc<[string, string][]>(session, id, {
      type: 'run-header-callback',
      id,
      callbackId,
      entries,
    });
  }

  private applyScopeEffects(
    session: WorkerSession,
    invokeId: number,
    mainScope: ExpoServerScope | undefined,
    requestContext: ServerRequestCleanupContext | undefined,
    effects: ScopeEffects | undefined
  ): void {
    if (!effects) {
      return;
    }

    for (const update of effects.headerUpdates) {
      if (!mainScope?.setResponseHeaders) {
        if (update.type === 'callback' && !session.terminating) {
          session.worker.postMessage({
            type: 'drop-header-callback',
            callbackId: update.callbackId,
          } satisfies ParentToWorkerMessage);
        }
        continue;
      }

      if (update.type === 'record') {
        mainScope.setResponseHeaders(update.record);
      } else if (update.type === 'headers') {
        mainScope.setResponseHeaders(new Headers(update.entries));
      } else if (update.type === 'callback') {
        const callbackId = update.callbackId;
        this.acquireRef(session);
        let settled = false;
        const finishCallback = (): void => {
          if (settled) {
            return;
          }
          settled = true;
          requestContext?.cleanups.delete(dropIfUnused);
          this.releaseRef(session);
        };
        const dropIfUnused = (): void => {
          if (settled) {
            return;
          }
          if (!session.terminating) {
            session.worker.postMessage({
              type: 'drop-header-callback',
              callbackId,
            } satisfies ParentToWorkerMessage);
          }
          finishCallback();
        };
        registerRequestCleanup(requestContext, dropIfUnused);

        mainScope.setResponseHeaders(async (headers) => {
          if (settled) {
            return;
          }
          requestContext?.cleanups.delete(dropIfUnused);
          try {
            const updatedEntries = await this.runHeaderCallback(session, callbackId, [
              ...headers.entries(),
            ]);
            for (const key of [...headers.keys()]) {
              headers.delete(key);
            }
            for (const [key, value] of updatedEntries) {
              headers.append(key, value);
            }
          } finally {
            finishCallback();
          }
        });
      }
    }

    const groupId = effects.deferredGroupId;
    if (groupId != null && mainScope?.deferTask) {
      this.acquireRef(session);
      const unholdBody = this.holdRequestBody(session, invokeId);
      let settled = false;
      const finishGroup = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        session.pendingDeferred.delete(groupId);
        unholdBody();
        this.releaseRef(session);
      };
      session.pendingDeferred.set(groupId, finishGroup);

      let triggered = false;
      const dropIfUnused = (): void => {
        if (triggered || settled) {
          return;
        }
        triggered = true;
        if (!session.terminating) {
          session.worker.postMessage({
            type: 'drop-deferred',
            groupId,
          } satisfies ParentToWorkerMessage);
        }
        finishGroup();
      };
      registerRequestCleanup(requestContext, dropIfUnused);

      mainScope.deferTask(() => {
        if (triggered || settled) {
          return;
        }
        triggered = true;
        requestContext?.cleanups.delete(dropIfUnused);
        if (session.terminating) {
          finishGroup();
          return;
        }
        session.worker.postMessage({
          type: 'run-deferred',
          groupId,
        } satisfies ParentToWorkerMessage);
      });
    }
  }

  private createSession(): WorkerSession {
    const workerData: ServerBundleWorkerData = {
      projectRoot: this.projectRoot,
      globalPrefix: this.globalPrefix,
      requireCycleIgnorePatterns: this.requireCycleIgnorePatterns,
      consoleColors: process.stdout.hasColors?.() ?? Boolean(process.stdout.isTTY),
    };
    const worker = this.createWorker
      ? this.createWorker(workerData)
      : new Worker(path.join(__dirname, 'serverBundleWorker.js'), {
          workerData,
          env: SHARE_ENV,
        });

    const session: WorkerSession = {
      id: this.nextWorkerId++,
      worker,
      bundles: new Map(),
      pendingRpcs: new Map(),
      outputStreams: new Map(),
      requestBodies: new Map(),
      metadataHandles: new Map(),
      activeTasks: new Map(),
      pendingDeferred: new Map(),
      activeCount: 0,
      retired: false,
      terminating: false,
      terminatePromise: null,
    };

    worker.on('message', (message: WorkerToParentMessage) => {
      this.handleWorkerMessage(session, message);
    });
    worker.on('error', (error: unknown) => {
      const workerError =
        isError(error) || (typeof error === 'object' && error !== null)
          ? error
          : new Error(String(error));
      void logMetroError(this.projectRoot, { error: workerError });
      this.handleWorkerExit(
        session,
        isError(workerError) ? workerError : new Error(inspect(workerError, { colors: false }))
      );
    });
    worker.on('exit', (code: number) => {
      const error = session.terminating
        ? new SilentError('Server bundle worker terminated.')
        : new Error(`Server bundle worker exited unexpectedly with code ${code}.`);
      this.handleWorkerExit(session, error);
    });
    // Unref after installing listeners because the first `message` listener refs the worker port
    worker.unref();

    this.activeSession = session;
    return session;
  }

  private handleWorkerMessage(session: WorkerSession, message: WorkerToParentMessage): void {
    switch (message.type) {
      case 'eval-result': {
        session.pendingRpcs.get(message.id)?.resolve(message.result);
        break;
      }
      case 'invoke-result': {
        session.pendingRpcs
          .get(message.id)
          ?.resolve({ result: message.result, scopeEffects: message.scopeEffects });
        break;
      }
      case 'header-callback-result': {
        session.pendingRpcs.get(message.id)?.resolve(message.entries);
        break;
      }
      case 'error': {
        session.pendingRpcs.get(message.id)?.reject(deserializeError(message.error));
        break;
      }
      case 'console': {
        logServerConsoleCall(this.projectRoot, message.level, message.args, message.stack);
        break;
      }
      case 'task-start': {
        session.activeTasks.set(message.taskId, this.holdRequestBody(session, message.invokeId));
        this.acquireRef(session);
        break;
      }
      case 'task-end': {
        const unholdBody = session.activeTasks.get(message.taskId);
        if (session.activeTasks.delete(message.taskId)) {
          unholdBody?.();
          this.releaseRef(session);
        }
        break;
      }
      case 'deferred-done': {
        session.pendingDeferred.get(message.groupId)?.();
        break;
      }
      case 'stream-chunk': {
        const entry = session.outputStreams.get(message.streamId);
        if (entry?.controller && !entry.canceled) {
          try {
            entry.controller.enqueue(message.chunk);
          } catch {
            entry.cancel();
          }
        }
        break;
      }
      case 'stream-end': {
        const entry = session.outputStreams.get(message.streamId);
        if (entry) {
          if (entry.controller) {
            try {
              entry.controller.close();
            } catch {}
          }
          entry.finish();
        }
        break;
      }
      case 'stream-canceled': {
        session.outputStreams.get(message.streamId)?.finish();
        break;
      }
      case 'stream-error': {
        const entry = session.outputStreams.get(message.streamId);
        if (entry) {
          if (entry.controller) {
            try {
              entry.controller.error(deserializeError(message.error));
            } catch {}
          }
          entry.finish();
        }
        break;
      }
      case 'req-body-pull': {
        void this.handleRequestBodyPull(session, message.streamId);
        break;
      }
      case 'req-body-cancel': {
        this.handleRequestBodyCancel(session, message.streamId, message.reason);
        break;
      }
    }
  }

  private async handleRequestBodyPull(session: WorkerSession, streamId: number): Promise<void> {
    const entry = session.requestBodies.get(streamId);
    if (!entry || entry.done) {
      if (!session.terminating) {
        session.worker.postMessage({
          type: 'req-body-error',
          streamId,
          message: 'Request body is no longer available.',
        } satisfies ParentToWorkerMessage);
      }
      return;
    }
    if (session.terminating) {
      return;
    }
    try {
      if (!entry.reader) {
        entry.reader = entry.getReader();
        if (!entry.reader) {
          entry.finish();
          session.worker.postMessage({
            type: 'req-body-end',
            streamId,
          } satisfies ParentToWorkerMessage);
          return;
        }
      }
      const { done, value } = await entry.reader.read();
      if (entry.done || session.terminating) {
        return;
      }
      if (done) {
        entry.reader.releaseLock();
        entry.finish();
        session.worker.postMessage({
          type: 'req-body-end',
          streamId,
        } satisfies ParentToWorkerMessage);
      } else {
        session.worker.postMessage({
          type: 'req-body-chunk',
          streamId,
          chunk: value,
        } satisfies ParentToWorkerMessage);
      }
    } catch (e) {
      entry.finish();
      if (!session.terminating) {
        session.worker.postMessage({
          type: 'req-body-error',
          streamId,
          message: e instanceof Error ? e.message : String(e),
        } satisfies ParentToWorkerMessage);
      }
    }
  }

  private handleRequestBodyCancel(session: WorkerSession, streamId: number, reason?: string): void {
    const entry = session.requestBodies.get(streamId);
    if (!entry) {
      return;
    }
    entry.finish();
    if (entry.reader) {
      void entry.reader.cancel(reason).catch(() => {});
    }
  }

  private handleWorkerExit(session: WorkerSession, error: Error): void {
    session.terminating = true;
    session.retired = true;
    if (this.activeSession === session) {
      this.activeSession = null;
    }
    this.retiringSessions.delete(session);

    for (const pending of [...session.pendingRpcs.values()]) {
      pending.reject(error);
    }
    session.pendingRpcs.clear();
    for (const entry of [...session.outputStreams.values()]) {
      if (entry.controller) {
        try {
          entry.controller.error(error);
        } catch {}
      }
      entry.finish();
    }
    for (const entry of [...session.requestBodies.values()]) {
      entry.finish();
      if (entry.reader) {
        void entry.reader.cancel(error.message).catch(() => {});
      }
    }
    for (const handle of [...session.metadataHandles.values()]) {
      handle.consume();
    }
    for (const unholdBody of session.activeTasks.values()) {
      unholdBody();
    }
    session.activeTasks.clear();
    for (const finish of [...session.pendingDeferred.values()]) {
      finish();
    }
    session.pendingDeferred.clear();
    session.activeCount = 0;
  }

  private acquireRef(session: WorkerSession): void {
    if (session.terminating) {
      return;
    }
    session.activeCount++;
    if (session.activeCount === 1) {
      session.worker.ref();
    }
  }

  private releaseRef(session: WorkerSession): void {
    if (session.activeCount > 0) {
      session.activeCount--;
    }
    if (session.activeCount === 0 && !session.terminating) {
      if (session.retired) {
        void this.terminateSession(session);
      } else {
        session.worker.unref();
      }
    }
  }

  private retireSession(session: WorkerSession): void {
    if (session.retired) {
      return;
    }
    session.retired = true;
    if (this.activeSession === session) {
      this.activeSession = null;
    }
    this.retiringSessions.add(session);
    if (session.activeCount === 0) {
      void this.terminateSession(session);
    }
  }

  private terminateSession(session: WorkerSession): Promise<number> {
    if (session.terminatePromise) {
      return session.terminatePromise;
    }
    session.terminating = true;
    session.retired = true;
    if (this.activeSession === session) {
      this.activeSession = null;
    }
    this.retiringSessions.delete(session);
    session.terminatePromise = session.worker.terminate();
    return session.terminatePromise;
  }
}

function isError(value: unknown): value is Error {
  return value instanceof Error || types.isNativeError(value);
}

function getCurrentExpoServerScope(): ExpoServerScope | undefined {
  const scopeSymbol = Symbol.for('expoServerRuntime');
  const shared = (globalThis as Record<symbol, { current?: { getStore?: () => ExpoServerScope } }>)[
    scopeSymbol
  ];
  return shared?.current?.getStore?.();
}

function serializeScope(scope: ExpoServerScope | undefined): SerializedScope | undefined {
  if (!scope) {
    return undefined;
  }
  return {
    origin: scope.origin,
    environment: scope.environment,
    requestHeaders: scope.requestHeaders ? [...scope.requestHeaders.entries()] : [],
  };
}

function getMetadataHandle(metadata: unknown): WorkerMetadataHandle | null {
  if (metadata && typeof metadata === 'object' && WORKER_METADATA_HANDLE in metadata) {
    return (metadata as Record<symbol, WorkerMetadataHandle>)[WORKER_METADATA_HANDLE] ?? null;
  }
  return null;
}

function deserializeError(serialized: SerializedError): unknown {
  // The worker sets `name` only for values that are `instanceof Error`
  if (serialized.name === undefined) {
    return serialized.raw;
  }
  let error: any;
  if (serialized.isStatusError) {
    error = new StatusError(serialized.status, serialized.body);
  } else {
    // Structured clone turns errors that only inherit from `Error.prototype` into plain objects
    error = isError(serialized.raw) ? serialized.raw : new Error(serialized.message);
  }
  if (error !== serialized.raw) {
    if (
      !serialized.isStatusError &&
      !isError(serialized.raw) &&
      serialized.raw != null &&
      typeof serialized.raw === 'object'
    ) {
      Object.assign(error, serialized.raw);
    }
    error.message = serialized.message ?? '';
    if (serialized.raw != null && typeof serialized.raw === 'object' && 'cause' in serialized.raw) {
      error.cause = (serialized.raw as { cause: unknown }).cause;
    }
  }
  if (error.name !== serialized.name) {
    error.name = serialized.name;
  }
  if (serialized.stack !== undefined) {
    error.stack = serialized.stack;
  }
  if (serialized.status !== undefined) {
    error.status = serialized.status;
  }
  if (serialized.body !== undefined) {
    error.body = serialized.body;
  }
  if (serialized.code !== undefined) {
    error.code = serialized.code;
  }
  return error;
}
