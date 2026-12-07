import TreeFS from '../../../lib/TreeFS';
import watchmanCrawl from '../index';
import { planQuery } from '../planQuery';

jest.mock('path', () => jest.requireActual<typeof import('path')>('path').posix);

const mockResponses = new Map<string, unknown>();
jest.mock('fb-watchman', () => ({
  Client: class {
    command(args: unknown[], callback: (error: Error | null, result: unknown) => void) {
      setImmediate(() => callback(null, mockResponses.get(args[0] as string)));
    }
    on() {}
    end() {}
  },
}));

const rootDir = '/project';

describe('watchman crawler', () => {
  test('keeps only regular files with a listed extension, and every symlink', async () => {
    const file = (name: string, type: 'f' | 'l' = 'f') => ({
      exists: true,
      mtime_ms: 42,
      name,
      size: 40,
      type,
    });
    mockResponses.set('watch-project', { watch: rootDir });
    mockResponses.set('query', {
      clock: 'c:fake-clock:2',
      files: [
        file('.env'),
        file('.env.local'),
        file('kiwi.js'),
        file('KIWI.JS'),
        file('link', 'l'),
        file('types.d.ts'),
        file('types.ts'),
        { exists: false, mtime_ms: null, name: 'OLD.JS', size: 0 },
      ],
      is_fresh_instance: false,
    });

    const { changedFiles, removedFiles } = await watchmanCrawl({
      abortSignal: null,
      computeSha1: false,
      console,
      extensions: ['js', 'env', 'd.ts'],
      ignore: () => false,
      includeSymlinks: true,
      onStatus: jest.fn(),
      previousState: {
        clocks: new Map([['', 'c:fake-clock:1']]),
        fileSystem: new TreeFS({ rootDir, processFile: () => null }),
      },
      rootDir,
      roots: [rootDir],
    });

    expect([...changedFiles.keys()].sort()).toEqual(['.env', 'kiwi.js', 'link', 'types.d.ts']);
    // Removals aren't filtered, so that a stale entry is removed.
    expect(removedFiles).toEqual(new Set(['OLD.JS']));
  });
});

describe('planQuery', () => {
  test.each([[false], [true]])(
    'queries by the last segment of each extension (includeSymlinks: %s)',
    (includeSymlinks) => {
      const { query } = planQuery({
        since: 'clock',
        directoryFilters: [],
        extensions: ['js', 'd.ts', 'ts', 'env.local'],
        includeSha1: false,
        includeSymlinks,
      });

      expect(JSON.stringify(query.expression)).toContain(
        JSON.stringify(['suffix', ['js', 'ts', 'local']])
      );
    }
  );
});
