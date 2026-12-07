import type DeltaBundler from '@expo/metro/metro/DeltaBundler';
import type MetroHmrServer from '@expo/metro/metro/HmrServer';
import type { Client as MetroHmrClient } from '@expo/metro/metro/HmrServer';
import type IncrementalBundler from '@expo/metro/metro/IncrementalBundler';

import { MetroTransactions } from '../MetroTransactions';

jest.mock('../../../../log');

type Listener = (changeEvent?: unknown) => Promise<void>;

function createGatedGraph() {
  const listeners = new Set<Listener>();
  const deltaBundler = {
    listen(_graph: unknown, listener: Listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as DeltaBundler;

  const onPause = jest.fn();
  const onResume = jest.fn();
  const transactions = new MetroTransactions({ onPause, onResume });
  transactions.gateGraphListeners(deltaBundler);

  const graph = {};
  const onChange = jest.fn(async () => {});
  const unlisten = deltaBundler.listen(graph as any, onChange);

  return {
    transactions,
    graph,
    onChange,
    onPause,
    onResume,
    unlisten,
    listen: (listener: Listener) => deltaBundler.listen(graph as any, listener),
    emitChange(changeId: string) {
      for (const listener of listeners) {
        listener({ changeId });
      }
    },
  };
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

test('delivers changes immediately when no transaction is open', () => {
  const { onChange, emitChange } = createGatedGraph();

  emitChange('1');
  emitChange('2');

  expect(onChange).toHaveBeenCalledTimes(2);
});

test('holds changes during a transaction and delivers the latest once after it ends', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();

  const { id } = transactions.begin();
  emitChange('1');
  emitChange('2');
  emitChange('3');
  expect(onChange).not.toHaveBeenCalled();

  const ended = transactions.end(id);
  await jest.advanceTimersByTimeAsync(1000);

  await expect(ended).resolves.toEqual({ open: 0, flushedGraphs: 1, errors: [] });
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith({ changeId: '3' });
});

test('waits for changes to go quiet after the transaction ends', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();

  const { id } = transactions.begin();
  emitChange('1');
  transactions.end(id);

  await jest.advanceTimersByTimeAsync(200);
  emitChange('2');
  await jest.advanceTimersByTimeAsync(200);
  expect(onChange).not.toHaveBeenCalled();

  await jest.advanceTimersByTimeAsync(100);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalledWith({ changeId: '2' });
});

test('holds changes until every open transaction has ended', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();

  const outer = transactions.begin();
  const inner = transactions.begin();
  emitChange('1');

  await expect(transactions.end(inner.id)).resolves.toEqual({
    open: 1,
    flushedGraphs: null,
    errors: [],
  });
  await jest.advanceTimersByTimeAsync(1000);
  expect(onChange).not.toHaveBeenCalled();

  transactions.end(outer.id);
  await jest.advanceTimersByTimeAsync(1000);
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('keeps holding when a transaction begins before changes go quiet', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();

  const first = transactions.begin();
  emitChange('1');
  const firstEnded = transactions.end(first.id);
  await jest.advanceTimersByTimeAsync(100);

  const second = transactions.begin();
  await expect(firstEnded).resolves.toEqual({ open: 1, flushedGraphs: null, errors: [] });
  await jest.advanceTimersByTimeAsync(1000);
  expect(onChange).not.toHaveBeenCalled();

  transactions.end(second.id);
  await jest.advanceTimersByTimeAsync(1000);
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('delivers held changes when a transaction outlives its lease', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();

  transactions.begin({ ttlMs: 5000 });
  emitChange('1');

  await jest.advanceTimersByTimeAsync(4999);
  expect(onChange).not.toHaveBeenCalled();

  await jest.advanceTimersByTimeAsync(1000);
  expect(onChange).toHaveBeenCalledTimes(1);

  emitChange('2');
  expect(onChange).toHaveBeenCalledTimes(2);
});

test('drops the held change of a listener removed during a transaction', async () => {
  const { transactions, onChange, emitChange, unlisten } = createGatedGraph();

  const { id } = transactions.begin();
  emitChange('1');
  unlisten();

  const ended = transactions.end(id);
  await jest.advanceTimersByTimeAsync(1000);

  await expect(ended).resolves.toEqual({ open: 0, flushedGraphs: 0, errors: [] });
  expect(onChange).not.toHaveBeenCalled();
});

test('signals a resume after the listener that held a change is removed', async () => {
  const { transactions, onPause, onResume, emitChange, unlisten } = createGatedGraph();

  const { id } = transactions.begin();
  emitChange('1');
  unlisten();
  expect(onPause).toHaveBeenCalledTimes(1);

  transactions.end(id);
  await jest.advanceTimersByTimeAsync(1000);

  expect(onResume).toHaveBeenCalledTimes(1);
});

test('notifies a listener that joined the graph after its change was held', async () => {
  const { transactions, onChange, emitChange, listen } = createGatedGraph();

  const { id } = transactions.begin();
  emitChange('1');
  const onLateChange = jest.fn(async () => {});
  listen(onLateChange);

  transactions.end(id);
  await jest.advanceTimersByTimeAsync(1000);

  expect(onChange).toHaveBeenCalledWith({ changeId: '1' });
  expect(onLateChange).toHaveBeenCalledWith({ changeId: '1' });
});

test('answers when a listener does not settle', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();
  onChange.mockImplementation(() => new Promise(() => {}));

  const { id } = transactions.begin();
  emitChange('1');
  const ended = transactions.end(id);
  await jest.advanceTimersByTimeAsync(60_000);

  await expect(ended).resolves.toEqual({ open: 0, flushedGraphs: 1, errors: [] });
});

test('renews the lease of a transaction that begins again with the same id', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();

  transactions.begin({ id: 'session', ttlMs: 5000 });
  emitChange('1');
  await jest.advanceTimersByTimeAsync(4000);
  transactions.begin({ id: 'session', ttlMs: 5000 });

  await jest.advanceTimersByTimeAsync(4000);
  expect(onChange).not.toHaveBeenCalled();

  transactions.end('session');
  await jest.advanceTimersByTimeAsync(1000);
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('flushes held changes while a transaction stays open', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();

  const { id } = transactions.begin();
  emitChange('1');

  const flushed = transactions.flush();
  await jest.advanceTimersByTimeAsync(1000);
  await expect(flushed).resolves.toEqual({ open: 1, flushedGraphs: 1, errors: [] });
  expect(onChange).toHaveBeenCalledTimes(1);

  emitChange('2');
  await jest.advanceTimersByTimeAsync(1000);
  expect(onChange).toHaveBeenCalledTimes(1);

  transactions.end(id);
  await jest.advanceTimersByTimeAsync(1000);
  expect(onChange).toHaveBeenCalledTimes(2);
});

test('flushes at once when no transaction is open', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();

  await expect(transactions.flush()).resolves.toEqual({ open: 0, flushedGraphs: 0, errors: [] });

  emitChange('1');
  expect(onChange).toHaveBeenCalledTimes(1);
});

