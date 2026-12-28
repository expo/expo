/**
 * Copyright © 2026 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { flattenSourceMap } from '@expo/metro-config/build/serializer/sourceMap';
import { evalModule } from '@expo/require-utils';
import { StatusError } from 'expo-server';
import { ImmutableRequest } from 'expo-server/private';
import { createRequestScope } from 'expo-server/runtime/index';
import { AsyncLocalStorage } from 'node:async_hooks';
import Module from 'node:module';
import { formatWithOptions, inspect } from 'node:util';
import { parentPort, workerData } from 'node:worker_threads';

import type { ConsoleMethod } from '../serverLogLikeMetro';
import type {
  HeaderUpdate,
  ParentToWorkerMessage,
  ScopeEffects,
  SerializedError,
  SerializedRequest,
  SerializedResponse,
  ServerBundleWorkerData,
  WorkerToParentMessage,
} from './ServerBundleRunner';

const CONSOLE_METHODS: readonly ConsoleMethod[] = [
  'trace',
  'info',
  'error',
  'warn',
  'log',
  'group',
  'groupCollapsed',
  'groupEnd',
  'debug',
];

type UpdateResponseHeaders =
  | Headers
  | Record<string, string | string[]>
  | ((headers: Headers) => Headers | void | Promise<Headers | void>);

interface WorkerRequestScope {
  origin?: string | null;
  environment?: string | null;
  requestHeaders?: Headers;
  waitUntil(promise: Promise<unknown>): void;
  deferTask(fn: () => Promise<unknown> | void): void;
  setResponseHeaders(updateHeaders: UpdateResponseHeaders): void;
}

interface PendingBodyStream {
  controller: ReadableStreamDefaultController<unknown>;
}

interface WorkerOutputStream {
  reader: ReadableStreamDefaultReader<unknown>;
  abortController?: AbortController;
  runInSnapshot: <T>(fn: () => T) => T;
}

const port = parentPort;
if (!port) {
  throw new Error('serverBundleWorker must be run inside a worker thread.');
}

const config = workerData as ServerBundleWorkerData;
const projectNodeModulePaths = [...Module._nodeModulePaths(config.projectRoot)];
const evaluatedModules = new Map<string, Record<string, any>>();
const metadataStore = new Map<number, unknown>();
const outputStreams = new Map<number, WorkerOutputStream>();
const requestBodyStreams = new Map<number, PendingBodyStream>();
const abortControllers = new Map<number, AbortController>();
const deferredGroups = new Map<
  number,
  { invokeId: number; tasks: (() => Promise<unknown> | void)[] }
>();
const headerCallbacks = new Map<
  number,
  (headers: Headers) => Headers | void | Promise<Headers | void>
>();

let nextMetadataId = 1;
let nextStreamId = 1;
let nextTaskId = 1;
let nextDeferredGroupId = 1;
let nextHeaderCallbackId = 1;

const requestScopeStorage = new AsyncLocalStorage<WorkerRequestScope>();

function postToParent(message: WorkerToParentMessage): void {
  port!.postMessage(message);
}

function setupWorkerRuntime(): void {
  if (config.requireCycleIgnorePatterns) {
    (globalThis as Record<string, unknown>)[`${config.globalPrefix}__requireCycleIgnorePatterns`] =
      config.requireCycleIgnorePatterns;
  }

  // Install `globalThis.origin` and `globalThis.__ExpoImportMetaRegistry` via `expo-server`.
  createRequestScope(requestScopeStorage, () => ({}));
  const scopeSymbol = Symbol.for('expoServerRuntime');
  const sharedScope = globalThis as Record<symbol, { current: unknown } | undefined>;
  sharedScope[scopeSymbol] ??= { current: null };
  sharedScope[scopeSymbol]!.current = requestScopeStorage;

  installConsoleForwarder();
}

function installConsoleForwarder(): void {
  let forwarding = false;
  for (const level of CONSOLE_METHODS) {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]): void => {
      if (forwarding) {
        original(...args);
        return;
      }
      forwarding = true;
      try {
        // Materialize the stack in the worker so source maps resolve before crossing threads
        const stack = new Error().stack;
        const serializedArgs = serializeConsoleArgs(level, args);
        postToParent({ type: 'console', level, args: serializedArgs, stack });
      } catch {
        original(...args);
      } finally {
        forwarding = false;
      }
    };
  }
}

function serializeConsoleArgs(level: ConsoleMethod, args: unknown[]): unknown[] {
  const isReactComponentStack =
    (level === 'error' || level === 'warn') &&
    args.length === 2 &&
    typeof args[1] === 'string' &&
    args[1].trim().startsWith('at ');

  if (
    !isReactComponentStack &&
    args.length > 1 &&
    typeof args[0] === 'string' &&
    args[0].includes('%')
  ) {
    return [formatWithOptions({ colors: config.consoleColors }, ...args)];
  }
  return args.map(serializeConsoleArg);
}

function serializeConsoleArg(arg: unknown): unknown {
  if (
    arg === null ||
    arg === undefined ||
    typeof arg === 'string' ||
    typeof arg === 'number' ||
    typeof arg === 'boolean'
  ) {
    return arg;
  }
  return inspect(arg, { colors: config.consoleColors });
}

function serializeErrorMetadata(error: unknown): SerializedError {
  if (!(error instanceof Error)) {
    return { raw: error };
  }
  // Materialize the source-mapped stack while this worker's source maps are active
  const name =
    typeof error.name === 'string'
      ? error.name
      : error.name === undefined
        ? 'Error'
        : inspect(error.name, { colors: false });
  const message =
    typeof error.message === 'string'
      ? error.message
      : error.message === undefined
        ? ''
        : inspect(error.message, { colors: false });
  const stack = typeof error.stack === 'string' ? error.stack : undefined;
  const record = error as Error & { status?: unknown; body?: unknown; code?: unknown };
  const isStatusError =
    error instanceof StatusError ||
    (error.name === 'StatusError' && typeof record.status === 'number');
  const status = typeof record.status === 'number' ? record.status : undefined;
  const body = typeof record.body === 'string' ? record.body : undefined;
  const code = typeof record.code === 'string' ? record.code : undefined;

  return {
    raw: error,
    name,
    message,
    stack,
    ...(isStatusError ? { isStatusError: true } : {}),
    ...(status !== undefined ? { status } : {}),
    ...(body !== undefined ? { body } : {}),
    ...(code !== undefined ? { code } : {}),
  };
}

function postErrorToParent(
  buildMessage: (error: SerializedError) => WorkerToParentMessage,
  error: unknown
): void {
  const serialized = serializeErrorMetadata(error);
  try {
    postToParent(buildMessage(serialized));
  } catch {
    // Fall back when the thrown value or its `cause` cannot be structured-cloned
    if (error instanceof Error) {
      postToParent(
        buildMessage({
          name: serialized.name,
          message: serialized.message,
          stack: serialized.stack,
          isStatusError: serialized.isStatusError,
          status: serialized.status,
          body: serialized.body,
          code: serialized.code,
        })
      );
    } else {
      postToParent(
        buildMessage({
          raw: inspect(error, { colors: false }),
        })
      );
    }
  }
}

function toFlatSourceMap(sourceMap: string): string {
  const parsed = JSON.parse(sourceMap);
  return 'sections' in parsed ? JSON.stringify(flattenSourceMap(parsed)) : sourceMap;
}

function trackWaitUntil(promise: Promise<unknown>, invokeId: number): void {
  const taskId = nextTaskId++;
  postToParent({ type: 'task-start', taskId, invokeId });
  Promise.resolve(promise)
    .catch((e) => {
      console.error('Unhandled error in server background task:', e);
    })
    .finally(() => {
      postToParent({ type: 'task-end', taskId });
    });
}

function createRequestBodyStream(streamId: number): ReadableStream<Uint8Array> {
  // Set highWaterMark to 0 so constructing a Request does not pull until user code reads or clones it
  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (!requestBodyStreams.has(streamId)) {
          requestBodyStreams.set(streamId, { controller });
        }
        postToParent({ type: 'req-body-pull', streamId });
      },
      cancel(reason) {
        requestBodyStreams.delete(streamId);
        postToParent({
          type: 'req-body-cancel',
          streamId,
          reason:
            reason instanceof Error ? reason.message : reason != null ? String(reason) : undefined,
        });
      },
    },
    { highWaterMark: 0 }
  );
}

function buildRequest(
  invokeId: number,
  serialized: SerializedRequest | undefined
): Request | ImmutableRequest | undefined {
  if (!serialized) {
    return undefined;
  }
  const controller = new AbortController();
  if (serialized.aborted) {
    controller.abort();
  } else {
    abortControllers.set(invokeId, controller);
  }

  const init: RequestInit & { duplex?: 'half' } = {
    method: serialized.method,
    headers: new Headers(serialized.headers),
    signal: controller.signal,
  };

  if (serialized.hasBody) {
    init.body = createRequestBodyStream(invokeId);
    init.duplex = 'half';
  }

  const request = new Request(serialized.url, init);
  return serialized.immutable ? new ImmutableRequest(request) : request;
}

function registerOutputStream(
  stream: ReadableStream<unknown>,
  abortController?: AbortController
): number {
  const streamId = nextStreamId++;
  // Capture the active AsyncLocalStorage scope so subsequent stream pulls keep request context
  const runInSnapshot = AsyncLocalStorage.snapshot() as <T>(fn: () => T) => T;
  outputStreams.set(streamId, {
    reader: stream.getReader(),
    abortController,
    runInSnapshot,
  });
  return streamId;
}

function serializeHeaderUpdate(update: UpdateResponseHeaders): HeaderUpdate | null {
  if (update instanceof Headers) {
    return { type: 'headers', entries: [...update.entries()] };
  }
  if (typeof update === 'function') {
    const callbackId = nextHeaderCallbackId++;
    headerCallbacks.set(callbackId, update);
    return { type: 'callback', callbackId };
  }
  if (update && typeof update === 'object') {
    return { type: 'record', record: { ...update } };
  }
  return null;
}

function serializeResponse(
  response: Response,
  abortController?: AbortController
): SerializedResponse {
  const streamId =
    response.body != null ? registerOutputStream(response.body, abortController) : undefined;
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers.entries()],
    streamId,
  };
}

function handleEval(message: Extract<ParentToWorkerMessage, { type: 'eval' }>): void {
  try {
    let contents = evaluatedModules.get(message.filename);
    if (!contents) {
      contents = evalModule(message.src, message.filename, {
        paths: projectNodeModulePaths,
        cache: false,
        sourceMap: message.sourceMap ? toFlatSourceMap(message.sourceMap) : undefined,
      });
      if (!contents && message.kind !== 'route') {
        throw new Error(
          '[Expo SSR] Module returned undefined, this could be due to a misconfiguration in Metro error handling'
        );
      }
      if (contents) {
        evaluatedModules.set(message.filename, contents);
      }
    }

    if (message.kind === 'loader') {
      postToParent({
        type: 'eval-result',
        id: message.id,
        result: { kind: 'loader', hasLoader: typeof contents?.loader === 'function' },
      });
      return;
    }

    const exportFunctions = contents
      ? Object.keys(contents).filter((key) => typeof contents![key] === 'function')
      : [];

    if (message.kind === 'render') {
      postToParent({
        type: 'eval-result',
        id: message.id,
        result: { kind: 'render', exportFunctions },
      });
      return;
    }

    postToParent({
      type: 'eval-result',
      id: message.id,
      result: {
        kind: 'route',
        isNull: !contents,
        exportFunctions,
        unstable_settings: contents?.unstable_settings,
      },
    });
  } catch (e) {
    postErrorToParent((error) => ({ type: 'error', id: message.id, error }), e);
  }
}

async function handleInvoke(
  message: Extract<ParentToWorkerMessage, { type: 'invoke' }>
): Promise<void> {
  const contents = evaluatedModules.get(message.filename);
  if (!contents) {
    postErrorToParent(
      (error) => ({ type: 'error', id: message.id, error }),
      new Error(`Server module is not loaded in worker: ${message.filename}`)
    );
    return;
  }

  const headerUpdates: UpdateResponseHeaders[] = [];
  const deferredTasks: (() => Promise<unknown> | void)[] = [];

  const runCore = async (): Promise<void> => {
    const request = buildRequest(message.id, message.request);

    if (message.kind === 'resolveMetadata') {
      const fn = contents.resolveMetadata;
      if (typeof fn !== 'function') {
        throw new Error(`Module does not export resolveMetadata: ${message.filename}`);
      }
      const resolved = await fn({
        route: message.route,
        request,
        params: message.params,
      });
      const scopeEffects = finalizeScopeEffects(headerUpdates, deferredTasks, message.id);
      if (resolved == null) {
        postToParent({
          type: 'invoke-result',
          id: message.id,
          result: { kind: 'metadata', metadataId: null },
          scopeEffects,
        });
        return;
      }
      const metadataId = nextMetadataId++;
      metadataStore.set(metadataId, resolved);
      postToParent({
        type: 'invoke-result',
        id: message.id,
        result: { kind: 'metadata', metadataId },
        scopeEffects,
      });
      return;
    }

    if (message.kind === 'getStreamingContent') {
      const fn = contents.getStreamingContent;
      if (typeof fn !== 'function') {
        throw new Error(`Module does not export getStreamingContent: ${message.filename}`);
      }
      const opts = message.renderOptions ?? {};
      let metadata: unknown;
      if (opts.metadataId != null) {
        metadata = metadataStore.get(opts.metadataId);
        metadataStore.delete(opts.metadataId);
      } else if ('metadata' in opts) {
        metadata = opts.metadata;
      }

      const content = await fn(new URL(message.location!), {
        ...(opts.loader ? { loader: opts.loader } : {}),
        ...(metadata !== undefined ? { metadata } : {}),
        ...(request ? { request } : {}),
        route: message.route,
        params: message.params,
        ...(opts.assets !== undefined ? { assets: opts.assets } : {}),
        ...(opts.output !== undefined ? { output: opts.output } : {}),
        ...(opts.hydrate !== undefined ? { hydrate: opts.hydrate } : {}),
      });

      const scopeEffects = finalizeScopeEffects(headerUpdates, deferredTasks, message.id);
      if (typeof content === 'string') {
        postToParent({
          type: 'invoke-result',
          id: message.id,
          result: { kind: 'string', text: content },
          scopeEffects,
        });
      } else {
        const streamId = registerOutputStream(
          content as ReadableStream<unknown>,
          abortControllers.get(message.id)
        );
        postToParent({
          type: 'invoke-result',
          id: message.id,
          result: { kind: 'stream', streamId },
          scopeEffects,
        });
      }
      return;
    }

    if (message.kind === 'loader') {
      const fn = contents.loader;
      if (typeof fn !== 'function') {
        postToParent({
          type: 'invoke-result',
          id: message.id,
          result: { kind: 'void' },
          scopeEffects: finalizeScopeEffects(headerUpdates, deferredTasks, message.id),
        });
        return;
      }
      const result = await fn(request, message.params ?? {});
      if (result instanceof Response) {
        const serialized = serializeResponse(result, abortControllers.get(message.id));
        postToParent({
          type: 'invoke-result',
          id: message.id,
          result: { kind: 'response', response: serialized },
          scopeEffects: finalizeScopeEffects(headerUpdates, deferredTasks, message.id),
        });
      } else {
        // Stringify in the worker so custom `.toJSON()` methods run before crossing threads
        const json = JSON.stringify(result ?? null);
        postToParent({
          type: 'invoke-result',
          id: message.id,
          result: { kind: 'json', json },
          scopeEffects: finalizeScopeEffects(headerUpdates, deferredTasks, message.id),
        });
      }
      return;
    }

    const exportName = message.exportName!;
    const fn = contents[exportName];
    if (typeof fn !== 'function') {
      throw new Error(`Module does not export function "${exportName}": ${message.filename}`);
    }
    const result =
      message.params !== undefined ? await fn(request, message.params) : await fn(request);
    if (result === undefined) {
      postToParent({
        type: 'invoke-result',
        id: message.id,
        result: { kind: 'void' },
        scopeEffects: finalizeScopeEffects(headerUpdates, deferredTasks, message.id),
      });
    } else if (result instanceof Response) {
      const serialized = serializeResponse(result, abortControllers.get(message.id));
      postToParent({
        type: 'invoke-result',
        id: message.id,
        result: { kind: 'response', response: serialized },
        scopeEffects: finalizeScopeEffects(headerUpdates, deferredTasks, message.id),
      });
    } else {
      postToParent({
        type: 'invoke-result',
        id: message.id,
        result: { kind: 'non-response' },
        scopeEffects: finalizeScopeEffects(headerUpdates, deferredTasks, message.id),
      });
    }
  };

  try {
    if (message.scope) {
      const workerScope: WorkerRequestScope = {
        origin: message.scope.origin,
        environment: message.scope.environment,
        requestHeaders: new Headers(message.scope.requestHeaders),
        waitUntil: (promise) => trackWaitUntil(promise, message.id),
        deferTask(fn) {
          deferredTasks.push(fn);
        },
        setResponseHeaders(update) {
          headerUpdates.push(update);
        },
      };
      await requestScopeStorage.run(workerScope, runCore);
    } else {
      await runCore();
    }
  } catch (e) {
    if (e instanceof Response && !e.bodyUsed) {
      try {
        postToParent({
          type: 'invoke-result',
          id: message.id,
          result: {
            kind: 'response',
            response: serializeResponse(e, abortControllers.get(message.id)),
            thrown: true,
          },
          scopeEffects: finalizeScopeEffects(headerUpdates, deferredTasks, message.id),
        });
      } catch (serializeError) {
        postErrorToParent((error) => ({ type: 'error', id: message.id, error }), serializeError);
      }
    } else {
      postErrorToParent((error) => ({ type: 'error', id: message.id, error }), e);
    }
  } finally {
    abortControllers.delete(message.id);
  }
}

function finalizeScopeEffects(
  headerUpdates: UpdateResponseHeaders[],
  deferredTasks: (() => Promise<unknown> | void)[],
  invokeId: number
): ScopeEffects | undefined {
  const serializedUpdates: HeaderUpdate[] = [];
  for (const update of headerUpdates) {
    const serialized = serializeHeaderUpdate(update);
    if (serialized) {
      serializedUpdates.push(serialized);
    }
  }

  let deferredGroupId: number | undefined;
  if (deferredTasks.length > 0) {
    deferredGroupId = nextDeferredGroupId++;
    deferredGroups.set(deferredGroupId, { invokeId, tasks: deferredTasks });
  }

  if (serializedUpdates.length === 0 && deferredGroupId === undefined) {
    return undefined;
  }
  return {
    headerUpdates: serializedUpdates,
    deferredGroupId,
  };
}

async function handleRunHeaderCallback(
  message: Extract<ParentToWorkerMessage, { type: 'run-header-callback' }>
): Promise<void> {
  const callback = headerCallbacks.get(message.callbackId);
  headerCallbacks.delete(message.callbackId);
  if (!callback) {
    postToParent({
      type: 'header-callback-result',
      id: message.id,
      entries: message.entries,
    });
    return;
  }
  try {
    const headers = new Headers(message.entries);
    const returned = await callback(headers);
    if (returned && returned !== headers) {
      for (const [headerName, headerValue] of returned) {
        headers.set(headerName, headerValue);
      }
    }
    postToParent({
      type: 'header-callback-result',
      id: message.id,
      entries: [...headers.entries()],
    });
  } catch (e) {
    postErrorToParent((error) => ({ type: 'error', id: message.id, error }), e);
  }
}

async function handleStreamPull(streamId: number): Promise<void> {
  const entry = outputStreams.get(streamId);
  if (!entry) {
    return;
  }
  const { reader, runInSnapshot } = entry;
  try {
    const { done, value } = await runInSnapshot(() => reader.read());
    if (!outputStreams.has(streamId)) {
      return;
    }
    if (done) {
      outputStreams.delete(streamId);
      reader.releaseLock();
      postToParent({ type: 'stream-end', streamId });
    } else {
      postToParent({ type: 'stream-chunk', streamId, chunk: value });
    }
  } catch (e) {
    outputStreams.delete(streamId);
    try {
      reader.releaseLock();
    } catch {}
    postErrorToParent((error) => ({ type: 'stream-error', streamId, error }), e);
  }
}

function handleStreamCancel(streamId: number, reason?: string): void {
  const entry = outputStreams.get(streamId);
  outputStreams.delete(streamId);
  if (entry) {
    if (entry.abortController && !entry.abortController.signal.aborted) {
      entry.runInSnapshot(() => entry.abortController!.abort());
    }
    void entry.runInSnapshot(() => entry.reader.cancel(reason)).catch(() => {});
  }
  // Acknowledge abort dispatch synchronously without waiting for user cancel handlers to settle
  postToParent({ type: 'stream-canceled', streamId });
}

function handleRunDeferred(groupId: number): void {
  const group = deferredGroups.get(groupId);
  deferredGroups.delete(groupId);
  if (group) {
    for (const task of group.tasks) {
      try {
        const result = task();
        if (result != null) {
          trackWaitUntil(result, group.invokeId);
        }
      } catch (e) {
        console.error('Unhandled error in deferred server task:', e);
      }
    }
  }
  postToParent({ type: 'deferred-done', groupId });
}

setupWorkerRuntime();

port.on('message', (message: ParentToWorkerMessage) => {
  switch (message.type) {
    case 'eval':
      handleEval(message);
      break;
    case 'invoke':
      void handleInvoke(message);
      break;
    case 'release-metadata':
      metadataStore.delete(message.metadataId);
      break;
    case 'run-header-callback':
      void handleRunHeaderCallback(message);
      break;
    case 'drop-header-callback':
      headerCallbacks.delete(message.callbackId);
      break;
    case 'run-deferred':
      handleRunDeferred(message.groupId);
      break;
    case 'drop-deferred':
      deferredGroups.delete(message.groupId);
      break;
    case 'abort': {
      const controller = abortControllers.get(message.id);
      if (controller && !controller.signal.aborted) {
        controller.abort();
      }
      break;
    }
    case 'stream-pull':
      void handleStreamPull(message.streamId);
      break;
    case 'stream-cancel':
      handleStreamCancel(message.streamId, message.reason);
      break;
    case 'req-body-chunk': {
      const pending = requestBodyStreams.get(message.streamId);
      if (pending) {
        pending.controller.enqueue(message.chunk);
      }
      break;
    }
    case 'req-body-end': {
      const pending = requestBodyStreams.get(message.streamId);
      if (pending) {
        requestBodyStreams.delete(message.streamId);
        pending.controller.close();
      }
      break;
    }
    case 'req-body-error': {
      const pending = requestBodyStreams.get(message.streamId);
      if (pending) {
        requestBodyStreams.delete(message.streamId);
        pending.controller.error(new Error(message.message));
      }
      break;
    }
  }
});
