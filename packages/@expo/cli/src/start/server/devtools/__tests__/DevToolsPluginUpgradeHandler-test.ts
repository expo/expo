import { loadModule } from '@expo/require-utils';
import { once } from 'node:events';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocket, type WebSocketServer } from 'ws';

import { createWebSocketOriginValidator } from '../../devServerOrigins';
import { createDevToolsPluginWebsocketEndpoint } from '../../metro/DevToolsPluginWebsocketEndpoint';
import type DevToolsPluginManager from '../DevToolsPluginManager';
import type { DevToolsPluginRequestHandler } from '../DevToolsPluginServerHelpers';
import { loadWebSocketServerAsync } from '../DevToolsPluginSocketHelpers';
import { createDevToolsPluginUpgradeHandler } from '../DevToolsPluginUpgradeHandler';

jest.mock('@expo/require-utils', () => ({
  ...jest.requireActual('@expo/require-utils'),
  loadModule: jest.fn(),
}));

const isAllowedOrigin = createWebSocketOriginValidator({ name: 'test', slug: 'test' });

// Jest runs `afterEach` after a test timeout, but a timed-out test never reaches its `finally`.
const openServers = new Set<() => Promise<void>>();
afterEach(async () => {
  await Promise.all([...openServers].map((close) => close()));
});