test('flushes even when a transaction begins before changes go quiet', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();

  transactions.begin({ id: 'session' });
  emitChange('1');
  const flushed = transactions.flush();
  await jest.advanceTimersByTimeAsync(100);
  transactions.begin({ id: 'session' });
  transactions.begin({ id: 'other' });
  await jest.advanceTimersByTimeAsync(1000);

  await expect(flushed).resolves.toEqual({ open: 2, flushedGraphs: 1, errors: [] });
  expect(onChange).toHaveBeenCalledTimes(1);
});

function createHmrServer() {
  const messages: { type: string; body?: unknown }[] = [];
  const hmrServer = {
    _prepareMessage: jest.fn(async () => messages.shift() ?? { type: 'update' }),
  } as unknown as MetroHmrServer<MetroHmrClient>;
  return {
    hmrServer,
    messages,
    prepareMessage: (group: object) =>
      (hmrServer._prepareMessage as (group: object) => Promise<unknown>)(group),
  };
}

const unresolvedImport = {
  type: 'error',
  body: { type: 'UnableToResolveError', message: 'Unable to resolve module ./missing' },
};

test('reports the bundling error of the update it sent', async () => {
  const { transactions, onChange, emitChange } = createGatedGraph();
  const { hmrServer, messages, prepareMessage } = createHmrServer();
  transactions.trackBundlingErrors(hmrServer);
  const ios = { clients: new Set(['ios']) };
  const android = { clients: new Set(['android']) };
  onChange.mockImplementation(async () => {
    await prepareMessage(ios);
    await prepareMessage(android);
  });

  const { id } = transactions.begin();
  emitChange('1');
  messages.push(unresolvedImport, unresolvedImport);
  const ended = transactions.end(id);
  await jest.advanceTimersByTimeAsync(1000);

  await expect(ended).resolves.toEqual({
    open: 0,
    flushedGraphs: 1,
    errors: [{ type: 'UnableToResolveError', message: 'Unable to resolve module ./missing' }],
  });
});

test('reports a bundling error until an update of its app succeeds', async () => {
  const { transactions } = createGatedGraph();
  const { hmrServer, messages, prepareMessage } = createHmrServer();
  transactions.trackBundlingErrors(hmrServer);
  const ios = { clients: new Set(['ios']) };
  const android = { clients: new Set(['android']) };

  messages.push(unresolvedImport, unresolvedImport);
  await prepareMessage(ios);
  await prepareMessage(android);
  await expect(transactions.end('expired')).resolves.toMatchObject({
    errors: [{ type: 'UnableToResolveError' }],
  });

  await prepareMessage(ios);
  android.clients.clear();
  await expect(transactions.flush()).resolves.toMatchObject({ errors: [] });
});

