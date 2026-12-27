import { ImmutableRequest } from 'expo-server/private';
import { createRequestScope } from 'expo-server/runtime/index';
import { AsyncLocalStorage } from 'node:async_hooks';
import http from 'node:http';
import type { Socket } from 'node:net';
import path from 'node:path';
import { types } from 'node:util';
import { SHARE_ENV, Worker } from 'node:worker_threads';

import * as serverLogLikeMetro from '../../serverLogLikeMetro';
import {
  runWithServerRequestCleanup,
  ServerBundleRunner,
  type ServerBundleWorkerData,
} from '../ServerBundleRunner';
import * as metroErrorInterface from '../metroErrorInterface';

// Use real fs/os in this suite since worker threads load real files on disk.
jest.unmock('fs');
jest.unmock('os');

const projectRoot = path.resolve(__dirname, '../../../../..');
const tsWorkerPath = path.join(__dirname, '../serverBundleWorker.ts');
const requireUtilsPath = require.resolve('@expo/require-utils');

function createTsWorker(workerData: ServerBundleWorkerData): Worker {
  return new Worker(
    `require(${JSON.stringify(requireUtilsPath)}).loadModuleSync(${JSON.stringify(tsWorkerPath)});`,
    {
      eval: true,
      workerData,
      env: SHARE_ENV,
    }
  );
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 5000,
  description = 'condition'
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

function createKeepAliveServer(): Promise<{
  url: string;
  activeSockets: Set<Socket>;
  holdNextResponse: () => { arrived: Promise<void>; release: () => void };
  close: () => Promise<void>;
}> {
  const activeSockets = new Set<Socket>();
  let hold: { resolveArrived: () => void; waitRelease: Promise<void> } | null = null;

  const server = http.createServer(async (_req, res) => {
    if (hold) {
      const current = hold;
      hold = null;
      current.resolveArrived();
      await current.waitRelease;
    }
    res.writeHead(200, {
      'Content-Type': 'text/plain',
      Connection: 'keep-alive',
    });
    res.end('ok');
  });
  server.keepAliveTimeout = 60_000;
  server.on('connection', (socket) => {
    activeSockets.add(socket);
    socket.once('close', () => {
      activeSockets.delete(socket);
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Expected TCP server address.'));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        activeSockets,
        holdNextResponse() {
          let resolveArrived!: () => void;
          let release!: () => void;
          const arrived = new Promise<void>((r) => {
            resolveArrived = r;
          });
          const waitRelease = new Promise<void>((r) => {
            release = r;
          });
          hold = { resolveArrived, waitRelease };
          return { arrived, release };
        },
        close() {
          for (const socket of activeSockets) {
            socket.destroy();
          }
          return new Promise<void>((done) => server.close(() => done()));
        },
      });
    });
  });
}

function createTestScopeRunner() {
  const store = new AsyncLocalStorage();
  return createRequestScope(store, (request: Request) => ({
    origin: new URL(request.url).origin,
    environment: 'test-env',
    requestHeaders: request.headers,
  }));
}

