import { vol } from 'memfs';

import * as Log from '../../../../log';
import { stripAnsi } from '../../../../utils/ansi';
import {
  getAppRouterRelativeEntryPath,
  getApiRoutesForDirectory,
  getMiddlewareForDirectory,
  getRouterDirectoryModuleIdWithManifest,
  isApiRoutesEnabled,
  warnInvalidWebOutput,
} from '../router';

jest.mock('resolve-from');
jest.mock('../../../../log');

afterEach(() => {
  vol.reset();
});

describe(warnInvalidWebOutput, () => {
  it('warns once with both ways to handle disabled API routes', () => {
    warnInvalidWebOutput();
    warnInvalidWebOutput();
    expect(Log.warn).toHaveBeenCalledTimes(1);
    expect(stripAnsi(jest.mocked(Log.warn).mock.calls[0]?.[0])).toContain(
      'API routes are disabled. Remove the API routes or set apiRoutes: true in the expo-router config plugin to enable them.'
    );
  });
});

describe(isApiRoutesEnabled, () => {
  it.each(['static', 'server'] as const)('checks explicit values with %s output', (output) => {
    for (const [apiRoutes, expected] of [
      [true, true],
      [false, false],
      ['false', false],
      ['true', false],
      [1, false],
    ]) {
      expect(
        isApiRoutesEnabled({
          name: 'test',
          slug: 'test',
          web: { output },
          extra: { router: { apiRoutes } },
        })
      ).toBe(expected);
    }
  });

  it.each(['static', 'server'] as const)('preserves the default for %s output', (output) => {
    expect(isApiRoutesEnabled({ name: 'test', slug: 'test', web: { output } })).toBe(
      output === 'server'
    );
  });
});

describe(getAppRouterRelativeEntryPath, () => {
  it(`returns undefined when the expo-router package cannot be resolved`, () => {
    vol.fromJSON(
      {
        'node_modules/expo/package.json': '{}',
      },
      '/'
    );

    expect(getAppRouterRelativeEntryPath('/')).toBe('../../app');
  });

  it(`returns the relative path when the file exists`, () => {
    vol.fromJSON(
      {
        'node_modules/expo-router/entry.js': 'export default () => {}',
      },
      '/'
    );
    expect(getAppRouterRelativeEntryPath('/')).toBe('../../app');
  });
  it(`returns the relative path when the file exists in a monorepo`, () => {
    vol.fromJSON(
      {
        'apps/demo/package.json': '{}',
        'package/expo-router/entry.js': 'export default () => {}',
      },
      '/'
    );
    expect(getAppRouterRelativeEntryPath('/apps/demo/')).toBe('../../app');
  });
});

describe(getRouterDirectoryModuleIdWithManifest, () => {
  const exp = (root?: string): any => ({ extra: root != null ? { router: { root } } : undefined });

  it('returns the configured relative root', () => {
    expect(getRouterDirectoryModuleIdWithManifest('/project', exp('./src/routes'))).toBe(
      './src/routes'
    );
  });

  it('returns an absolute root that is inside the project', () => {
    expect(getRouterDirectoryModuleIdWithManifest('/project', exp('/project/routes'))).toBe(
      '/project/routes'
    );
  });

  it('falls back to autodetection when no root is configured', () => {
    vol.fromJSON({ 'app/index.tsx': '' }, '/project');
    expect(getRouterDirectoryModuleIdWithManifest('/project', exp())).toBe('app');
  });

  it('throws when the configured root traverses out of the project', () => {
    expect(() => getRouterDirectoryModuleIdWithManifest('/project', exp('../sibling/app'))).toThrow(
      /outside the project root/
    );
  });

  it('throws when the configured root is an absolute path outside the project', () => {
    expect(() => getRouterDirectoryModuleIdWithManifest('/project', exp('/random/value'))).toThrow(
      /outside the project root/
    );
  });
});

describe(getApiRoutesForDirectory, () => {
  it('returns api routes by glob pattern', async () => {
    vol.fromJSON(
      {
        'app/test.tsx': 'export default () => {}',
        'app/test+api.tsx': 'export default () => {}',
        'app/nested/route+api.tsx': 'export default () => {}',
        'app/.well-known/test+api.tsx': 'export default () => {}',
      },
      '/project'
    );
    expect((await getApiRoutesForDirectory('/project/app')).sort()).toEqual([
      '/project/app/.well-known/test+api.tsx',
      '/project/app/nested/route+api.tsx',
      '/project/app/test+api.tsx',
    ]);
  });
});

describe(getMiddlewareForDirectory, () => {
  it('returns null when no middleware files exist', async () => {
    vol.fromJSON(
      {
        'app/test.tsx': 'export default () => {}',
        'app/index.tsx': 'export default () => {}',
      },
      '/project'
    );
    await expect(getMiddlewareForDirectory('/project/app', 'development')).resolves.toBeNull();
  });

  it('returns the middleware file when only one exists', async () => {
    vol.fromJSON(
      {
        'app/+middleware.ts': 'export default () => {}',
        'app/index.tsx': 'export default () => {}',
      },
      '/project'
    );
    await expect(getMiddlewareForDirectory('/project/app', 'development')).resolves.toBe(
      '/project/app/+middleware.ts'
    );
  });

  describe('in development', () => {
    it('throws an error when multiple middleware files exist in development', async () => {
      vol.fromJSON(
        {
          'app/+middleware.ts': 'export default () => {}',
          'app/+middleware.js': 'export default () => {}',
          'app/index.tsx': 'export default () => {}',
        },
        '/project'
      );

      await expect(getMiddlewareForDirectory('/project/app', 'development')).rejects.toThrow(
        'Only one middleware file is allowed. Keep one of the conflicting files: "./+middleware.js" or "./+middleware.ts"'
      );
    });

    it('detects conflicts between different extensions', async () => {
      vol.fromJSON(
        {
          'app/+middleware.tsx': 'export default () => {}',
          'app/+middleware.jsx': 'export default () => {}',
          'app/index.tsx': 'export default () => {}',
        },
        '/project'
      );

      await expect(getMiddlewareForDirectory('/project/app', 'development')).rejects.toThrow(
        'Only one middleware file is allowed. Keep one of the conflicting files: "./+middleware.jsx" or "./+middleware.tsx"'
      );
    });
  });

  describe('in production', () => {
    it('returns the first middleware file in production when multiple exist', async () => {
      vol.fromJSON(
        {
          'app/+middleware.ts': 'export default () => {}',
          'app/+middleware.js': 'export default () => {}',
          'app/index.tsx': 'export default () => {}',
        },
        '/project'
      );

      const result = await getMiddlewareForDirectory('/project/app', 'production');
      expect(result).toBeTruthy();
      expect(result).toMatch('/project/app/+middleware.ts');
    });
  });
});