test('signals a pause at the first held change and a resume as delivery starts', async () => {
  const { transactions, onChange, onPause, onResume, emitChange } = createGatedGraph();
  onChange.mockImplementation(async () => {
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  const { id } = transactions.begin({ label: 'agent' });
  expect(onPause).not.toHaveBeenCalled();

  emitChange('1');
  emitChange('2');
  expect(onPause).toHaveBeenCalledTimes(1);
  expect(onPause).toHaveBeenCalledWith({ labels: ['agent'], agent: undefined });
  expect(onResume).not.toHaveBeenCalled();

  transactions.end(id);
  await jest.advanceTimersByTimeAsync(1000);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onResume).toHaveBeenCalledTimes(1);
});

test('signals no pause for a change that trails the last transaction', async () => {
  const { transactions, onChange, onPause, onResume, emitChange } = createGatedGraph();

  const { id } = transactions.begin();
  transactions.end(id);
  emitChange('1');
  await jest.advanceTimersByTimeAsync(100);
  expect(onChange).not.toHaveBeenCalled();
  expect(onPause).not.toHaveBeenCalled();

  transactions.begin({ label: 'agent' });
  expect(onPause).toHaveBeenCalledWith({ labels: ['agent'], agent: undefined });
  expect(onResume).not.toHaveBeenCalled();
});

test('updates a graph whose listener saw no change while a transaction is open', async () => {
  const { transactions, graph, emitChange } = createGatedGraph();
  const heldRevision = { id: 'held', graph };
  const updatedRevision = { id: 'updated', graph };
  const updateGraph = jest.fn(async () => ({ revision: updatedRevision, delta: { reset: false } }));
  const bundler = { updateGraph } as unknown as IncrementalBundler;
  transactions.gateGraphUpdates(bundler);
  const update = async () => (await bundler.updateGraph(heldRevision as any, false)).revision;

  emitChange('1');
  transactions.begin();
  await expect(update()).resolves.toBe(updatedRevision);
});

test('updates a graph without listeners while changes are held', async () => {
  const { transactions, graph, emitChange, unlisten } = createGatedGraph();
  const heldRevision = { id: 'held', graph };
  const updatedRevision = { id: 'updated', graph };
  const updateGraph = jest.fn(async () => ({ revision: updatedRevision, delta: { reset: false } }));
  const bundler = { updateGraph } as unknown as IncrementalBundler;
  transactions.gateGraphUpdates(bundler);
  const update = async () => (await bundler.updateGraph(heldRevision as any, false)).revision;

  transactions.begin();
  emitChange('1');
  await expect(update()).resolves.toBe(heldRevision);

  unlisten();
  await expect(update()).resolves.toBe(updatedRevision);
});

test('keeps a graph with listeners at its revision while changes are held', async () => {
  const { transactions, graph, onChange, emitChange } = createGatedGraph();
  const heldRevision = { id: 'held', graph };
  const updatedRevision = { id: 'updated', graph };
  const updateGraph = jest.fn(async () => ({ revision: updatedRevision, delta: { reset: false } }));
  const bundler = { updateGraph } as unknown as IncrementalBundler;
  transactions.gateGraphUpdates(bundler);
  const update = async () => (await bundler.updateGraph(heldRevision as any, false)).revision;

  await expect(update()).resolves.toBe(updatedRevision);

  const { id } = transactions.begin();
  emitChange('1');
  await expect(update()).resolves.toBe(heldRevision);
  expect(updateGraph).toHaveBeenCalledTimes(1);

  let deliveredRevision: unknown;
  onChange.mockImplementation(async () => {
    deliveredRevision = await update();
  });
  transactions.end(id);
  await jest.advanceTimersByTimeAsync(1000);

  expect(deliveredRevision).toBe(updatedRevision);
  await expect(update()).resolves.toBe(updatedRevision);
});

test('names the agent of a pause when the open transactions agree on one', () => {
  const { transactions, onPause, emitChange, unlisten } = createGatedGraph();

  transactions.begin({ id: 'first', agent: 'Claude' });
  transactions.begin({ id: 'second', agent: 'Claude' });
  emitChange('1');
  expect(onPause).toHaveBeenLastCalledWith({ labels: [], agent: 'Claude' });

  unlisten();
  const other = createGatedGraph();
  other.transactions.begin({ agent: 'Claude' });
  other.transactions.begin({ agent: 'Codex' });
  other.emitChange('1');
  expect(other.onPause).toHaveBeenLastCalledWith({ labels: [], agent: undefined });
});