describe('ServerBundleRunner', () => {
  let runner: ServerBundleRunner;

  beforeEach(() => {
    runner = new ServerBundleRunner({ projectRoot, createWorker: createTsWorker });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await runner.close();
  });

  it('reuses an evaluated bundle across repeated calls without rotating workers', async () => {
    const filename = path.join(projectRoot, 'virtual-reuse+api.js');
    const src = `
      const instanceId = Math.random().toString(36).slice(2);
      let calls = 0;
      exports.GET = async () => Response.json({ instanceId, calls: ++calls });
    `;

    const firstMod = await runner.loadRouteModule({ filename, src, revisionOrder: 1 });
    const first = await (await firstMod!.GET(new Request('http://localhost/reuse'))).json();

    const secondMod = await runner.loadRouteModule({ filename, src, revisionOrder: 1 });
    const second = await (await secondMod!.GET(new Request('http://localhost/reuse'))).json();

    expect(second.instanceId).toBe(first.instanceId);
    expect(second.calls).toBe(2);
    expect(runner.getStats()).toEqual({
      activeWorkerId: 1,
      retiringWorkerCount: 0,
      totalWorkersCreated: 1,
    });
  });

  it('rotates workers across edits and closes old keep-alive sockets and leaked globals', async () => {
    const upstream = await createKeepAliveServer();
    const filename = path.join(projectRoot, 'virtual-keepalive+api.js');

    try {
      const makeBundle = (version: number): string => `
        const http = require('node:http');
        const agent = new http.Agent({ keepAlive: true, keepAliveMsecs: 60000 });
        const prior = globalThis.__retainedVersion ?? null;
        globalThis.__retainedVersion = ${version};
        const timer = setInterval(() => {}, 60000);
        timer.unref();
        exports.GET = async () => {
          await new Promise((resolve, reject) => {
            const req = http.get(${JSON.stringify(upstream.url)}, { agent }, (res) => {
              res.resume();
              res.once('end', resolve);
            });
            req.once('error', reject);
          });
          return Response.json({ version: ${version}, prior });
        };
      `;

      const editCount = 3;
      for (let version = 1; version <= editCount; version++) {
        const mod = await runner.loadRouteModule({
          filename,
          src: makeBundle(version),
          revisionOrder: version,
        });
        const payload = await (await mod!.GET(new Request('http://localhost/keepalive'))).json();
        expect(payload).toEqual({ version, prior: null });
      }

      await waitForCondition(
        () => runner.getStats().retiringWorkerCount === 0 && upstream.activeSockets.size <= 1,
        5000,
        'old workers and their keep-alive sockets to close'
      );

      expect(runner.getStats()).toEqual({
        activeWorkerId: editCount,
        retiringWorkerCount: 0,
        totalWorkersCreated: editCount,
      });
      expect(upstream.activeSockets.size).toBe(1);
    } finally {
      await upstream.close();
    }
  });

  it('drains in-flight requests on the old worker when a newer edit arrives', async () => {
    const upstream = await createKeepAliveServer();
    const filename = path.join(projectRoot, 'virtual-drain+api.js');

    try {
      const makeBundle = (version: string): string => `
        const http = require('node:http');
        exports.GET = async () => {
          const text = await new Promise((resolve, reject) => {
            const req = http.get(${JSON.stringify(upstream.url)}, (res) => {
              let data = '';
              res.on('data', (chunk) => { data += chunk; });
              res.once('end', () => resolve(data));
            });
            req.once('error', reject);
          });
          return Response.json({ version: ${JSON.stringify(version)}, text });
        };
      `;

      const v1Mod = await runner.loadRouteModule({
        filename,
        src: makeBundle('v1'),
        revisionOrder: 1,
      });

      const held = upstream.holdNextResponse();
      const inFlightPromise = v1Mod!.GET(new Request('http://localhost/drain'));
      await held.arrived;

      const v2Mod = await runner.loadRouteModule({
        filename,
        src: makeBundle('v2'),
        revisionOrder: 2,
      });
      const v2Payload = await (await v2Mod!.GET(new Request('http://localhost/drain'))).json();
      expect(v2Payload).toEqual({ version: 'v2', text: 'ok' });
      expect(runner.getStats().retiringWorkerCount).toBe(1);

      held.release();
      const v1Payload = await (await inFlightPromise).json();
      expect(v1Payload).toEqual({ version: 'v1', text: 'ok' });

      await waitForCondition(
        () => runner.getStats().retiringWorkerCount === 0,
        5000,
        'retiring worker to terminate after draining'
      );
    } finally {
      await upstream.close();
    }
  });

  it('does not rotate backwards when a stale revision finishes after a newer one or an undo', async () => {
    const filename = path.join(projectRoot, 'virtual-order+api.js');
    const v1 = `exports.GET = async () => Response.json({ version: 1 });`;
    const v2 = `exports.GET = async () => Response.json({ version: 2 });`;

    await runner.loadRouteModule({ filename, src: v2, revisionOrder: 2 });
    const modStale = await runner.loadRouteModule({ filename, src: v1, revisionOrder: 1 });

    const payload = await (await modStale!.GET(new Request('http://localhost/order'))).json();
    expect(payload).toEqual({ version: 2 });
    expect(runner.getStats().totalWorkersCreated).toBe(1);

    // An identical source at a higher revision order raises the stored order against late stale builds.
    await runner.loadRouteModule({ filename, src: v2, revisionOrder: 5 });
    const modLate = await runner.loadRouteModule({ filename, src: v1, revisionOrder: 3 });
    expect(await (await modLate!.GET(new Request('http://localhost/order'))).json()).toEqual({
      version: 2,
    });
    expect(runner.getStats().totalWorkersCreated).toBe(1);

    // Even after another file rotates to a fresh worker, a stale build of the first file serves v2.
    const otherFile = path.join(projectRoot, 'virtual-other+api.js');
    await runner.loadRouteModule({
      filename: otherFile,
      src: `exports.GET = async () => Response.json({ other: 1 });`,
      revisionOrder: 6,
    });
    await runner.loadRouteModule({
      filename: otherFile,
      src: `exports.GET = async () => Response.json({ other: 2 });`,
      revisionOrder: 7,
    });
    expect(runner.getStats().totalWorkersCreated).toBe(2);

    const modCrossRotation = await runner.loadRouteModule({ filename, src: v1, revisionOrder: 1 });
    expect(
      await (await modCrossRotation!.GET(new Request('http://localhost/order'))).json()
    ).toEqual({ version: 2 });

    // A stale build arriving after a newer revision fails to evaluate reports the newer revision's error rather than serving old code.
    const failingFile = path.join(projectRoot, 'virtual-failing+api.js');
    await expect(
      runner.loadRouteModule({
        filename: failingFile,
        src: `throw new Error('broken v2');`,
        revisionOrder: 8,
      })
    ).rejects.toThrow('broken v2');
    await expect(
      runner.loadRouteModule({
        filename: failingFile,
        src: v1,
        revisionOrder: 1,
      })
    ).rejects.toThrow('broken v2');
  });

  it('forwards expo-server request scope, headers, StatusError, thrown Responses, and deferTask', async () => {
    const runInScope = createTestScopeRunner();

    const middlewareFilename = path.join(projectRoot, 'virtual-mw.js');
    const middlewareSrc = `
      const { setResponseHeaders, deferTask } = require('expo-server');
      exports.unstable_settings = { matcher: { patterns: [/^\\/scoped/] } };
      exports.default = async (request) => {
        const clonedBody = await request.clone().text();
        setResponseHeaders({ 'X-Middleware': clonedBody || 'none', 'X-Shared': 'from-mw' });
        setResponseHeaders((headers) => {
          const vary = headers.get('Vary');
          headers.set('Vary', vary ? vary + ', Origin' : 'Origin');
          headers.append('X-Callback', 'from-mw');
        });
        deferTask(() => { globalThis.__deferredCount = (globalThis.__deferredCount ?? 0) + 1; });
      };
    `;

    const apiFilename = path.join(projectRoot, 'virtual-scoped+api.js');
    const apiSrc = `
      const { origin, environment, requestHeaders, setResponseHeaders, StatusError } = require('expo-server');
      exports.GET = async () => Response.json({ deferredCount: globalThis.__deferredCount ?? 0 });
      exports.POST = async (request, params) => {
        const mode = new URL(request.url).searchParams.get('mode');
        if (mode === 'status-error') {
          throw new StatusError(418, 'teapot');
        }
        if (mode === 'thrown-response') {
          setResponseHeaders({ 'X-Thrown': 'applied' });
          throw Response.redirect('http://localhost/redirected', 302);
        }
        if (mode === 'no-content') {
          return new Response(null, { status: 204 });
        }
        const body = await request.text();
        setResponseHeaders({ 'X-Shared': 'from-api' });
        setResponseHeaders((headers) => {
          headers.append('Set-Cookie', 'a=1');
          headers.append('Set-Cookie', 'b=2');
        });
        return Response.json(
          {
            origin: origin(),
            environment: environment(),
            customHeader: requestHeaders().get('x-client'),
            body,
            params,
          },
          { headers: { Vary: 'Accept' } }
        );
      };
    `;

    const mw = await runner.loadRouteModule({ filename: middlewareFilename, src: middlewareSrc });
    expect(mw!.unstable_settings).toEqual({ matcher: { patterns: [/^\/scoped/] } });
    const api = await runner.loadRouteModule({ filename: apiFilename, src: apiSrc });

    const { response, body: responseBody } = await runWithServerRequestCleanup(async () => {
      const res = await runInScope(
        async (req: Request) => {
          const mwResult = await mw!.default(new ImmutableRequest(req));
          expect(mwResult).toBeUndefined();
          return await api!.POST(req, { id: '42' });
        },
        new Request('http://localhost:8081/scoped', {
          method: 'POST',
          headers: { 'x-client': 'ok' },
          body: 'payload',
        })
      );
      return { response: res, body: await res.json() };
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('X-Middleware')).toBe('payload');
    expect(response.headers.get('X-Shared')).toBe('from-api');
    expect(response.headers.get('Vary')).toBe('Accept, Origin');
    expect(response.headers.get('X-Callback')).toBe('from-mw');
    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
    expect(responseBody).toEqual({
      origin: 'http://localhost:8081',
      environment: 'test-env',
      customHeader: 'ok',
      body: 'payload',
      params: { id: '42' },
    });

    const afterSuccess = await (await api!.GET(new Request('http://localhost:8081/scoped'))).json();
    expect(afterSuccess).toEqual({ deferredCount: 1 });

    // A failed request (StatusError) drops the deferred task and unused header callback.
    const { response: teapot, text: teapotText } = await runWithServerRequestCleanup(async () => {
      const res = await runInScope(
        async (req: Request) => {
          await mw!.default(new ImmutableRequest(req));
          return await api!.POST(req, {});
        },
        new Request('http://localhost:8081/scoped?mode=status-error', { method: 'POST' })
      );
      return { response: res, text: await res.text() };
    });
    expect(teapot.status).toBe(418);
    expect(teapotText).toBe('teapot');

    const afterError = await (await api!.GET(new Request('http://localhost:8081/scoped'))).json();
    expect(afterError).toEqual({ deferredCount: 1 });

    const redirected = await runWithServerRequestCleanup(() =>
      runInScope(
        (req: Request) => api!.POST(req, {}),
        new Request('http://localhost:8081/scoped?mode=thrown-response', { method: 'POST' })
      )
    );
    expect(redirected.status).toBe(302);
    expect(redirected.headers.get('location')).toBe('http://localhost/redirected');
    expect(redirected.headers.get('X-Thrown')).toBe('applied');

    const { response: noContent, text: noContentText } = await runWithServerRequestCleanup(
      async () => {
        const res = await runInScope(
          (req: Request) => api!.POST(req, {}),
          new Request('http://localhost:8081/scoped?mode=no-content', { method: 'POST' })
        );
        return { response: res, text: await res.text() };
      }
    );
    expect(noContent.status).toBe(204);
    expect(noContentText).toBe('');

    // Retiring after a StatusError request that registered callbacks and deferred tasks terminates cleanly.
    runner.invalidateAll();
    await waitForCondition(
      () => runner.getStats().retiringWorkerCount === 0,
      5000,
      'retired worker to terminate after dropped scope effects'
    );
  });

  it('preserves AbortError on aborted renders and plain object fields thrown by loaders', async () => {
    jest.spyOn(metroErrorInterface, 'logMetroError').mockResolvedValue();

    const renderFilename = path.join(projectRoot, 'virtual-abort-render.js');
    const renderSrc = `
      exports.getStreamingContent = async (_location, options) => {
        if (options.request.signal.aborted) {
          throw options.request.signal.reason;
        }
        return '<html>ok</html>';
      };
    `;
    const renderMod = await runner.loadRenderModule({ filename: renderFilename, src: renderSrc });
    const controller = new AbortController();
    controller.abort();
    const abortedRequest = new ImmutableRequest(
      new Request('http://localhost/abort', { signal: controller.signal })
    );

    await expect(
      renderMod.getStreamingContent(new URL('http://localhost/abort'), {
        route: { file: 'index.tsx', page: '/' },
        request: abortedRequest,
      })
    ).rejects.toMatchObject({ name: 'AbortError' });

    const loaderFilename = path.join(projectRoot, 'virtual-plain-throw-loader.js');
    const loaderSrc = `
      exports.loader = async () => {
        throw { status: 404, detail: 'missing' };
      };
    `;
    const loaderMod = await runner.loadLoaderModule({ filename: loaderFilename, src: loaderSrc });

    await expect(
      loaderMod.loader!(new ImmutableRequest(new Request('http://localhost/loader')), {})
    ).rejects.toMatchObject({ status: 404, detail: 'missing' });
  });

  it('handles thrown and returned Response.error() without crashing the worker or runner', async () => {
    const filename = path.join(projectRoot, 'virtual-response-error+api.js');
    const src = `
      exports.GET = async (request) => {
        const mode = new URL(request.url).searchParams.get('mode');
        if (mode === 'throw') {
          throw Response.error();
        }
        if (mode === 'return') {
          return Response.error();
        }
        return Response.json({ ok: true });
      };
    `;

    const mod = await runner.loadRouteModule({ filename, src });

    await expect(mod!.GET(new Request('http://localhost/err?mode=throw'))).rejects.toMatchObject({
      type: 'error',
      status: 0,
    });

    const returned = await mod!.GET(new Request('http://localhost/err?mode=return'));
    expect(returned).toBeInstanceOf(Response);
    expect(returned.type).toBe('error');
    expect(returned.status).toBe(0);

    const next = await mod!.GET(new Request('http://localhost/err'));
    expect(await next.json()).toEqual({ ok: true });
  });

  it('terminates a retired worker with an unread response once the request finishes', async () => {
    const filename = path.join(projectRoot, 'virtual-unread+api.js');
    const src = `exports.GET = async () => Response.json({ payload: 'unread' });`;

    const mod = await runner.loadRouteModule({ filename, src });

    await runWithServerRequestCleanup(async () => {
      const response = await mod!.GET(new Request('http://localhost/unread'));
      expect(response.status).toBe(200);
      // Intentionally do not read or cancel response.body before the request ends.
      runner.invalidateAll();
      expect(runner.getStats().retiringWorkerCount).toBe(1);
    });

    await waitForCondition(
      () => runner.getStats().retiringWorkerCount === 0,
      5000,
      'retired worker with unread response to terminate after request cleanup'
    );
  });

  it('does not pull a request body when middleware ignores it, and keeps it readable for runTask and deferTask', async () => {
    const runInScope = createTestScopeRunner();

    const middlewareFilename = path.join(projectRoot, 'virtual-noop-mw.js');
    const middlewareSrc = `exports.default = async () => {};`;
    const apiFilename = path.join(projectRoot, 'virtual-echo+api.js');
    const apiSrc = `
      const { runTask, deferTask } = require('expo-server');
      const received = [];
      exports.GET = async () => Response.json({ received });
      exports.POST = async (request) => {
        const mode = new URL(request.url).searchParams.get('mode');
        if (mode === 'run-task') {
          runTask(async () => {
            await new Promise((resolve) => setTimeout(resolve, 30));
            received.push('runTask:' + (await request.text()));
          });
          return new Response(null, { status: 202 });
        }
        if (mode === 'defer-task') {
          deferTask(async () => {
            received.push('deferTask:' + (await request.text()));
          });
          return new Response(null, { status: 202 });
        }
        return Response.json({ body: await request.text() });
      };
    `;

    const mw = await runner.loadRouteModule({ filename: middlewareFilename, src: middlewareSrc });
    const api = await runner.loadRouteModule({ filename: apiFilename, src: apiSrc });

    let pullCount = 0;
    const bodyStream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pullCount++;
          if (pullCount === 1) {
            controller.enqueue(new TextEncoder().encode('untouched-body'));
          } else {
            controller.close();
          }
        },
      },
      { highWaterMark: 0 }
    );
    const req = new Request('http://localhost/echo', {
      method: 'POST',
      body: bodyStream,
      duplex: 'half',
    } as RequestInit);

    const payload = await runWithServerRequestCleanup(async () => {
      await mw!.default(new ImmutableRequest(req));
      expect(pullCount).toBe(0);
      const res = await api!.POST(req);
      return await res.json();
    });
    expect(payload).toEqual({ body: 'untouched-body' });

    const runTaskRes = await runWithServerRequestCleanup(() =>
      runInScope(
        (taskReq: Request) => api!.POST(taskReq),
        new Request('http://localhost/echo?mode=run-task', { method: 'POST', body: 'webhook-1' })
      )
    );
    expect(runTaskRes.status).toBe(202);

    const deferTaskRes = await runWithServerRequestCleanup(() =>
      runInScope(
        (taskReq: Request) => api!.POST(taskReq),
        new Request('http://localhost/echo?mode=defer-task', { method: 'POST', body: 'webhook-2' })
      )
    );
    expect(deferTaskRes.status).toBe(202);

    let snapshot: { received: string[] } = { received: [] };
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      snapshot = await (await api!.GET(new Request('http://localhost/echo'))).json();
      if (snapshot.received.length === 2) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(snapshot.received.sort()).toEqual(['deferTask:webhook-2', 'runTask:webhook-1']);

    runner.invalidateAll();
    await waitForCondition(
      () => runner.getStats().retiringWorkerCount === 0,
      5000,
      'retired worker to terminate after background tasks read bodies'
    );
  });

  it('rotates workers when only the source map changes so error lines stay accurate', async () => {
    const filename = path.join(projectRoot, 'virtual-sourcemap-lines+api.js');
    const src = `exports.GET = function boom() { throw new Error('line check'); };`;
    const mapLine1 = JSON.stringify({
      version: 3,
      sources: [path.join(projectRoot, 'app/lines+api.ts')],
      names: ['boom'],
      mappings: 'AAAA,cAAcA,WAAU,MAAM,IAAI,MAAM',
    });
    // `AAUA` maps to line 11 and `AAAA` to line 1 with identical `src`.
    const mapLine11 = JSON.stringify({
      version: 3,
      sources: [path.join(projectRoot, 'app/lines+api.ts')],
      names: ['boom'],
      mappings: 'AAUA,cAAcA,WAAU,MAAM,IAAI,MAAM',
    });

    const first = await runner.loadRouteModule({
      filename,
      src,
      sourceMap: mapLine1,
      revisionOrder: 1,
    });
    await expect(first!.GET(new Request('http://localhost/lines'))).rejects.toMatchObject({
      stack: expect.stringContaining('app/lines+api.ts:1:'),
    });

    const second = await runner.loadRouteModule({
      filename,
      src,
      sourceMap: mapLine11,
      revisionOrder: 2,
    });
    await expect(second!.GET(new Request('http://localhost/lines'))).rejects.toMatchObject({
      stack: expect.stringContaining('app/lines+api.ts:11:'),
    });
    expect(runner.getStats().totalWorkersCreated).toBe(2);
  });

  it('streams string chunks without dropping them', async () => {
    const filename = path.join(projectRoot, 'virtual-string-stream+api.js');
    const src = `
      exports.GET = async () => new Response(new ReadableStream({
        start(controller) {
          controller.enqueue('hello ');
          controller.enqueue('world');
          controller.close();
        },
      }));
    `;

    const mod = await runner.loadRouteModule({ filename, src });
    const chunks: unknown[] = [];
    await runWithServerRequestCleanup(async () => {
      const response = (await mod!.GET(new Request('http://localhost/strings'))) as Response;
      const reader = response.body!.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        chunks.push(value);
      }
    });
    expect(chunks.join('')).toBe('hello world');
  });

  it('logs uncaught errors from worker timers and recovers on the next request', async () => {
    const logSpy = jest.spyOn(metroErrorInterface, 'logMetroError').mockResolvedValue();
    const filename = path.join(projectRoot, 'virtual-timer-crash+api.js');
    const src = `
      exports.GET = async (request) => {
        if (new URL(request.url).searchParams.get('crash') === '1') {
          setTimeout(() => {
            throw new Error('uncaught timer failure');
          }, 10);
        }
        return Response.json({ ok: true });
      };
    `;

    const mod = await runner.loadRouteModule({ filename, src });
    expect(await (await mod!.GET(new Request('http://localhost/timer?crash=1'))).json()).toEqual({
      ok: true,
    });

    await waitForCondition(
      () => logSpy.mock.calls.length > 0 && runner.getStats().activeWorkerId === null,
      5000,
      'uncaught timer error to be logged'
    );
    expect(logSpy).toHaveBeenCalledWith(
      projectRoot,
      expect.objectContaining({
        error: expect.objectContaining({ message: 'uncaught timer failure' }),
      })
    );

    const recovered = await mod!.GET(new Request('http://localhost/timer'));
    expect(await recovered.json()).toEqual({ ok: true });
    expect(runner.getStats().totalWorkersCreated).toBe(2);
  });

  it('keeps opaque metadata handles inside the worker and releases unconsumed handles on request cleanup', async () => {
    const filename = path.join(projectRoot, 'virtual-render.js');
    const src = `
      const SECRET = Symbol('react-element');
      exports.resolveMetadata = async ({ params }) => ({
        headNodes: [{ $$typeof: SECRET, title: params.slug }],
      });
      exports.getStreamingContent = async (_location, options) => {
        const node = options.metadata?.headNodes?.[0];
        if (!node || node.$$typeof !== SECRET) {
          throw new Error('Metadata handle was not preserved inside the worker');
        }
        return '<html>' + node.title + '</html>';
      };
    `;

    const mod = await runner.loadRenderModule({ filename, src, revisionOrder: 1 });
    const html = await runWithServerRequestCleanup(async () => {
      const metadata = await mod.resolveMetadata({
        route: { file: 'index.tsx', page: '/' },
        params: { slug: 'hello' },
      });
      return await mod.getStreamingContent(new URL('http://localhost/hello'), {
        route: { file: 'index.tsx', page: '/' },
        params: { slug: 'hello' },
        metadata,
        output: 'static',
      });
    });
    expect(html).toBe('<html>hello</html>');

    // An unconsumed metadata handle is released when `runWithServerRequestCleanup` settles.
    await runWithServerRequestCleanup(async () => {
      await mod.resolveMetadata({
        route: { file: 'index.tsx', page: '/' },
        params: { slug: 'unused' },
      });
      runner.invalidateAll();
      expect(runner.getStats().retiringWorkerCount).toBe(1);
    });

    await waitForCondition(
      () => runner.getStats().retiringWorkerCount === 0,
      5000,
      'retired worker to terminate after releasing unconsumed metadata handle'
    );
  });

  it('preserves source-mapped stack traces, rejects unserializable settings, and recovers after eval errors', async () => {
    const filename = path.join(projectRoot, 'virtual-error+api.js');
    const sourceMap = JSON.stringify({
      version: 3,
      sources: [path.join(projectRoot, 'app/broken+api.ts')],
      names: ['boom'],
      mappings: 'AAAA;AACA,SAASA;AACP',
    });
    const runtimeErrorSrc = `
exports.GET = function boom() {
  throw new Error('worker boom');
};`;

    const mod = await runner.loadRouteModule({
      filename,
      src: runtimeErrorSrc,
      sourceMap,
      revisionOrder: 1,
    });

    await expect(mod!.GET(new Request('http://localhost/broken'))).rejects.toMatchObject({
      message: 'worker boom',
      stack: expect.stringContaining('app/broken+api.ts'),
    });

    await expect(
      runner.loadRouteModule({
        filename,
        src: `exports.unstable_settings = { matcher: () => true }; exports.GET = () => new Response('ok');`,
        revisionOrder: 2,
      })
    ).rejects.toMatchObject({ name: 'DataCloneError' });

    await expect(
      runner.loadRouteModule({
        filename,
        src: `throw new Error('top-level fail');`,
        revisionOrder: 3,
      })
    ).rejects.toThrow('top-level fail');

    const recovered = await runner.loadRouteModule({
      filename,
      src: `exports.GET = async () => Response.json({ ok: true });`,
      revisionOrder: 4,
    });
    expect(await (await recovered!.GET(new Request('http://localhost/broken'))).json()).toEqual({
      ok: true,
    });
  });

  it('formats console format specifiers inside the worker before forwarding', async () => {
    const consoleSpy = jest.spyOn(serverLogLikeMetro, 'logServerConsoleCall').mockImplementation();
    const filename = path.join(projectRoot, 'virtual-console+api.js');
    const src = `
      exports.GET = async () => {
        console.log('payload=%j', { a: 1 });
        return Response.json({ ok: true });
      };
    `;

    const mod = await runner.loadRouteModule({ filename, src });
    await (await mod!.GET(new Request('http://localhost/console'))).json();

    expect(consoleSpy).toHaveBeenCalledWith(
      projectRoot,
      'log',
      ['payload={"a":1}'],
      expect.any(String)
    );
  });

  it('rotates to a fresh worker on invalidateAll() even when bundle source is unchanged', async () => {
    const filename = path.join(projectRoot, 'virtual-invalidate+api.js');
    const src = `
      const instanceId = Math.random().toString(36).slice(2);
      exports.GET = async () => Response.json({ instanceId });
    `;

    const first = await runner.loadRouteModule({ filename, src, revisionOrder: 1 });
    const firstPayload = await (await first!.GET(new Request('http://localhost/inv'))).json();

    runner.invalidateAll();
    await waitForCondition(
      () => runner.getStats().retiringWorkerCount === 0,
      5000,
      'invalidated worker to terminate'
    );

    const second = await runner.loadRouteModule({ filename, src, revisionOrder: 1 });
    const secondPayload = await (await second!.GET(new Request('http://localhost/inv'))).json();

    expect(secondPayload.instanceId).not.toBe(firstPayload.instanceId);
    expect(runner.getStats()).toEqual({
      activeWorkerId: 2,
      retiringWorkerCount: 0,
      totalWorkersCreated: 2,
    });
  });

  it('keeps a retiring worker alive until runTask completes', async () => {
    const upstream = await createKeepAliveServer();
    const runInScope = createTestScopeRunner();

    try {
      const taskFilename = path.join(projectRoot, 'virtual-runtask+api.js');
      const taskSrc = `
        const http = require('node:http');
        const { runTask } = require('expo-server');
        exports.GET = async () => {
          runTask(() => new Promise((resolve, reject) => {
            const req = http.get(${JSON.stringify(upstream.url)}, (res) => {
              res.resume();
              res.once('end', resolve);
            });
            req.once('error', reject);
          }));
          return Response.json({ started: true });
        };
      `;

      const held = upstream.holdNextResponse();
      const mod = await runner.loadRouteModule({ filename: taskFilename, src: taskSrc });
      const body = await runWithServerRequestCleanup(async () => {
        const res = await runInScope(
          (req: Request) => mod!.GET(req, {}),
          new Request('http://localhost/task')
        );
        return await res.json();
      });
      expect(body).toEqual({ started: true });
      await held.arrived;

      runner.invalidateAll();
      expect(runner.getStats().retiringWorkerCount).toBe(1);

      held.release();
      await waitForCondition(
        () => runner.getStats().retiringWorkerCount === 0,
        5000,
        'retired worker to terminate after runTask finishes'
      );
    } finally {
      await upstream.close();
    }
  });

  it('aborts the worker request signal when a streaming render is canceled', async () => {
    const upstream = await createKeepAliveServer();
    const runInScope = createTestScopeRunner();

    try {
      const streamFilename = path.join(projectRoot, 'virtual-stream-abort.js');
      const streamSrc = `
        const http = require('node:http');
        const { runTask } = require('expo-server');
        exports.getStreamingContent = async (_location, options) => {
          options.request.signal.addEventListener('abort', () => {
            runTask(() => new Promise((resolve) => {
              http.get(${JSON.stringify(upstream.url)}, (res) => {
                res.resume();
                res.once('end', resolve);
              }).on('error', () => resolve());
            }));
          });
          return new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('chunk-1'));
            },
          });
        };
      `;

      const abortHeld = upstream.holdNextResponse();
      const renderMod = await runner.loadRenderModule({ filename: streamFilename, src: streamSrc });
      const stream = (
        await runInScope(async (req: Request) => {
          const body = (await renderMod.getStreamingContent(new URL('http://localhost/stream'), {
            route: { file: 'index.tsx', page: '/' },
            request: new ImmutableRequest(req),
          })) as ReadableStream<Uint8Array>;
          return new Response(body);
        }, new Request('http://localhost/stream'))
      ).body!;

      const reader = stream.getReader();
      const firstChunk = await reader.read();
      expect(new TextDecoder().decode(firstChunk.value)).toBe('chunk-1');
      // Retire the worker before canceling to verify abort dispatch and its cleanup task run before termination.
      runner.invalidateAll();
      expect(runner.getStats().retiringWorkerCount).toBe(1);
      await reader.cancel('client-gone');
      await abortHeld.arrived;
      expect(runner.getStats().retiringWorkerCount).toBe(1);
      abortHeld.release();
      await waitForCondition(
        () => runner.getStats().retiringWorkerCount === 0,
        5000,
        'retired worker to terminate after stream cancel abort dispatch'
      );
    } finally {
      await upstream.close();
    }
  });

  it('cleans up RPC references and metadata when postMessage throws DataCloneError', async () => {
    jest.spyOn(metroErrorInterface, 'logMetroError').mockResolvedValue();
    const filename = path.join(projectRoot, 'virtual-clone-fail.js');
    const src = `
      exports.resolveMetadata = async () => ({ head: 'ok' });
      exports.getStreamingContent = async () => '<html>ok</html>';
    `;

    const mod = await runner.loadRenderModule({ filename, src });
    const metadata = await mod.resolveMetadata({
      route: { file: 'index.tsx', page: '/' },
      params: {},
    });

    await expect(
      mod.getStreamingContent(new URL('http://localhost/'), {
        route: { file: 'index.tsx', page: '/' },
        metadata,
        // Functions cannot cross postMessage and throw a synchronous DataCloneError.
        assets: { invalid: () => {} },
      })
    ).rejects.toMatchObject({ name: 'DataCloneError' });

    runner.invalidateAll();
    await waitForCondition(
      () => runner.getStats().retiringWorkerCount === 0,
      5000,
      'retired worker to terminate after synchronous postMessage DataCloneError'
    );

    const recovered = await runner.loadRenderModule({ filename, src });
    expect(
      await recovered.getStreamingContent(new URL('http://localhost/'), {
        route: { file: 'index.tsx', page: '/' },
      })
    ).toBe('<html>ok</html>');
  });

  it('preserves expo-server request scope during lazy output stream pulls across concurrent requests', async () => {
    const runInScope = createTestScopeRunner();
    const filename = path.join(projectRoot, 'virtual-scoped-stream+api.js');
    const src = `
      const { requestHeaders } = require('expo-server');
      exports.GET = async () => new Response(new ReadableStream({
        pull(controller) {
          controller.enqueue(new TextEncoder().encode(requestHeaders().get('x-req-id') ?? 'missing'));
          controller.close();
        },
      }, { highWaterMark: 0 }));
    `;

    const mod = await runner.loadRouteModule({ filename, src });
    const runOne = (id: string) =>
      runWithServerRequestCleanup(async () => {
        const res = await runInScope(
          (req: Request) => mod!.GET(req),
          new Request('http://localhost/scoped-stream', { headers: { 'x-req-id': id } })
        );
        return await res.text();
      });

    expect(await Promise.all([runOne('req-a'), runOne('req-b')])).toEqual(['req-a', 'req-b']);
  });

  it('preserves built-in error types, non-Error and cyclic causes, and falls back on unclonable causes', async () => {
    const filename = path.join(projectRoot, 'virtual-rich-errors+api.js');
    const src = `
      const { StatusError } = require('expo-server');
      exports.GET = async (request) => {
        const mode = new URL(request.url).searchParams.get('mode');
        if (mode === 'type-error') {
          throw new TypeError('bad type', { cause: { code: 42 } });
        }
        if (mode === 'cycle') {
          const err = new Error('cyclic');
          err.cause = err;
          throw err;
        }
        if (mode === 'status-cause') {
          const err = new StatusError(403, 'forbidden');
          err.cause = { reason: 'denied' };
          throw err;
        }
        if (mode === 'custom-name') {
          const err = new Error('missing item');
          err.name = 'NotFoundError';
          throw err;
        }
        if (mode === 'proto-error') {
          function LegacyAuthError(message) {
            Error.call(this, message);
            this.name = 'JsonWebTokenError';
            this.message = message;
            this.status = 401;
            Error.captureStackTrace(this, LegacyAuthError);
          }
          LegacyAuthError.prototype = Object.create(Error.prototype);
          throw new LegacyAuthError('jwt malformed');
        }
        if (mode === 'locked-thrown-response') {
          const res = new Response('locked');
          res.body.getReader();
          throw res;
        }
        if (mode === 'unclonable-cause') {
          throw new Error('fn cause', { cause: () => {} });
        }
        return Response.json({ ok: true });
      };
    `;

    const mod = await runner.loadRouteModule({ filename, src });

    let typeError: any;
    try {
      await mod!.GET(new Request('http://localhost/e?mode=type-error'));
    } catch (e) {
      typeError = e;
    }
    expect(types.isNativeError(typeError)).toBe(true);
    expect(typeError.name).toBe('TypeError');
    expect(typeError.message).toBe('bad type');
    expect(typeError.cause).toEqual({ code: 42 });

    let cyclicError: any;
    try {
      await mod!.GET(new Request('http://localhost/e?mode=cycle'));
    } catch (e) {
      cyclicError = e;
    }
    expect(types.isNativeError(cyclicError)).toBe(true);
    expect(cyclicError.message).toBe('cyclic');
    expect(cyclicError.cause).toBe(cyclicError);

    let statusError: any;
    try {
      await mod!.GET(new Request('http://localhost/e?mode=status-cause'));
    } catch (e) {
      statusError = e;
    }
    expect(statusError.status).toBe(403);
    expect(statusError.body).toBe('forbidden');
    expect(statusError.cause).toEqual({ reason: 'denied' });

    await expect(
      mod!.GET(new Request('http://localhost/e?mode=custom-name'))
    ).rejects.toMatchObject({ name: 'NotFoundError', message: 'missing item' });

    let protoError: any;
    try {
      await mod!.GET(new Request('http://localhost/e?mode=proto-error'));
    } catch (e) {
      protoError = e;
    }
    expect(protoError).toBeInstanceOf(Error);
    expect(protoError.name).toBe('JsonWebTokenError');
    expect(protoError.message).toBe('jwt malformed');
    expect(protoError.status).toBe(401);
    expect(protoError.stack).toContain('virtual-rich-errors+api.js');

    // Throwing a Response with a locked body fails only that request and keeps the worker alive.
    await expect(
      mod!.GET(new Request('http://localhost/e?mode=locked-thrown-response'))
    ).rejects.toThrow();
    expect(await (await mod!.GET(new Request('http://localhost/e'))).json()).toEqual({ ok: true });
    expect(runner.getStats().totalWorkersCreated).toBe(1);

    await expect(
      mod!.GET(new Request('http://localhost/e?mode=unclonable-cause'))
    ).rejects.toMatchObject({
      message: 'fn cause',
      stack: expect.stringContaining('virtual-rich-errors+api.js'),
    });
  });

  it('rejects in-flight loaders with SilentError when closing the runner', async () => {
    const filename = path.join(projectRoot, 'virtual-slow-close-loader.js');
    const src = `
      exports.loader = () => new Promise(() => {});
    `;

    const mod = await runner.loadLoaderModule({ filename, src });
    const pending = mod.loader!(new ImmutableRequest(new Request('http://localhost/slow')), {});
    await new Promise((resolve) => setTimeout(resolve, 30));
    await runner.close();

    await expect(pending).rejects.toMatchObject({ code: 'SILENT' });
  });
});
