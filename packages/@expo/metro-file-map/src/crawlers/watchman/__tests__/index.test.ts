import TreeFS from '../../../lib/TreeFS';
import watchmanCrawl from '../index';
import { planQuery } from '../planQuery';

jest.mock('path', () => jest.requireActual<typeof import('path')>('path').posix);

// By command, a response or a function of the command's arguments.
const mockResponses = new Map<string, unknown>();
const mockCommands: unknown[][] = [];
jest.mock('fb-watchman', () => ({
  Client: class {
    command(args: unknown[], callback: (error: Error | null, result: unknown) => void) {
      mockCommands.push(args);
      const response = mockResponses.get(args[0] as string);
      setImmediate(() =>
        callback(null, typeof response === 'function' ? response(args) : response)
      );
    }
    on() {}
    end() {}
  },
}));

beforeEach(() => {
  mockResponses.clear();
  mockCommands.length = 0;
});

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

describe('watchman crawler with additionalFiles', () => {
  test('includes listed files under a crawled root, whatever their extension', async () => {
    const file = (name: string) => ({ exists: true, mtime_ms: 1, name, size: 1, type: 'f' });
    // Two crawled roots under one watch root, and a third root under another
    const watchProjects: Record<string, { watch: string; relative_path: string }> = {
      '/roots/root1/project1': { watch: '/roots/root1', relative_path: 'project1' },
      '/roots/root1/project3': { watch: '/roots/root1', relative_path: 'project3' },
      '/roots/root2/project2': { watch: '/roots/root2', relative_path: 'project2' },
    };
    mockResponses.set('watch-project', (args: unknown[]) => watchProjects[args[1] as string]);
    mockResponses.set('query', (args: unknown[]) =>
      args[1] === '/roots/root1'
        ? {
            clock: 'c:root1:1',
            files: [
              file('project1/.env'),
              file('project1/.env.local'),
              file('project1/index.js'),
              file('project3/.env'),
              file('project3/.env.local'),
            ],
          }
        : { clock: 'c:root2:1', files: [] }
    );

    const { changedFiles } = await watchmanCrawl({
      abortSignal: null,
      additionalFiles: [
        '/roots/root1/project1/.env',
        '/roots/root1/project3/.env',
        // Under a watch root, but not under a crawled root
        '/roots/root2/other/.env',
      ],
      computeSha1: false,
      console,
      extensions: ['js'],
      ignore: () => false,
      includeSymlinks: true,
      onStatus: jest.fn(),
      previousState: {
        clocks: new Map(),
        fileSystem: new TreeFS({ rootDir: '/roots', processFile: () => null }),
      },
      rootDir: '/roots',
      roots: Object.keys(watchProjects),
    });

    expect([...changedFiles.keys()].sort()).toEqual([
      'root1/project1/.env',
      'root1/project1/index.js',
      'root1/project3/.env',
    ]);
    const expressions = new Map(
      mockCommands
        .filter(([command]) => command === 'query')
        .map(([, root, query]) => [root, JSON.stringify((query as any).expression)])
    );
    expect(expressions.get('/roots/root1')).toContain(
      JSON.stringify(['name', ['project1/.env', 'project3/.env'], 'wholename'])
    );
    expect(expressions.get('/roots/root2')).not.toContain('wholename');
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

describe('planQuery with additionalFiles', () => {
  const additionalFiles = ['app/.env', 'app/.env.local'];
  const includedFileTerm = ['anyof', ['suffix', ['js']], ['name', additionalFiles, 'wholename']];

  test('plans an "all" query, not "suffix", when files are listed', () => {
    const { query, queryGenerator } = planQuery({
      since: null,
      directoryFilters: [],
      extensions: ['js'],
      additionalFiles,
      includeSha1: false,
      includeSymlinks: false,
    });
    expect(queryGenerator).toBe('all');
    expect(query).toEqual({
      expression: ['allof', ['type', 'f'], includedFileTerm],
      fields: ['name', 'exists', 'mtime_ms', 'size'],
    });
  });

  test('plans an "all" query that matches listed files and symlinks', () => {
    const { query, queryGenerator } = planQuery({
      since: null,
      directoryFilters: [],
      extensions: ['js'],
      additionalFiles,
      includeSha1: false,
      includeSymlinks: true,
    });
    expect(queryGenerator).toBe('all');
    expect(query).toEqual({
      expression: ['anyof', ['allof', ['type', 'f'], includedFileTerm], ['type', 'l']],
      fields: ['name', 'exists', 'mtime_ms', 'size', 'type'],
    });
  });
});