describe(createDevToolsPluginUpgradeHandler, () => {
  it('commits a dynamic upgrade and wires the hooks to the socket', async () => {
    const { origin, handledResults, close } = await startServer(async (request, context) => {
      const url = new URL(request.url);
      if (!url.pathname.startsWith('/ws/')) {
        return null;
      }
      return context.upgrade({
        onopen(peer) {
          peer.send({
            type: 'welcome',
            pathname: url.pathname,
            search: url.search,
          });
        },
        onmessage(peer, message) {
          peer.send({ type: 'echo', message: message.text() });
        },
      });
    });

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws/session-1?token=abc`);
      const welcome = nextMessage(socket);
      await new Promise((resolve) => socket.once('open', resolve));
      // The plugin prefix is stripped, so handlers see package-relative URLs.
      expect(JSON.parse(await welcome)).toEqual({
        type: 'welcome',
        pathname: '/ws/session-1',
        search: '?token=abc',
      });

      const echo = nextMessage(socket);
      socket.send('ping');
      expect(JSON.parse(await echo)).toEqual({ type: 'echo', message: 'ping' });

      socket.close();
      expect(handledResults).toEqual([true]);
    } finally {
      await close();
    }
  });

  it('keeps the connection open when the onerror hook throws', async () => {
    const { origin, close } = await startServer(async (request, context) =>
      context.upgrade({
        onmessage(peer, message) {
          if (message.text() === 'throw') {
            throw new Error('onmessage failed');
          }
          peer.send({ type: 'echo', message: message.text() });
        },
        onerror() {
          throw new Error('onerror failed');
        },
      })
    );

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws`);
      await new Promise((resolve) => socket.once('open', resolve));

      const echo = nextMessage(socket);
      socket.send('throw');
      socket.send('ping');
      expect(JSON.parse(await echo)).toEqual({ type: 'echo', message: 'ping' });

      socket.close();
    } finally {
      await close();
    }
  });

  it('passes errors from async hooks to the onerror hook', async () => {
    const { origin, close } = await startServer(async (request, context) =>
      context.upgrade({
        async onmessage() {
          throw new Error('onmessage rejected');
        },
        onerror(peer, error) {
          peer.send(`error: ${error.message}`);
        },
      })
    );

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws`);
      await once(socket, 'open');

      const reply = nextMessage(socket);
      socket.send('ping');
      expect(await reply).toBe('error: onmessage rejected');

      socket.close();
    } finally {
      await close();
    }
  });

  it('keeps the dev server running when the client disconnects while the handler runs', async () => {
    let onHandlerCalled!: () => void;
    const handlerCalled = new Promise<void>((resolve) => (onHandlerCalled = resolve));
    let releaseHandler!: () => void;
    const handlerReleased = new Promise<void>((resolve) => (releaseHandler = resolve));
    const { origin, upgrades, close } = await startServer(async (request, context) => {
      onHandlerCalled();
      await handlerReleased;
      return context.upgrade({});
    });

    try {
      const { port } = new URL(origin);
      const client = net.connect(Number(port), '127.0.0.1');
      await once(client, 'connect');
      writeUpgradeRequest(client, `127.0.0.1:${port}`);
      await handlerCalled;
      // Node removes its own listener before `upgrade`, and `ws` adds one only after the handler.
      expect(upgrades[0]!.socket.listenerCount('error')).toBeGreaterThan(0);
      client.resetAndDestroy();
      await waitForClose(upgrades[0]!.socket);

      releaseHandler();
      expect(await upgrades[0]!.handled).toBe(true);
    } finally {
      await close();
    }
  });

  it('commits the upgrade when context.upgrade() is called without hooks', async () => {
    const { origin, close } = await startServer(async (request, context) => context.upgrade());

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws`);
      await once(socket, 'open');
      socket.close();
    } finally {
      await close();
    }
  });

  it.each(['https://example.com', 'http://localhost:3000'])(
    'rejects upgrades from a page on another origin (%s)',
    async (pageOrigin) => {
      let handlerCalls = 0;
      const { origin, upgrades, close } = await startServer(async (request, context) => {
        handlerCalls++;
        return context.upgrade({});
      });

      try {
        const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws`, {
          origin: pageOrigin,
        });
        const rejection = await new Promise<http.IncomingMessage>((resolve, reject) => {
          socket.once('unexpected-response', (_request, response) => resolve(response));
          socket.once('open', () => reject(new Error('Expected the upgrade to be rejected')));
        });

        expect(rejection.statusCode).toBe(403);
        expect(await upgrades[0]!.handled).toBe(true);
        expect(handlerCalls).toBe(0);
      } finally {
        await close();
      }
    }
  );

  it('rejects an upgrade request with a malformed Host header', async () => {
    const { origin, upgrades, close } = await startServer(async (request, context) =>
      context.upgrade({})
    );

    try {
      const { port } = new URL(origin);
      const client = net.connect(Number(port), '127.0.0.1');
      await once(client, 'connect');
      let reply = '';
      client.on('data', (chunk) => (reply += chunk));
      writeUpgradeRequest(client, 'a b');

      await once(client, 'end');
      expect(reply).toMatch(/^HTTP\/1\.1 400 /);
      expect(await upgrades[0]!.handled).toBe(true);
    } finally {
      await close();
    }
  });

  it('streams the response body when the handler rejects the upgrade', async () => {
    const { origin, upgrades, close } = await startServer(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              // The stream stays open, like a server-sent events route.
              controller.enqueue(new TextEncoder().encode('event: ping\n\n'));
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
        )
    );

    try {
      const { port } = new URL(origin);
      const client = net.connect(Number(port), '127.0.0.1');
      await once(client, 'connect');
      const reply = readUntil(client, 'event: ping\n\n');
      writeUpgradeRequest(client, `127.0.0.1:${port}`, '/_expo/plugins/hello-plugin/events');

      expect(await reply).toMatch(/^HTTP\/1\.1 200 OK\r\n[\s\S]*\r\n\r\nevent: ping\n\n$/);

      // The body never ends, so only the client disconnect can close the server socket.
      client.destroy();
      await waitForClose(upgrades[0]!.socket);
    } finally {
      await close();
    }
  });

  it('routes upgrades for a scoped plugin name', async () => {
    const { origin, close } = await startServer(
      async (request, context) =>
        context.upgrade({
          onopen(peer) {
            peer.send(new URL(request.url).pathname);
          },
        }),
      '@scope/hello-plugin'
    );

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/@scope/hello-plugin/ws/session-1`);
      expect(await nextMessage(socket)).toBe('/ws/session-1');
      socket.close();
    } finally {
      await close();
    }
  });

  it('closes a rejected upgrade when the client sends data and then disconnects', async () => {
    const { origin, upgrades, close } = await startServer(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('event: ping\n\n'));
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
        )
    );

    try {
      const { port } = new URL(origin);
      const client = net.connect(Number(port), '127.0.0.1');
      await once(client, 'connect');
      writeUpgradeRequest(client, `127.0.0.1:${port}`, '/_expo/plugins/hello-plugin/events');
      await once(client, 'data');

      // More data than the socket buffers, so the server must read it to see the end of the stream.
      client.end(Buffer.alloc(1024 * 1024));
      await waitForClose(upgrades[0]!.socket);
    } finally {
      await close();
    }
  });

  it('applies headers set on the returned response to the 101 handshake', async () => {
    const { origin, close } = await startServer(async (request, context) => {
      const response = context.upgrade({});
      response.headers.set('x-connection-id', 'test-123');
      response.headers.append('Set-Cookie', 'plugin-session=abc; Path=/');
      response.headers.append('Set-Cookie', 'plugin-flag=1; Path=/');
      return response;
    });

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws`);
      const handshake = await new Promise<http.IncomingMessage>((resolve, reject) => {
        socket.once('upgrade', resolve);
        socket.once('error', reject);
      });

      expect(handshake.statusCode).toBe(101);
      expect(handshake.headers['x-connection-id']).toBe('test-123');
      expect(handshake.headers['set-cookie']).toEqual([
        'plugin-session=abc; Path=/',
        'plugin-flag=1; Path=/',
      ]);

      socket.close();
    } finally {
      await close();
    }
  });

  it('rejects the upgrade when the handler returns a plain response', async () => {
    const { origin, upgrades, close } = await startServer(
      async () => new Response('Unauthorized', { status: 401 })
    );

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws`);
      const rejection = await new Promise<http.IncomingMessage>((resolve, reject) => {
        socket.once('unexpected-response', (_request, response) => resolve(response));
        socket.once('open', () => reject(new Error('Expected the upgrade to be rejected')));
      });

      expect(rejection.statusCode).toBe(401);
      const body = await new Promise<string>((resolve) => {
        const chunks: Buffer[] = [];
        rejection.on('data', (chunk) => chunks.push(chunk));
        rejection.on('end', () => resolve(Buffer.concat(chunks).toString()));
      });
      expect(body).toBe('Unauthorized');
      expect(await upgrades[0]!.handled).toBe(true);
    } finally {
      await close();
    }
  });

  it('does not handle the upgrade when the handler returns null', async () => {
    const { origin, handledResults, close } = await startServer(async () => null);

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws`);
      await new Promise((resolve) => socket.once('error', resolve));
      expect(handledResults).toEqual([false]);
    } finally {
      await close();
    }
  });

  it('does not handle upgrades for unknown plugins or non-plugin paths', async () => {
    const { origin, handledResults, close } = await startServer(async () => null);

    try {
      const unknownPlugin = new WebSocket(`${origin}/_expo/plugins/unknown-plugin/ws`);
      await new Promise((resolve) => unknownPlugin.once('error', resolve));

      const nonPluginPath = new WebSocket(`${origin}/hot`);
      await new Promise((resolve) => nonPluginPath.once('error', resolve));

      expect(handledResults).toEqual([false, false]);
    } finally {
      await close();
    }
  });

  it('does not handle upgrades for plugins without a serverEntryPoint', async () => {
    const { origin, handledResults, close } = await startServer(undefined);

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws`);
      await new Promise((resolve) => socket.once('error', resolve));
      expect(handledResults).toEqual([false]);
    } finally {
      await close();
    }
  });

  it('rejects the upgrade with a 500 when the handler throws', async () => {
    const { origin, upgrades, close } = await startServer(async () => {
      throw new Error('boom');
    });

    try {
      const socket = new WebSocket(`${origin}/_expo/plugins/hello-plugin/ws`);
      const rejection = await new Promise<http.IncomingMessage>((resolve, reject) => {
        socket.once('unexpected-response', (_request, response) => resolve(response));
        socket.once('open', () => reject(new Error('Expected the upgrade to be rejected')));
      });

      expect(rejection.statusCode).toBe(500);
      expect(await upgrades[0]!.handled).toBe(true);
    } finally {
      await close();
    }
  });
});

