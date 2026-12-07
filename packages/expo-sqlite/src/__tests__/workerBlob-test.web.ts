const { SQLITE_BLOB, SQLITE_DONE, SQLITE_ROW } = jest.requireActual<Record<string, number>>(
  '../../web/wa-sqlite/sqlite-constants'
);

const ROW_BLOBS = [
  [1, 2, 3],
  [4, 5, 6, 7],
  [8, 9],
];

// SQLite reuses its memory between steps, so each step overwrites the bytes of the previous row.
function mockSQLiteAPI() {
  const heap = new Uint8Array(1024);
  const blobOffset = 64;
  const pendingRows = [...ROW_BLOBS];
  let currentRow: number[] = [];
  return {
    vfs_register: () => {},
    open_v2: async () => 1,
    statements: () => ({
      [Symbol.asyncIterator]: () => ({
        next: async () => ({ value: 2, done: false }),
        return: async () => ({ value: undefined, done: true }),
      }),
    }),
    step: async () => {
      const row = pendingRows.shift();
      if (row == null) return SQLITE_DONE;
      currentRow = row;
      heap.fill(0);
      heap.set(currentRow, blobOffset);
      return SQLITE_ROW;
    },
    column_count: () => 1,
    column_type: () => SQLITE_BLOB,
    column_blob: () => heap.subarray(blobOffset, blobOffset + currentRow.length),
  };
}

jest.mock('../../web/wa-sqlite/wa-sqlite', () => ({
  __esModule: true,
  default: jest.fn(async () => ({})),
}));
jest.mock('../../web/wa-sqlite/wa-sqlite.wasm', () => '', { virtual: true });
jest.mock('../../web/wa-sqlite/sqlite-api', () => ({
  ...jest.requireActual('../../web/wa-sqlite/sqlite-api'),
  Factory: () => mockSQLiteAPI(),
}));
jest.mock('../../web/wa-sqlite/AccessHandlePoolVFS', () => ({
  AccessHandlePoolVFS: { create: async () => ({ close: async () => {} }) },
}));
jest.mock('../../web/wa-sqlite/MemoryVFS', () => ({
  MemoryVFS: { create: async () => ({ close: () => {} }) },
}));

type WorkerScope = {
  postMessage: jest.Mock;
  onmessage: (event: { data: object }) => Promise<void>;
};

function loadWorker(): WorkerScope {
  const scope = { postMessage: jest.fn() } as unknown as WorkerScope;
  Object.defineProperty(globalThis, 'self', { configurable: true, value: scope });
  jest.isolateModules(() => {
    // `web/` is outside this tsconfig's rootDir, so load it untyped.
    require('../../web/worker');
  });
  return scope;
}

let messageId = 0;
async function send(scope: WorkerScope, type: string, data: object) {
  const id = messageId++;
  await scope.onmessage({ data: { id, type, data, isSync: false } });
  const reply = scope.postMessage.mock.calls.map(([message]) => message).find((m) => m.id === id);
  if (reply == null) throw new Error(`The worker sent no reply to the '${type}' message.`);
  if (reply.error) throw new Error(reply.error);
  return reply.result;
}

describe('worker getAll with BLOB columns', () => {
  it('returns each row with its own BLOB bytes in a buffer of its own size', async () => {
    const scope = loadWorker();
    await send(scope, 'open', { nativeDatabaseId: 1, databasePath: ':memory:', options: {} });
    await send(scope, 'prepare', {
      nativeDatabaseId: 1,
      nativeStatementId: 1,
      source: 'SELECT data FROM t',
    });

    const rows: [Uint8Array][] = await send(scope, 'getAll', {
      nativeDatabaseId: 1,
      nativeStatementId: 1,
    });

    expect(rows.map(([blob]) => Array.from(blob))).toEqual(ROW_BLOBS);
    for (const [blob] of rows) {
      expect(blob.byteOffset).toBe(0);
      expect(blob.buffer.byteLength).toBe(blob.byteLength);
    }
  });
});
