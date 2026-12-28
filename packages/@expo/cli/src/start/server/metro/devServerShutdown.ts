/**
 * Copyright © 2026 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { ServerNext, ServerRequest, ServerResponse } from '../middleware/server.types';
import { DirectBundleCacheDisposedError } from './DirectBundleCache';

const shutdownSignalStorage = new AsyncLocalStorage<AbortSignal>();

export class DevServerClosedError extends Error {
  constructor(options?: ErrorOptions) {
    super('Dev server has been closed.', options);
    this.name = 'DevServerClosedError';
  }
}

export interface DevServerShutdownBoundary {
  /** Binds incoming requests to the start's shutdown signal and destroys requests arriving after close. */
  middleware(req: ServerRequest, res: ServerResponse, next: ServerNext): void;
  /** Swallows shutdown errors reaching the end of the Connect stack and destroys the response. */
  errorMiddleware(error: unknown, req: ServerRequest, res: ServerResponse, next: ServerNext): void;
}

/**
 * Creates a per-start HTTP boundary that binds promise-based downstream middleware work to
 * `AsyncLocalStorage` so error reporters stay silent when the dev server closes, even if
 * intermediate catch blocks wrap or replace the error. Open connections are cut synchronously by
 * `server.closeAllConnections()` in `runServer-fork.ts`.
 */
export function createDevServerShutdownBoundary(signal: AbortSignal): DevServerShutdownBoundary {
  return {
    middleware(_req, res, next): void {
      if (signal.aborted) {
        endResponseForDevServerShutdown(res);
        return;
      }
      runWithDevServerShutdownSignal(signal, () => next());
    },
    errorMiddleware(error, _req, res, next): void {
      if (signal.aborted || isDevServerShutdownError(error)) {
        endResponseForDevServerShutdown(res);
        return;
      }
      next(error as Error);
    },
  };
}

/** Runs `fn` inside an `AsyncLocalStorage` scope bound to the dev server start's shutdown signal. */
export function runWithDevServerShutdownSignal<T>(signal: AbortSignal | undefined, fn: () => T): T {
  if (!signal || shutdownSignalStorage.getStore() === signal) {
    return fn();
  }
  return shutdownSignalStorage.run(signal, fn);
}

/** Throws `DevServerClosedError` when the dev server start's shutdown signal has been aborted. */
export function assertDevServerActive(signal: AbortSignal): void {
  if (signal.aborted) {
    throw signal.reason instanceof DevServerClosedError
      ? signal.reason
      : new DevServerClosedError();
  }
}

/** Returns true when the current async execution belongs to a dev server start that has closed. */
export function isDevServerShuttingDown(): boolean {
  return shutdownSignalStorage.getStore()?.aborted === true;
}

/**
 * Returns true when the current dev server start is shutting down or when `error` (or any error in
 * its `cause` chain) is a `DevServerClosedError` or `DirectBundleCacheDisposedError`.
 */
export function isDevServerShutdownError(error: unknown): boolean {
  if (isDevServerShuttingDown()) {
    return true;
  }
  const visited = new Set<unknown>();
  let current: unknown = error;
  while (current != null && typeof current === 'object' && !visited.has(current)) {
    if (
      current instanceof DevServerClosedError ||
      current instanceof DirectBundleCacheDisposedError
    ) {
      return true;
    }
    visited.add(current);
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Destroys an open response without sending headers so late writers cannot throw ERR_HTTP_HEADERS_SENT. */
export function endResponseForDevServerShutdown(res: ServerResponse): void {
  if (!res.writableEnded && !res.destroyed) {
    res.destroy?.();
  }
}