describe('registered DevTools WebSocket upgrades', () => {
  it.each([
    { path: '/_expo/plugins/test-plugin/ws', isStaticPlugin: true },
    { path: '/expo-dev-plugins/broadcast', isStaticPlugin: false },
  ])('checks Origin before accepting $path', async ({ path, isStaticPlugin }) => {
    const handler = jest.fn();
    const connected = jest.fn();
    let endpoint: WebSocketServer;
    if (isStaticPlugin) {
      jest.mocked(loadModule).mockResolvedValueOnce({ webSocketHandlers: { '/ws': handler } });
      const endpoints = await loadWebSocketServerAsync({
        packageName: 'test-plugin',
        serverEntryPoint: 'server.js',
        isAllowedOrigin,
      });
      endpoint = endpoints['/ws']!;
    } else {
      endpoint = createDevToolsPluginWebsocketEndpoint({ isAllowedOrigin })[path]!;
    }
    endpoint.on('connection', connected);
    const { origin, close } = await startServer(undefined, 'test-plugin', { [path]: endpoint });
    const connect = (pageOrigin?: string) =>
      new WebSocket(`${origin}${path}`, { origin: pageOrigin });

    try {
      await expect(once(connect('https://other.example'), 'open')).rejects.toThrow(
        'Unexpected server response: 403'
      );
      expect(connected).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();

      await once(connect(origin.replace('ws:', 'http:')), 'open');
      await once(connect(), 'open');
      expect(connected).toHaveBeenCalledTimes(2);
    } finally {
      await close();
    }
  });
});

