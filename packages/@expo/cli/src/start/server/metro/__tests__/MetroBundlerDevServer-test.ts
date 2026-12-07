import { getConfig } from '@expo/config';
import type { ChangeEvent } from '@expo/metro/metro-file-map/flow-types';
import { vol } from 'memfs';

import type { ExportAssetMap } from '../../../../export/saveAssets';
import type { BundlerStartOptions } from '../../BundlerDevServer';
import { getPlatformBundlers } from '../../platformBundlers';
import { MetroBundlerDevServer } from '../MetroBundlerDevServer';
import { instantiateMetroAsync } from '../instantiateMetro';
import { warnInvalidWebOutput } from '../router';
import { observeAnyFileChanges } from '../waitForMetroToObserveTypeScriptFile';

jest.mock('../waitForMetroToObserveTypeScriptFile', () => ({
  observeAnyFileChanges: jest.fn(),
}));
jest.mock('../router', () => {
  return {
    ...jest.requireActual<any>('../router'),
    // Prevent memoization between tests
    hasWarnedAboutApiRoutes() {
      return false;
    },
    warnInvalidWebOutput: jest.fn(),
  };
});
jest.mock('@expo/config', () => ({
  getConfig: jest.fn(() => ({
    pkg: {},
    exp: {
      sdkVersion: '45.0.0',
      name: 'my-app',
      slug: 'my-app',
    },
  })),
}));
jest.mock('../instantiateMetro', () => ({
  instantiateMetroAsync: jest.fn(async () => ({
    metro: { _config: {}, _bundler: {} },
    middleware: { use: jest.fn() },
    server: { listen: jest.fn(), close: jest.fn() },
  })),
}));

jest.mock('../../middleware/mutations');
jest.mock('../../../../log');

beforeEach(() => {
  vol.reset();
});

async function getStartedDevServer(options: Partial<BundlerStartOptions> = {}) {
  const devServer = new MetroBundlerDevServer(
    '/',
    getPlatformBundlers('/', { web: { bundler: 'metro' } })
  );
  devServer['getAvailablePortAsync'] = jest.fn(() => Promise.resolve(3000));
  // Tested in the superclass
  devServer['postStartAsync'] = jest.fn(async () => {});
  devServer['startImplementationAsync'] = jest.fn(devServer['startImplementationAsync']);
  await devServer.startAsync({ location: {}, ...options });
  return devServer;
}

describe('startAsync', () => {
  it(`starts metro`, async () => {
    const devServer = await getStartedDevServer();

    expect(devServer['postStartAsync']).toHaveBeenCalled();

    expect(devServer.getInstance()).toEqual({
      location: {
        host: 'localhost',
        port: expect.any(Number),
        protocol: 'http',
        url: expect.stringMatching(/http:\/\/localhost:\d+/),
      },
      middleware: {
        use: expect.any(Function),
      },
      server: {
        close: expect.any(Function),
        listen: expect.any(Function),
      },
    });

    expect(instantiateMetroAsync).toHaveBeenCalled();
  });

  it(`listens on 127.0.0.1 with --localhost`, async () => {
    const devServer = await getStartedDevServer({ location: { hostType: 'localhost' } });

    expect(instantiateMetroAsync).toHaveBeenLastCalledWith(
      devServer,
      expect.objectContaining({ host: '127.0.0.1' }),
      expect.anything()
    );
  });
});

