import connect from 'connect';
import { createRequestHandler } from 'expo-server/adapter/http';
import { once } from 'node:events';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';

import { Log } from '../../../../log';
import {
  assertDevServerActive,
  createDevServerShutdownBoundary,
  DevServerClosedError,
  isDevServerShutdownError,
  isDevServerShuttingDown,
} from '../devServerShutdown';
import { getErrorOverlayHtmlAsync, logMetroError } from '../metroErrorInterface';

// Jest runs `afterEach` after a test timeout, whereas a timed-out test never reaches `finally`
const openServers = new Set<http.Server>();
const openSockets = new Set<net.Socket>();

afterEach(async () => {
  for (const socket of openSockets) {
    socket.destroy();
  }
  openSockets.clear();
  await Promise.all(
    [...openServers].map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        })
    )
  );
  openServers.clear();
});

describe(createDevServerShutdownBoundary, () => {
  it('suppresses late writer ERR_HTTP_HEADERS_SENT, aborts request.signal, and silences naive catch blocks on real connect + http close', async () => {
    const logSpy = jest.spyOn(Log, 'log').mockImplementation(() => {});
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const unhandledRejections: unknown[] = [];
    const onUnhandledRejection = (reason: unknown): void => {
      unhandledRejections.push(reason);
    };
    process.on('unhandledRejection', onUnhandledRejection);

    const shutdownController = new AbortController();
    const boundary = createDevServerShutdownBoundary(shutdownController.signal);
    const app = connect();
    app.use(boundary.middleware);

    const assetEntered = Promise.withResolvers<void>();
    const releaseAsset = Promise.withResolvers<void>();
    let assetWriteError: unknown = null;

    // 1. Simulates Metro's _processSingleAssetRequest or FaviconMiddleware calling setHeader after close
    app.use('/asset', (_req, res) => {
      assetEntered.resolve();
      void releaseAsset.promise.then(() => {
        try {
          res.setHeader('Content-Type', 'text/plain');
          res.end('asset-body');
        } catch (e) {
          assetWriteError = e;
        }
      });
    });

    const routeEntered = Promise.withResolvers<void>();
    const releaseRoute = Promise.withResolvers<void>();
    let capturedRequestSignal: AbortSignal | null = null;
    let shuttingDownInNaiveCatch = false;
    let overlayHtmlInNaiveCatch: string | null = null;

    // 2. Simulates a naive route handler that catches any error, wraps it WITHOUT cause,
    //    logs via logMetroError + getErrorOverlayHtmlAsync, and returns a 500 Response
    const expoHandler = createRequestHandler(
      { build: '', isDevelopment: true },
      {
        async getRoutesManifest() {
          return {
            htmlRoutes: [
              { file: 'index.tsx', page: '/index', namedRegex: /^\/naive$/, routeKeys: {} },
            ],
            apiRoutes: [],
            notFoundRoutes: [],
            redirects: [],
            rewrites: [],
          };
        },
        async getHtml(request) {
          capturedRequestSignal = request.signal;
          try {
            routeEntered.resolve();
            await releaseRoute.promise;
            throw new Error('simulated shutdown disposal');
          } catch {
            shuttingDownInNaiveCatch = isDevServerShuttingDown();
            const replaced = new Error('unrelated error without cause');
            await logMetroError('/app', { error: replaced });
            overlayHtmlInNaiveCatch = await getErrorOverlayHtmlAsync({
              projectRoot: '/app',
              routerRoot: 'app',
              error: replaced,
            });
            return new Response('should never be sent', { status: 500 });
          }
        },
        async getApiRoute() {
          return null;
        },
        async getMiddleware() {
          return { default: () => undefined };
        },
        async getLoaderData() {
          return new Response(null, { status: 404 });
        },
      }
    );
    app.use('/naive', (req, res, next) => {
      req.url = '/naive';
      void expoHandler(req, res, next);
    });

    const errorEntered = Promise.withResolvers<void>();
    const releaseError = Promise.withResolvers<void>();
    const outerNext = jest.fn();

    // 3. Simulates a middleware forwarding a plain error (no cause) to Connect's error stack on close
    app.use('/throw', (_req, _res, next) => {
      errorEntered.resolve();
      void releaseError.promise.then(() => {
        next(new Error('plain error without cause'));
      });
    });
    app.use(boundary.errorMiddleware);
    app.use((err: unknown, _req: any, _res: any, _next: any) => {
      outerNext(err);
    });

    const server = http.createServer(app);
    openServers.add(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;

    // Use raw TCP sockets so prior `nock` tests in the same Jest worker cannot intercept `http.get`
    const sendGet = (pathname: string): Promise<{ received: string }> =>
      new Promise((resolve) => {
        let received = '';
        const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
          socket.write(`GET ${pathname} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`);
        });
        openSockets.add(socket);
        socket.on('data', (chunk) => {
          received += chunk.toString('utf8');
        });
        socket.on('error', () => {});
        socket.once('close', () => {
          openSockets.delete(socket);
          resolve({ received });
        });
      });

    try {
      const assetReq = sendGet('/asset');
      const naiveReq = sendGet('/naive');
      const throwReq = sendGet('/throw');
      await Promise.all([assetEntered.promise, routeEntered.promise, errorEntered.promise]);

      // Close exactly as MetroBundlerDevServer + runServer-fork.ts do
      shutdownController.abort();
      const closeDone = new Promise<void>((resolve) => server.close(() => resolve()));
      server.closeAllConnections();

      releaseAsset.resolve();
      releaseRoute.resolve();
      releaseError.resolve();

      const [assetResult, naiveResult, throwResult] = await Promise.all([
        assetReq,
        naiveReq,
        throwReq,
      ]);
      await closeDone;
      // Flush microtasks so late promise continuations settle before assertions
      await new Promise((resolve) => setImmediate(resolve));

      expect(assetResult.received).toBe('');
      expect(naiveResult.received).toBe('');
      expect(throwResult.received).toBe('');
      expect(assetWriteError).toBeNull();
      expect(capturedRequestSignal!.aborted).toBe(true);
      expect(shuttingDownInNaiveCatch).toBe(true);
      expect(overlayHtmlInNaiveCatch).toBe('');
      expect(outerNext).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
      expect(consoleErrorSpy).not.toHaveBeenCalled();
      expect(unhandledRejections).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandledRejection);
      logSpy.mockRestore();
      consoleErrorSpy.mockRestore();
    }
  });

  it('destroys post-close requests without invoking downstream middleware and forwards live errors', () => {
    const shutdownController = new AbortController();
    const boundary = createDevServerShutdownBoundary(shutdownController.signal);
    const liveError = new Error('live error');
    const liveNext = jest.fn();

    // Live error and user-land AbortError pass through without being treated as server shutdown
    expect(isDevServerShutdownError(new DOMException('aborted', 'AbortError'))).toBe(false);
    expect(() => assertDevServerActive(shutdownController.signal)).not.toThrow();
    boundary.errorMiddleware(
      liveError,
      {} as any,
      { writableEnded: false, destroyed: false } as any,
      liveNext
    );
    expect(liveNext).toHaveBeenCalledWith(liveError);

    // After abort, assertDevServerActive throws DevServerClosedError and middleware destroys late requests
    shutdownController.abort();
    expect(() => assertDevServerActive(shutdownController.signal)).toThrow(DevServerClosedError);
    expect(isDevServerShutdownError(new DevServerClosedError())).toBe(true);
    const lateNext = jest.fn();
    const lateRes = { writableEnded: false, destroyed: false, destroy: jest.fn() };
    boundary.middleware({} as any, lateRes as any, lateNext);
    expect(lateRes.destroy).toHaveBeenCalledTimes(1);
    expect(lateNext).not.toHaveBeenCalled();
  });
});