function createPluginManager(
  requestHandler: DevToolsPluginRequestHandler | undefined,
  packageName: string
) {
  const plugin = {
    packageName,
    packageRoot: `/root/packages/${packageName}`,
    serverEntryPoint: requestHandler ? `/root/packages/${packageName}/dist/server.js` : undefined,
    getRequestHandlerAsync: async () => requestHandler,
  };
  return {
    queryPluginAsync: jest.fn(async (pluginName: string) =>
      pluginName === packageName ? plugin : null
    ),
  } as unknown as DevToolsPluginManager;
}

async function startServer(
  requestHandler: DevToolsPluginRequestHandler | undefined,
  packageName = 'hello-plugin',
  endpoints: Record<string, WebSocketServer> = {}
) {
  const { upgradeHandler, dummyUpgradeEndpoint } = createDevToolsPluginUpgradeHandler(
    createPluginManager(requestHandler, packageName),
    { isAllowedOrigin }
  );
  // Mirrors how `instantiateMetro` registers the endpoint: values are closed on server shutdown,
  // while the non-pathname key keeps it out of the exact-path upgrade dispatch.
  const webSocketServer = Object.values(dummyUpgradeEndpoint)[0]!;
  const server = http.createServer((req, res) => {
    res.statusCode = 404;
    res.end();
  });
  const handledResults: boolean[] = [];
  const upgrades: { socket: Duplex; handled: Promise<boolean> }[] = [];
  server.on('upgrade', (request, socket, head) => {
    const path = URL.parse(request.url ?? '/', 'http://localhost')?.pathname;
    const endpoint = path && endpoints[path];
    if (endpoint) {
      upgrades.push({ socket, handled: Promise.resolve(true) });
      endpoint.handleUpgrade(request, socket, head, (client) => {
        endpoint.emit('connection', client, request);
      });
      return;
    }
    const handled = upgradeHandler(request, socket, head).then((result) => {
      handledResults.push(result);
      if (!result) {
        socket.destroy();
      }
      return result;
    });
    upgrades.push({ socket, handled });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const close = async () => {
    if (!openServers.delete(close)) {
      return;
    }
    for (const endpoint of [webSocketServer, ...Object.values(endpoints)]) {
      endpoint.close();
      endpoint.clients.forEach((client) => client.terminate());
    }
    // `closeAllConnections()` does not track upgraded sockets.
    upgrades.forEach(({ socket }) => socket.destroy());
    await new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  };
  openServers.add(close);
  return {
    server,
    webSocketServer,
    handledResults,
    upgrades,
    origin: `ws://127.0.0.1:${port}`,
    close,
  };
}

function writeUpgradeRequest(
  client: net.Socket,
  host: string,
  path = '/_expo/plugins/hello-plugin/ws'
): void {
  client.write(
    `GET ${path} HTTP/1.1\r\n` +
      `Host: ${host}\r\n` +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n' +
      'Sec-WebSocket-Version: 13\r\n\r\n'
  );
}

function readUntil(client: net.Socket, text: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = '';
    const onData = (chunk: Buffer) => {
      received += chunk;
      if (received.includes(text)) {
        client.off('data', onData);
        resolve(received);
      }
    };
    client.on('data', onData);
    client.once('error', reject);
  });
}

function waitForClose(socket: Duplex): Promise<void> {
  return new Promise((resolve) => {
    if (socket.closed) {
      resolve();
    } else {
      socket.once('close', () => resolve());
    }
  });
}

function nextMessage(socket: WebSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    socket.once('message', (data) => resolve(data.toString()));
    socket.once('error', reject);
  });
}
