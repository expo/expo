import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocket, type WebSocketServer } from 'ws';

import { createWebSocketOriginValidator } from '../../devServerOrigins';
import { createDevToolsPluginWebsocketEndpoint } from '../../metro/DevToolsPluginWebsocketEndpoint';

const isAllowedOrigin = createWebSocketOriginValidator({ name: 'test', slug: 'test' });

describe('registered DevTools WebSocket upgrades', () => {
  it('checks Origin before accepting the broadcast endpoint', async () => {
    const path = '/expo-dev-plugins/broadcast';
    const connected = jest.fn();
    const endpoint = createDevToolsPluginWebsocketEndpoint({ isAllowedOrigin })[path]!;
    endpoint.on('connection', connected);
    const { origin, close } = await startServer(endpoint, path);
    const connect = (pageOrigin?: string) =>
      new WebSocket(`${origin}${path}`, { origin: pageOrigin });

    try {
      await expect(once(connect('https://other.example'), 'open')).rejects.toThrow(
        'Unexpected server response: 403'
      );
      expect(connected).not.toHaveBeenCalled();

      await once(connect(origin.replace('ws:', 'http:')), 'open');
      await once(connect(), 'open');
      expect(connected).toHaveBeenCalledTimes(2);
    } finally {
      await close();
    }
  });
});

async function startServer(endpoint: WebSocketServer, path: string) {
  const server = http.createServer();
  const sockets = new Set<Duplex>();
  server.on('upgrade', (request, socket, head) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    if (request.url !== path) {
      socket.destroy();
      return;
    }
    endpoint.handleUpgrade(request, socket, head, (client) => {
      endpoint.emit('connection', client, request);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `ws://127.0.0.1:${port}`,
    close: async () => {
      endpoint.close();
      sockets.forEach((socket) => socket.destroy());
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
