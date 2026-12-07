import { Readable } from 'node:stream';

import type { MetroTransactions } from '../../metro/MetroTransactions';
import { createReloadFlushMiddleware, TransactionMiddleware } from '../TransactionMiddleware';
import type { ServerRequest, ServerResponse } from '../server.types';

const SERVER_BASE_URL = 'http://localhost:8081';

const localSocket = {
  localAddress: '127.0.0.1',
  remoteAddress: '127.0.0.1',
  remoteFamily: 'IPv4',
};

const remoteSocket = {
  localAddress: '192.168.1.10',
  remoteAddress: '192.168.1.42',
  remoteFamily: 'IPv4',
};

function createRequest({
  path,
  body,
  method = 'POST',
  headers = {},
  socket = localSocket,
}: {
  path: string;
  body?: unknown;
  method?: string;
  headers?: Record<string, string>;
  socket?: typeof localSocket;
}): ServerRequest {
  const req = Readable.from(body === undefined ? [] : [JSON.stringify(body)]);
  return Object.assign(req, { url: path, method, headers, socket }) as unknown as ServerRequest;
}

function createResponse() {
  return { setHeader: jest.fn(), end: jest.fn(), statusCode: 0 } as unknown as ServerResponse;
}

function createMiddleware() {
  const transactions = {
    begin: jest.fn(() => ({ id: 'session', expiresAt: 1 })),
    end: jest.fn(async () => ({ open: 0, flushedGraphs: 1, errors: [] })),
    flush: jest.fn(async () => ({ open: 1, flushedGraphs: 2, errors: [] })),
  };
  const middleware = new TransactionMiddleware('/project', {
    transactions: transactions as unknown as MetroTransactions,
    serverBaseUrl: SERVER_BASE_URL,
  });
  return { middleware, transactions };
}

test('begins a transaction with the given id, lease, label and agent', async () => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(
    createRequest({
      path: '/_expo/transaction/begin',
      body: { id: 'session', ttlMs: 5000, label: 'refactor', agent: 'Claude' },
    }),
    res
  );

  expect(transactions.begin).toHaveBeenCalledWith({
    id: 'session',
    ttlMs: 5000,
    label: 'refactor',
    agent: 'Claude',
  });
  expect(res.statusCode).toBe(200);
  expect(res.end).toHaveBeenCalledWith(JSON.stringify({ id: 'session', expiresAt: 1 }));
});

test('begins a transaction without a body', async () => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(createRequest({ path: '/_expo/transaction/begin' }), res);

  expect(transactions.begin).toHaveBeenCalledWith({});
  expect(res.statusCode).toBe(200);
});

test('ends a transaction by id', async () => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(
    createRequest({ path: '/_expo/transaction/end', body: { id: 'session' } }),
    res
  );

  expect(transactions.end).toHaveBeenCalledWith('session');
  expect(res.end).toHaveBeenCalledWith(JSON.stringify({ open: 0, flushedGraphs: 1, errors: [] }));
});

test('flushes held changes', async () => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(createRequest({ path: '/_expo/transaction/flush' }), res);

  expect(transactions.flush).toHaveBeenCalled();
  expect(res.end).toHaveBeenCalledWith(JSON.stringify({ open: 1, flushedGraphs: 2, errors: [] }));
});

test('rejects an end request without an id', async () => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(
    createRequest({ path: '/_expo/transaction/end', body: {} }),
    res
  );

  expect(res.statusCode).toBe(400);
  expect(transactions.end).not.toHaveBeenCalled();
});

test.each([
  ['of more than 20 characters', 'x'.repeat(21)],
  ['of spaces only', '  '],
  ['with a control character', 'Claude\u001b[2J'],
])('rejects an agent name %s', async (_name, agent) => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(
    createRequest({ path: '/_expo/transaction/begin', body: { agent } }),
    res
  );

  expect(res.statusCode).toBe(400);
  expect(transactions.begin).not.toHaveBeenCalled();
});

test('keeps an agent name on one line', async () => {
  const { middleware, transactions } = createMiddleware();

  await middleware.handleRequestAsync(
    createRequest({ path: '/_expo/transaction/begin', body: { agent: ' Claude\n Code ' } }),
    createResponse()
  );

  expect(transactions.begin).toHaveBeenCalledWith(
    expect.objectContaining({ agent: 'Claude Code' })
  );
});

test('rejects a label of more than 50 characters', async () => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(
    createRequest({ path: '/_expo/transaction/begin', body: { label: 'x'.repeat(51) } }),
    res
  );

  expect(res.statusCode).toBe(400);
  expect(transactions.begin).not.toHaveBeenCalled();
});

test.each([0, -1])('rejects a lease of %d ms', async (ttlMs) => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(
    createRequest({ path: '/_expo/transaction/begin', body: { ttlMs } }),
    res
  );

  expect(res.statusCode).toBe(400);
  expect(transactions.begin).not.toHaveBeenCalled();
});

test('rejects methods other than POST', async () => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(
    createRequest({ path: '/_expo/transaction/begin', method: 'GET' }),
    res
  );

  expect(res.statusCode).toBe(405);
  expect(transactions.begin).not.toHaveBeenCalled();
});

test.each([
  ['another device', { socket: remoteSocket }],
  ['a web page of another origin', { headers: { origin: 'http://localhost:3000' } }],
  ['a tunnel or proxy', { headers: { 'x-forwarded-host': 'example.ngrok.io' } }],
])('rejects a request from %s', async (_name, request) => {
  const { middleware, transactions } = createMiddleware();
  const res = createResponse();

  await middleware.handleRequestAsync(
    createRequest({ path: '/_expo/transaction/begin', ...request }),
    res
  );

  expect(res.statusCode).toBe(403);
  expect(transactions.begin).not.toHaveBeenCalled();
});

test.each([
  ['/index.bundle?platform=ios&dev=true', true],
  ['/index.bundle?platform=ios&modulesOnly=true&runModule=false', false],
  ['/index.map?platform=ios', false],
  ['/symbolicate', false],
])('flushes held changes before a full bundle request: %s', async (path, isFlushed) => {
  let resolveFlush!: () => void;
  const flush = jest.fn(() => new Promise<void>((resolve) => (resolveFlush = resolve)));
  const next = jest.fn();
  const middleware = createReloadFlushMiddleware({ flush } as unknown as MetroTransactions);

  middleware(createRequest({ path, method: 'GET' }), createResponse(), next);

  expect(flush).toHaveBeenCalledTimes(isFlushed ? 1 : 0);
  expect(next).toHaveBeenCalledTimes(isFlushed ? 0 : 1);
  resolveFlush?.();
  await Promise.resolve();
  await Promise.resolve();
  expect(next).toHaveBeenCalledTimes(1);
});
