import { once } from 'node:events';
import type http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';

import { runServer } from '../runServer-fork';

jest.mock('../../../../log');
jest.mock('@expo/metro/metro', () => ({
  createConnectMiddleware: jest.fn(async () => ({
    middleware: Object.assign(() => {}, { use: () => {} }),
    end: jest.fn(),
    metroServer: { getBundler: jest.fn(), getCreateModuleId: jest.fn() },
  })),
}));
jest.mock('@expo/metro/metro/HmrServer', () =>
  jest.fn().mockImplementation(() => ({ onClientMessage: jest.fn() }))
);
jest.mock('@expo/metro/metro/lib/createWebsocketServer', () =>
  jest.fn(() => ({ close: jest.fn(), clients: new Set() }))
);

let server: http.Server | null = null;
afterEach(async () => {
  if (server?.listening) {
    await new Promise((resolve) => server!.close(resolve));
  }
  server = null;
});

describe(runServer, () => {
  it('keeps running when a refused WebSocket client resets the connection', async () => {
    const result = await runServer(
      {} as any,
      { server: { port: 0 } } as any,
      { host: '127.0.0.1' },
      { mockServer: false }
    );
    server = result.server as http.Server;
    const { port } = server.address() as AddressInfo;
    const upgrade = once(server, 'upgrade') as Promise<[http.IncomingMessage, Duplex, Buffer]>;

    const client = net.connect(port, '127.0.0.1');
    await once(client, 'connect');
    client.write(
      'GET /message HTTP/1.1\r\n' +
        'Host: 10.0.2.2:8081\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n' +
        'Sec-WebSocket-Version: 13\r\n\r\n'
    );
    const [, socket] = await upgrade;
    const [response] = await once(client, 'data');
    expect(response.toString()).toMatch(/^HTTP\/1\.1 403 Forbidden/);

    client.resetAndDestroy();
    if (!socket.closed) {
      await new Promise((resolve) => socket.once('close', resolve));
    }
  });
});