describe('API Route output warning', () => {
  beforeEach(() => {
    vol.reset();
    jest.mocked(getConfig).mockClear();
    jest.mocked(warnInvalidWebOutput).mockClear();
  });

  async function mockMetroStatic({ routerRoot }: { routerRoot?: string } = {}) {
    vol.fromJSON(
      {
        'node_modules/expo-router/package.json': JSON.stringify({}),
      },
      '/'
    );
    jest.mocked(getConfig).mockReturnValue({
      // @ts-expect-error
      exp: {
        web: {
          bundler: 'metro',
          output: 'static',
        },
        extra: routerRoot != null ? { router: { root: routerRoot } } : undefined,
      },
    });
  }
  async function setupDevServer() {
    let pCallback: ((events: ChangeEvent) => void | Promise<void>) | null = null;
    jest
      .mocked(observeAnyFileChanges)
      .mockClear()
      .mockImplementationOnce((server, callback) => {
        pCallback = callback;
        return jest.fn();
      });
    const devServer = await getStartedDevServer();

    expect(devServer['postStartAsync']).toHaveBeenCalled();
    expect(devServer['startImplementationAsync']).toHaveBeenCalled();

    expect(observeAnyFileChanges).toHaveBeenCalled();
    expect(pCallback).toBeDefined();
    return pCallback!;
  }

  it(`warns when output is not server and an API route is created`, async () => {
    mockMetroStatic();
    const callback = await setupDevServer();
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [['app/foo+api.ts', { isSymlink: false }]],
        modifiedFiles: [],
        removedFiles: [],
      },
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).toHaveBeenCalled();
  });

  it(`warns when an API route is created under a router root with a trailing slash`, async () => {
    mockMetroStatic({ routerRoot: 'src/app/' });
    const callback = await setupDevServer();
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [['src/app/foo+api.ts', { isSymlink: false }]],
        modifiedFiles: [],
        removedFiles: [],
      },
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).toHaveBeenCalled();
  });

  it(`does not warn about invalid output when API route is being deleted`, async () => {
    mockMetroStatic();
    const callback = await setupDevServer();
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [],
        modifiedFiles: [],
        removedFiles: [['app/foo+api.ts', { isSymlink: false }]],
      },
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).not.toHaveBeenCalled();

    // Sanity to ensure test works — adding an API route should warn.
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [['app/foo+api.ts', { isSymlink: false }]],
        modifiedFiles: [],
        removedFiles: [],
      },
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).toHaveBeenCalled();
  });

  it(`does not warn about invalid output when file is not a valid API route`, async () => {
    mockMetroStatic();
    const callback = await setupDevServer();
    callback({
      changes: {
        addedDirectories: [],
        removedDirectories: [],
        addedFiles: [['app/foo.ts', { isSymlink: false }]],
        modifiedFiles: [],
        removedFiles: [],
      },
      rootDir: '/',
    });
    expect(warnInvalidWebOutput).not.toHaveBeenCalled();
  });

  it.each([['../other/foo+api.js'], ['apple/foo+api.js']])(
    `does not warn about invalid output when file is outside of routes directory (%s)`,
    async (filePath) => {
      mockMetroStatic();
      const callback = await setupDevServer();
      callback({
        changes: {
          addedDirectories: [],
          removedDirectories: [],
          addedFiles: [[filePath, { isSymlink: false }]],
          modifiedFiles: [],
          removedFiles: [],
        },
        rootDir: '/',
      });
      expect(warnInvalidWebOutput).not.toHaveBeenCalled();
    }
  );
});

describe('exportServerRouteAsync', () => {
  it('rewrites only the trailing source map directive', async () => {
    // https://github.com/expo/expo/issues/47960
    const devServer = new MetroBundlerDevServer(
      '/',
      getPlatformBundlers('/', { web: { bundler: 'metro' } })
    );
    const files: ExportAssetMap = new Map();

    const src = [
      `const n='This is string data, not a comment.\\n//# sourceMappingURL=embedded.js.map\\nEnd of data.';`,
      '//# sourceMappingURL=index.map',
    ].join('\n');

    await devServer['exportServerRouteAsync']({
      contents: {
        src,
        map: JSON.stringify({ version: 3, sources: [], names: [], mappings: '' }),
      },
      artifactFilename: '_expo/server/render.js',
      files,
      includeSourceMaps: true,
      descriptor: {},
    });

    expect(files.get('_expo/server/render.js')?.contents).toBe(
      [
        `const n='This is string data, not a comment.\\n//# sourceMappingURL=embedded.js.map\\nEnd of data.';`,
        '//# sourceMappingURL=render.js.map',
      ].join('\n')
    );
    expect(files.has('_expo/server/render.js.map')).toBe(true);
  });
});
