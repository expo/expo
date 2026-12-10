import { vol } from 'memfs';
import { once } from 'node:events';

import { openInEditorAsync } from '../../../../../utils/editor';
import { createMetroMiddleware } from '../createMetroMiddleware';
import { serializeMessage } from '../utils/socketMessages';
import { withMetroServer } from './utils';

jest.mock('../../../../../utils/editor');

describe(createMetroMiddleware, () => {
  afterEach(() => {
    vol.reset();
  });

  const { metro, server, projectRoot } = withMetroServer();

  it('responds to a bundle request with compression', async () => {
    // Mocked Metro Server response for a bundle request
    metro.middleware.use('/test.bundle', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript');
      res.write('console.log("Hello, world!");');
      res.end();
    });
    const response = await server.fetch('/test.bundle', { headers: { 'Accept-Encoding': 'gzip' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Encoding')).toBe('gzip');
  });

  it('responds to a map request with compression', async () => {
    // Mocked Metro Server response for a map request
    metro.middleware.use('/test.map', (_req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.write('{}');
      res.end();
    });
    const response = await server.fetch('/test.map', { headers: { 'Accept-Encoding': 'gzip' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Encoding')).toBe('gzip');
  });

  it('responds to a request without compression', async () => {
    metro.middleware.use('/test', (_req, res) => {
      res.setHeader('Content-Type', 'text/plain');
      res.write('Hello, world!');
      res.end();
    });
    const response = await server.fetch('/test', { headers: { 'Accept-Encoding': 'gzip' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Encoding')).toBeFalsy();
  });

  it('disables cache on all requests', async () => {
    // Register an endpoint to capture the response headers
    metro.middleware.use('/thisisatest', (_req, res) => res.end('OK'));

    const response = await server.fetch('/thisisatest');

    // Ensure the request is successful
    expect(response.status).toBe(200);
    // Ensure the cache control headers are set
    expect(response.headers.get('Surrogate-Control')).toBe('no-store');
    expect(response.headers.get('Cache-Control')).toBe(
      'no-store, no-cache, must-revalidate, proxy-revalidate'
    );
    expect(response.headers.get('Pragma')).toBe('no-cache');
    expect(response.headers.get('Expires')).toBe('0');
  });

  it('does not apply blanket no-cache headers to loader requests', async () => {
    metro.middleware.use('/_expo/loaders/cacheable', (_req, res) => {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.end('{}');
    });

    const response = await server.fetch('/_expo/loaders/cacheable');

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
    expect(response.headers.get('Surrogate-Control')).toBeNull();
    expect(response.headers.get('Pragma')).toBeNull();
    expect(response.headers.get('Expires')).toBeNull();
  });

  it('strips the internal loader cache-busting param before downstream handlers', async () => {
    let seenUrl: string | undefined;
    metro.middleware.use('/_expo/loaders/stripped', (req, res) => {
      seenUrl = req.url;
      res.end('{}');
    });

    const response = await server.fetch('/_expo/loaders/stripped?user=1&_expo_loader_v=3');

    expect(response.status).toBe(200);
    expect(seenUrl).toContain('user=1');
    expect(seenUrl).not.toContain('_expo_loader_v');
  });

  it('leaves loader URLs without the cache-busting param untouched', async () => {
    let seenUrl: string | undefined;
    metro.middleware.use('/_expo/loaders/untouched', (req, res) => {
      seenUrl = req.url;
      res.end('{}');
    });

    await server.fetch('/_expo/loaders/untouched?a=b%20c&d=1');

    expect(seenUrl).toContain('a=b%20c&d=1');
  });

  it('responds to /status requests', async () => {
    const response = await server.fetch('/status');

    // Ensure the request is successful
    expect(response.status).toBe(200);
    // Ensure the React Native project root header is set
    expect(response.headers.get('X-React-Native-Project-Root')).toBe(projectRoot);
    // Ensure the response body has the packager status
    await expect(response.text()).resolves.toBe('packager-status:running');
  });

  describe('/open-stack-frame', () => {
    it('rejects calls to /open-stack-frame outside of server root', async () => {
      vol.fromJSON({ '/other/test-file.ts': '' });

      // Avoid opening the fake file
      jest.mocked(openInEditorAsync).mockResolvedValue(true);

      const response = await server.fetch('/open-stack-frame', {
        method: 'POST',
        body: JSON.stringify({ file: '/other/test-file.ts', lineNumber: 1337 }),
      });

      expect(response.status).toBe(400);
      expect(openInEditorAsync).not.toHaveBeenCalled();
    });

    it('responds to /open-stack-frame requests', async () => {
      vol.fromJSON({ '/project/test-file.ts': '' });

      // Avoid opening the fake file
      jest.mocked(openInEditorAsync).mockResolvedValue(true);

      const response = await server.fetch('/open-stack-frame', {
        method: 'POST',
        body: JSON.stringify({ file: '/project/test-file.ts', lineNumber: 1337 }),
      });

      // Ensure the request is successful
      expect(response.status).toBe(200);
      // Ensure the open in editor was called
      expect(openInEditorAsync).toHaveBeenCalledWith('/project/test-file.ts', 1337);
    });
  });

  describe('websockets', () => {
    it('creates the /message websocket', () => {
      expect(metro.messagesSocket).toBeDefined();
      expect(metro.messagesSocket).toHaveProperty('endpoint', '/message');
      expect(metro.messagesSocket).toHaveProperty('broadcast', expect.any(Function));
      expect(metro.websocketEndpoints).toHaveProperty(
        metro.messagesSocket.endpoint,
        metro.messagesSocket.server
      );
    });

    it('creates the /events websocket', () => {
      expect(metro.eventsSocket).toBeDefined();
      expect(metro.eventsSocket).toHaveProperty('endpoint', '/events');
      expect(metro.eventsSocket).toHaveProperty('reportMetroEvent', expect.any(Function));
      expect(metro.websocketEndpoints).toHaveProperty(
        metro.eventsSocket.endpoint,
        metro.eventsSocket.server
      );
    });

    it('delivers local Metro events and relays allowed commands to external devices', async () => {
      const events = server.connect('/events', {
        origin: 'http://localhost',
        headers: { Host: 'localhost' },
      });
      const messages = server.connect('/message', { headers: { 'X-Forwarded-Proto': 'https' } });
      await Promise.all([once(events, 'open'), once(messages, 'open')]);

      const report = { type: 'bundle_build_started' };
      const receivedEvent = once(events, 'message');
      metro.eventsSocket.reportMetroEvent(report);
      expect((await receivedEvent)[0].toString()).toBe(serializeMessage(report));

      const receivedCommand = once(messages, 'message');
      events.send(serializeMessage({ type: 'command', command: 'unsupported' }));
      events.send(serializeMessage({ type: 'command', command: 'reload' }));
      expect((await receivedCommand)[0].toString()).toBe(serializeMessage({ method: 'reload' }));
    });

    it('rejects browser origins that do not match the dev server on /events', async () => {
      const socket = server.connect('/events', {
        headers: { Host: 'localhost', Origin: 'http://localhost:3000' },
      });
      await expect(once(socket, 'open')).rejects.toThrow('Unexpected server response: 403');
    });

    it('lets a forwarded client connect without giving it events or commands', async () => {
      const external = server.connect('/events', { headers: { 'X-Forwarded-Proto': 'https' } });
      const local = server.connect('/events');
      const messages = server.connect('/message');
      await Promise.all([once(external, 'open'), once(local, 'open'), once(messages, 'open')]);

      const externalMessage = jest.fn();
      external.on('message', externalMessage);
      const localEvent = once(local, 'message');
      const report = { type: 'bundle_build_started' };
      metro.eventsSocket.reportMetroEvent(report);
      expect((await localEvent)[0].toString()).toBe(serializeMessage(report));

      const receivedCommand = once(messages, 'message');
      external.send(serializeMessage({ type: 'command', command: 'reload' }));
      const pong = once(external, 'pong');
      external.ping();
      await pong;
      expect(externalMessage).not.toHaveBeenCalled();

      metro.messagesSocket.broadcast('devMenu');
      expect((await receivedCommand)[0].toString()).toBe(serializeMessage({ method: 'devMenu' }));
    });
  });
});
