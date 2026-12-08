import { Cache } from '@expo/metro/metro-cache';
import { getDefaultConfig as getDefaultMetroConfig, mergeConfig } from '@expo/metro/metro-config';
import { vol } from 'memfs';
import os from 'os';
import path from 'path';

import {
  getDefaultConfig,
  createStableModuleIdFactory,
  type MetroConfig,
} from '../ExpoMetroConfig';
import { FileStore } from '../binary-file-store';

const projectRoot = '/';
const consoleError = console.error;

function mockProject() {
  vol.fromJSON(
    {
      'package.json': JSON.stringify({
        name: 'hello-world',
        private: true,
      }),
      'node_modules/react-native/package.json': '',
      'node_modules/react-native/node_modules/metro-runtime/package.json': '',
      'node_modules/react-native/node_modules/metro-runtime/src/modules/asyncRequire.js': '',
      'node_modules/metro-react-native-babel-transformer/package.json': '',
    },
    projectRoot
  );
}
describe(getDefaultConfig, () => {
  beforeEach(() => {
    delete process.env.EXPO_METRO_CACHE_RESTORE_DIR;
    delete process.env.EXPO_METRO_CACHE_OUTPUT_DIR;
    mockProject();
  });
  afterEach(() => {
    delete process.env.EXPO_METRO_CACHE_RESTORE_DIR;
    delete process.env.EXPO_METRO_CACHE_OUTPUT_DIR;
    vol.reset();
  });
  afterAll(() => {
    console.error = consoleError;
  });

  it.each([undefined, ''])('keeps the default store with cache root=%s', (root) => {
    if (root !== undefined) {
      process.env.EXPO_METRO_CACHE_RESTORE_DIR = root;
      process.env.EXPO_METRO_CACHE_OUTPUT_DIR = root;
    }
    const stores = getDefaultConfig(projectRoot).cacheStores;
    expect(stores).toHaveLength(1);
    expect(Array.isArray(stores) && stores[0]).toBeInstanceOf(FileStore);
  });

  it.each([undefined, '/cache/restored'])(
    'uses the default directory without output, with restored=%s',
    async (restoredRoot) => {
      if (restoredRoot) {
        process.env.EXPO_METRO_CACHE_RESTORE_DIR = restoredRoot;
      }
      const stores = getDefaultConfig(projectRoot).cacheStores;
      if (!Array.isArray(stores) || !stores[0]) {
        throw new Error('Expected a non-empty array of cache stores');
      }
      expect(stores).toHaveLength(1);
      expect(stores[0]).toBeInstanceOf(FileStore);
      const key = Buffer.from('aabb', 'hex');
      const value = Buffer.from('module');
      await stores[0].set(key, value);
      const defaultStore = new FileStore({ root: path.join(os.tmpdir(), 'metro-cache') });
      expect(await defaultStore.get(key)).toEqual(value);
    }
  );

  it('uses output alone for regular file store reads and writes', async () => {
    process.env.EXPO_METRO_CACHE_OUTPUT_DIR = '/cache/custom';
    const fileStore = new FileStore({ root: '/cache/custom' });
    const key = Buffer.from('aabb', 'hex');
    const value = Buffer.from('module');
    await fileStore.set(key, value);
    const stores = getDefaultConfig(projectRoot).cacheStores;
    if (!Array.isArray(stores) || !stores[0]) {
      throw new Error('Expected a non-empty array of cache stores');
    }
    expect(stores).toHaveLength(1);
    expect(stores[0]).toBeInstanceOf(FileStore);
    expect(await stores[0].get(key)).toEqual(value);
    const updated = Buffer.from('updated module');
    await stores[0].set(key, updated);
    expect(await fileStore.get(key)).toEqual(updated);
  });

  it('collects restored hits and new transforms without unused restored entries', async () => {
    process.env.EXPO_METRO_CACHE_RESTORE_DIR = '/cache/restored';
    process.env.EXPO_METRO_CACHE_OUTPUT_DIR = '/cache/output';
    const restored = new FileStore<Buffer>({ root: '/cache/restored' });
    const output = new FileStore<Buffer>({ root: '/cache/output' });
    const reusedKey = Buffer.from('aabb', 'hex');
    const unusedKey = Buffer.from('aacc', 'hex');
    const newKey = Buffer.from('aadd', 'hex');
    const reusedValue = Buffer.from('unchanged module');
    const newValue = Buffer.from('changed module');
    await restored.set(reusedKey, reusedValue);
    await restored.set(unusedKey, Buffer.from('unused module'));

    const stores = getDefaultConfig(projectRoot).cacheStores;
    if (!Array.isArray(stores)) {
      throw new Error('Expected an array of cache stores');
    }
    expect(stores).toHaveLength(1);
    const cache = new Cache<Buffer>(stores);
    expect(await cache.get(reusedKey)).toEqual(reusedValue);
    // A read alone must collect the restored entry.
    expect(await output.get(reusedKey)).toEqual(reusedValue);
    expect(await cache.get(newKey)).toBeNull();
    await cache.set(newKey, newValue);

    expect(await output.get(reusedKey)).toEqual(reusedValue);
    expect(await output.get(newKey)).toEqual(newValue);
    expect(await output.get(unusedKey)).toBeNull();
    expect(await restored.get(unusedKey)).toEqual(Buffer.from('unused module'));

    for (const store of stores) {
      await store.clear();
    }
    expect(await output.get(reusedKey)).toBeNull();
    expect(await restored.get(reusedKey)).toBeNull();
  });

  it('loads default configuration', () => {
    expect(getDefaultConfig(projectRoot)).toEqual(
      expect.objectContaining({
        projectRoot,
        resolver: expect.objectContaining({
          resolverMainFields: expect.arrayContaining(['react-native', 'browser', 'main']),
          sourceExts:
            expect.not.arrayContaining(['expo.ts', 'expo.tsx', 'expo.js', 'expo.jsx', 'jsx']) &&
            expect.arrayContaining(['json']),
          assetExts: expect.not.arrayContaining(['json']),
        }),
      })
    );
  });

  it('loads default configuration for apps', () => {
    expect(getDefaultConfig(projectRoot).resolver?.sourceExts).toEqual(
      expect.not.arrayContaining(['expo.js'])
    );
  });

  it("turns off Watchman by default, overriding Metro's default", () => {
    expect(getDefaultConfig(projectRoot).resolver?.useWatchman).toBe(false);
  });

  it('lets a user config turn Watchman on', () => {
    const config = mergeConfig(getDefaultConfig(projectRoot), { resolver: { useWatchman: true } });
    expect(config.resolver.useWatchman).toBe(true);
  });

  it('defaults minifierConfig compress.arrows to false while preserving Metro defaults', () => {
    const config: MetroConfig = getDefaultConfig(projectRoot);
    expect(config.transformer.minifierConfig).toMatchObject({
      compress: {
        reduce_funcs: false,
        arrows: false,
      },
    });
  });

  it(`defaults the empty module to a file path`, () => {
    const { emptyModulePath } = getDefaultConfig(projectRoot).resolver;
    expect(path.isAbsolute(emptyModulePath)).toBe(true);
    expect(emptyModulePath).toMatch(/[\\/]metro-runtime[\\/]src[\\/]modules[\\/]empty-module\.js$/);
  });

  it('leaves the run statement to the Metro that loads the config', () => {
    const hostDefaults = getDefaultMetroConfig.getDefaultValues(projectRoot);
    const getRunModuleStatement = () => '';
    // As Metro's `loadConfig` puts its own defaults under the config
    const config = mergeConfig(
      { ...hostDefaults, serializer: { ...hostDefaults.serializer, getRunModuleStatement } },
      getDefaultConfig(projectRoot)
    );
    expect(config.serializer.getRunModuleStatement).toBe(getRunModuleStatement);
  });

  describe('file map extensions', () => {
    // Matches as `@expo/metro-file-map` does, i.e. an extension matches after any dot.
    function isInFileMap(basename: string): boolean {
      const { resolver, watcher } = getDefaultConfig(projectRoot);
      const extensions = new Set([
        ...(resolver?.sourceExts ?? []),
        ...(resolver?.assetExts ?? []),
        ...(watcher?.additionalExts ?? []),
      ]);
      const parts = basename.split('.');
      return parts.some((_, i) => i > 0 && extensions.has(parts.slice(i).join('.')));
    }

    test.each([
      ['.env'],
      ['.env.local'],
      ['.env.development'],
      ['.env.development.local'],
      ['.env.production.local'],
    ])('includes %s', (basename) => {
      expect(isInFileMap(basename)).toBe(true);
    });

    test.each([['secrets.local'], ['config.development'], ['.env.test.local'], ['.env.example']])(
      'excludes %s',
      (basename) => {
        expect(isInFileMap(basename)).toBe(false);
      }
    );
  });
});

describe(createStableModuleIdFactory, () => {
  it('defaults to standard behavior without context object', () => {
    const factory = createStableModuleIdFactory('/');
    expect(factory('/react.js')).toBe(factory('react.js'));
  });
  it('creates scoped module IDs for SSR', () => {
    const factory = createStableModuleIdFactory('/');
    expect(factory('/react.js', { platform: 'ios', environment: 'react-server' })).toBe(
      factory('react.js?platform=ios&env=react-server')
    );
    expect(factory('/react.js', { platform: 'ios', environment: 'client' })).toBe(
      factory('react.js')
    );
  });
  it('asserts platform is missing for SSR context', () => {
    const factory = createStableModuleIdFactory('/');
    // @ts-expect-error
    expect(() => factory('/react.js', { environment: 'react-server' })).toThrow();
  });
});
