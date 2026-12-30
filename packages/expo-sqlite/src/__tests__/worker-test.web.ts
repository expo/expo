import { TextDecoder, TextEncoder } from 'util';

import type * as SQLiteModule from '../index';

// The first test also compiles wa-sqlite.js, which is large.
jest.setTimeout(30_000);

jest.mock('expo/devtools', () => ({
  getDevToolsPluginClientAsync: jest.fn(),
}));

// The real SQLite. Jest cannot fetch the wasm file, so read it from disk.
jest.mock('../../web/wa-sqlite/wa-sqlite.wasm', () => 'wa-sqlite.wasm');
jest.mock('../../web/wa-sqlite/wa-sqlite', () => {
  const { default: createModule } = jest.requireActual('../../web/wa-sqlite/wa-sqlite');
  const { readFileSync } = jest.requireActual('fs');
  const { join } = jest.requireActual('path');
  const wasm = readFileSync(join(__dirname, '../../web/wa-sqlite/wa-sqlite.wasm'));
  const instantiateWasm = (
    imports: WebAssembly.Imports,
    onInstance: (instance: WebAssembly.Instance) => void
  ) => {
    WebAssembly.instantiate(wasm, imports).then(({ instance }) => onInstance(instance));
  };
  return { __esModule: true, default: () => createModule({ instantiateWasm }) };
});

// Jest has no OPFS, so the database files are in memory.
jest.mock('../../web/wa-sqlite/AccessHandlePoolVFS', () => {
  const { MemoryVFS } = jest.requireActual('../../web/wa-sqlite/MemoryVFS');
  const create = async (name: string, module: unknown) => {
    // Opening the files takes more than one task, as in a browser.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return new MemoryVFS(name, module);
  };
  return { AccessHandlePoolVFS: { create } };
});

/** Runs `web/worker.ts` in this process. Each message is a task of its own, as in a browser. */
class InProcessWorker {
  private listeners: ((event: { data: unknown }) => void)[] = [];
  private scope = {
    onmessage: (_event: { data: unknown }) => {},
    postMessage: (data: unknown) => {
      setTimeout(() => this.listeners.forEach((listener) => listener({ data })), 0);
    },
  };

  constructor() {
    Object.defineProperty(globalThis, 'self', { configurable: true, value: this.scope });
    require('../../web/worker');
  }

  postMessage(data: unknown): void {
    setTimeout(() => this.scope.onmessage({ data }), 0);
  }

  addEventListener(_type: 'message', listener: (event: { data: unknown }) => void): void {
    this.listeners.push(listener);
  }
}

// The Node project also runs `.web` tests to cover server rendering, where there is no worker.
const describeWeb = typeof window !== 'undefined' ? describe : describe.skip;

describeWeb('SQLite web worker', () => {
  let SQLite: typeof SQLiteModule;

  beforeEach(() => {
    // jsdom has no TextEncoder.
    Object.assign(globalThis, { TextEncoder, TextDecoder, Worker: InProcessWorker });
    // `registerWebModule` caches the instance globally, which would keep the worker from the previous test.
    delete (globalThis as any).expo?.modules?.SQLiteModule;
    jest.resetModules();
    SQLite = require('../index');
  });

  it('should give each database its own connection when two open at the same time', async () => {
    const [a, b] = await Promise.all([
      SQLite.openDatabaseAsync('a.db'),
      SQLite.openDatabaseAsync('b.db'),
    ]);
    await a.execAsync('CREATE TABLE only_in_a (id INTEGER)');
    expect(await b.getAllAsync('SELECT name FROM sqlite_master')).toEqual([]);
  });

  it('should share one connection when a database opens twice at the same time', async () => {
    const [first, second] = await Promise.all([
      SQLite.openDatabaseAsync('a.db'),
      SQLite.openDatabaseAsync('a.db'),
    ]);
    await first.execAsync('CREATE TEMP TABLE only_in_this_connection (id INTEGER)');
    expect(await second.getAllAsync('SELECT * FROM only_in_this_connection')).toEqual([]);
    await first.closeAsync();
    await second.closeAsync();
  });

  it('should open a database when another one fails to open at the same time', async () => {
    const { AccessHandlePoolVFS } = require('../../web/wa-sqlite/AccessHandlePoolVFS');
    jest.spyOn(AccessHandlePoolVFS, 'create').mockRejectedValueOnce(new Error('Files are locked'));
    const opens = await Promise.allSettled([
      SQLite.openDatabaseAsync('a.db'),
      SQLite.openDatabaseAsync('b.db'),
    ]);
    expect(opens.map(({ status }) => status)).toEqual(['rejected', 'fulfilled']);
  });

  it('should import each asset into its own database when two import at the same time', async () => {
    const assets: Record<string, Uint8Array> = {};
    for (const name of ['a', 'b']) {
      const source = await SQLite.openDatabaseAsync(':memory:', { useNewConnection: true });
      await source.execAsync(`CREATE TABLE only_in_${name} (id INTEGER)`);
      assets[name] = await source.serializeAsync();
    }
    // In Safari, two downloads can end in the same task.
    const downloaded = new Promise((resolve) => setTimeout(resolve, 20));
    const fetch = async (name: string) => {
      await downloaded;
      return { ok: true, arrayBuffer: async () => assets[name] };
    };
    Object.assign(globalThis, { fetch });
    const { SQLiteModule } = (globalThis as any).expo.modules;
    await Promise.all([
      SQLiteModule.importAssetDatabaseAsync('a.db', 'a', true),
      SQLiteModule.importAssetDatabaseAsync('b.db', 'b', true),
    ]);
    const a = await SQLite.openDatabaseAsync('a.db');
    const b = await SQLite.openDatabaseAsync('b.db');
    expect(await a.getAllAsync('SELECT name FROM sqlite_master')).toEqual([{ name: 'only_in_a' }]);
    expect(await b.getAllAsync('SELECT name FROM sqlite_master')).toEqual([{ name: 'only_in_b' }]);
  });
});
