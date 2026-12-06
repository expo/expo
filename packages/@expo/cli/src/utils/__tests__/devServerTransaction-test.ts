import { vol } from 'memfs';

import { withDevServerTransactionAsync } from '../devServerTransaction';

const DEV_SERVER_RECORD = JSON.stringify({ url: 'http://localhost:8081', pid: process.pid });
const fetchMock = jest.fn();

beforeEach(() => {
  jest.restoreAllMocks();
  vol.reset();
  fetchMock.mockReset().mockImplementation(async (_url, init) => ({
    json: async () => ({ id: JSON.parse(init.body).id }),
  }));
  global.fetch = fetchMock;
});

function getRequests(): [url: string, body: Record<string, unknown>][] {
  return fetchMock.mock.calls.map(([url, init]) => [String(url), JSON.parse(init.body)]);
}

test('runs the action alone when no dev server is recorded', async () => {
  vol.fromJSON({}, '/project');

  await expect(withDevServerTransactionAsync('/project', 'test', async () => 'done')).resolves.toBe(
    'done'
  );

  expect(fetchMock).not.toHaveBeenCalled();
});

test('begins a transaction before the action and ends it after', async () => {
  vol.fromJSON({ '.expo/dev-server.json': DEV_SERVER_RECORD }, '/project');
  const action = jest.fn(async () => {
    expect(fetchMock).toHaveBeenCalledTimes(1);
    return 'done';
  });

  await expect(withDevServerTransactionAsync('/project', 'test', action)).resolves.toBe('done');

  const requests = getRequests();
  expect(requests).toEqual([
    [
      'http://localhost:8081/_expo/transaction/begin',
      { id: expect.any(String), label: 'test', agent: 'Expo CLI', ttlMs: 30_000 },
    ],
    ['http://localhost:8081/_expo/transaction/end', { id: requests[0]?.[1].id }],
  ]);
});

test('ends the transaction when the action fails', async () => {
  vol.fromJSON({ '.expo/dev-server.json': DEV_SERVER_RECORD }, '/project');

  await expect(
    withDevServerTransactionAsync('/project', 'test', async () => {
      throw new Error('install failed');
    })
  ).rejects.toThrow('install failed');

  expect(getRequests().map(([url]) => url)).toEqual([
    'http://localhost:8081/_expo/transaction/begin',
    'http://localhost:8081/_expo/transaction/end',
  ]);
});

test('renews the lease while the action runs', async () => {
  jest.useFakeTimers();
  vol.fromJSON({ '.expo/dev-server.json': DEV_SERVER_RECORD }, '/project');

  await withDevServerTransactionAsync('/project', 'test', async () => {
    await jest.advanceTimersByTimeAsync(25_000);
  });
  jest.useRealTimers();

  expect(getRequests().map(([url]) => url)).toEqual([
    'http://localhost:8081/_expo/transaction/begin',
    'http://localhost:8081/_expo/transaction/begin',
    'http://localhost:8081/_expo/transaction/begin',
    'http://localhost:8081/_expo/transaction/end',
  ]);
});

test('runs the action alone when the recorded dev server does not answer in time', async () => {
  vol.fromJSON({ '.expo/dev-server.json': DEV_SERVER_RECORD }, '/project');
  jest.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
  fetchMock.mockImplementation((_url, init: RequestInit) =>
    init.signal?.aborted ? Promise.reject(init.signal.reason) : new Promise(() => {})
  );

  await expect(withDevServerTransactionAsync('/project', 'test', async () => 'done')).resolves.toBe(
    'done'
  );
});

test.each([
  ['is not running', () => Promise.reject(new Error('ECONNREFUSED'))],
  ['answers with its manifest', async () => ({ json: async () => ({ id: 'manifest-id' }) })],
])('runs the action alone when the recorded dev server %s', async (_name, respond) => {
  vol.fromJSON({ '.expo/dev-server.json': DEV_SERVER_RECORD }, '/project');
  fetchMock.mockImplementation(respond);

  await expect(withDevServerTransactionAsync('/project', 'test', async () => 'done')).resolves.toBe(
    'done'
  );

  expect(fetchMock).toHaveBeenCalledTimes(1);
});
