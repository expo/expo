import { once } from 'node:events';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { createStaticRequestHandler } from '../serveAsync';

// Jest runs `afterEach` after a test timeout, but a timed-out test never reaches its `finally`.
const openServers = new Set<http.Server>();
afterEach(async () => {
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

async function startStaticServerAsync() {
  const server = http.createServer(createStaticRequestHandler('/dist', null));
  openServers.add(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

describe(createStaticRequestHandler, () => {
  it.each(['/%', '/%E0%A4%A'])('responds with 400 to the malformed URL %s', async (pathname) => {
    const origin = await startStaticServerAsync();

    const response = await fetch(origin + pathname);
    expect(response.status).toBe(400);

    // The server still answers the next request.
    expect((await fetch(`${origin}/missing`)).status).toBe(404);
  });
});
