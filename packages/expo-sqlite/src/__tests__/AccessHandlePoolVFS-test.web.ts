const { AccessHandlePoolVFS } = require('../../web/wa-sqlite/AccessHandlePoolVFS');

const describeWeb = typeof window !== 'undefined' ? describe : describe.skip;

describeWeb('AccessHandlePoolVFS', () => {
  afterEach(() => {
    delete (globalThis.navigator as unknown as { storage?: unknown }).storage;
    jest.restoreAllMocks();
  });

  it('should close access handles that opened when another file is locked', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const accessHandle = {
      close: jest.fn(),
      read: jest.fn(() => 0),
      write: jest.fn(),
      flush: jest.fn(),
      truncate: jest.fn(),
    };
    let releaseFirst: (handle: typeof accessHandle) => void = () => {};
    const firstOpened = new Promise<typeof accessHandle>((resolve) => {
      releaseFirst = resolve;
    });
    const directory = {
      async *[Symbol.asyncIterator]() {
        yield ['pool-a', { kind: 'file', createSyncAccessHandle: () => firstOpened }];
        yield [
          'pool-b',
          {
            kind: 'file',
            createSyncAccessHandle: () => Promise.reject(new Error('locked')),
          },
        ];
      },
    };
    Object.defineProperty(globalThis.navigator, 'storage', {
      configurable: true,
      value: {
        getDirectory: async () => ({
          getDirectoryHandle: async () => directory,
        }),
      },
    });

    const created = AccessHandlePoolVFS.create('expo-sqlite', {});
    // The rejected open fails the pool while the other open is still pending.
    await new Promise((resolve) => setTimeout(resolve, 0));
    releaseFirst(accessHandle);
    await expect(created).rejects.toThrow(/locked/);
    expect(accessHandle.close).toHaveBeenCalledTimes(1);
  });

  it('should reserve capacity by truncating pool files up and back', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    let size = 4096;
    const accessHandle = {
      close: jest.fn(),
      read: jest.fn(() => 0),
      write: jest.fn(),
      flush: jest.fn(),
      getSize: jest.fn(() => size),
      truncate: jest.fn((n: number) => {
        size = n;
      }),
    };
    const directory = {
      async *[Symbol.asyncIterator]() {
        yield ['pool-a', { kind: 'file', createSyncAccessHandle: async () => accessHandle }];
      },
    };
    Object.defineProperty(globalThis.navigator, 'storage', {
      configurable: true,
      value: {
        getDirectory: async () => ({
          getDirectoryHandle: async () => directory,
        }),
      },
    });

    const vfs = await AccessHandlePoolVFS.create('expo-sqlite', {});
    accessHandle.truncate.mockClear();

    const reserve = 4 * 1024 * 1024;
    vfs.reserveCapacity(reserve);
    expect(accessHandle.truncate.mock.calls).toEqual([[4096 + reserve], [4096]]);
    expect(size).toBe(4096);

    // Capacity is already granted, so reserving again does nothing
    // until the file grows close to the reserved size.
    vfs.reserveCapacity(reserve);
    expect(accessHandle.truncate).toHaveBeenCalledTimes(2);

    size = 4096 + reserve;
    vfs.reserveCapacity(reserve);
    expect(accessHandle.truncate.mock.calls.slice(2)).toEqual([
      [4096 + 2 * reserve],
      [4096 + reserve],
    ]);
  });

  it('should not throw when reserving capacity fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const accessHandle = {
      close: jest.fn(),
      // Empty header with a valid digest, so opening the pool does not
      // truncate the file before reserveCapacity is called.
      read: jest.fn((buffer: Uint8Array | Uint32Array, { at }: { at: number }) => {
        buffer.fill(0);
        if (at === 516 && buffer instanceof Uint32Array) {
          buffer[0] = 0xfecc5f80;
          buffer[1] = 0xaccec037;
        }
        return buffer.byteLength;
      }),
      write: jest.fn(),
      flush: jest.fn(),
      getSize: jest.fn(() => 4096),
      truncate: jest.fn(() => {
        throw new Error('quota exceeded');
      }),
    };
    const directory = {
      async *[Symbol.asyncIterator]() {
        yield ['pool-a', { kind: 'file', createSyncAccessHandle: async () => accessHandle }];
      },
    };
    Object.defineProperty(globalThis.navigator, 'storage', {
      configurable: true,
      value: {
        getDirectory: async () => ({
          getDirectoryHandle: async () => directory,
        }),
      },
    });

    const vfs = await AccessHandlePoolVFS.create('expo-sqlite', {});
    expect(() => vfs.reserveCapacity(4 * 1024 * 1024)).not.toThrow();
  });
});
