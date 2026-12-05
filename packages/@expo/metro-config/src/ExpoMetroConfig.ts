// Copyright 2023-present 650 Industries (Expo). All rights reserved.
import { getPackageJson } from '@expo/config';
import { getBareExtensions, getMetroServerRoot } from '@expo/config/paths';
import { stableHash } from '@expo/metro/metro-cache';
import type { InputConfigT, ConfigT as MetroConfig } from '@expo/metro/metro-config';
import exclusionList from '@expo/metro/metro-config/defaults/exclusionList';
import type DeltaCalculator from '@expo/metro/metro/DeltaBundler/DeltaCalculator';
import type { Graph, Result as GraphResult } from '@expo/metro/metro/DeltaBundler/Graph';
import type {
  MixedOutput,
  Module,
  ReadOnlyGraph,
  Options as GraphOptions,
} from '@expo/metro/metro/DeltaBundler/types';
import {
  OUT_OF_TREE_PLATFORMS,
  getReactNativeHostPackage as getHostPackageForPlatform,
  isOutOfTreePlatform,
} from '@expo/platforms';
import { resolveFrom } from '@expo/require-utils';
import chalk from 'chalk';
import os from 'os';
import path from 'path';

import { FileStore } from './binary-file-store';
import { BuildCacheStore } from './build-cache-store';
import { getDefaultCustomizeFrame, INTERNAL_CALLSITES_REGEX } from './customizeFrame';
import { env } from './env';
import { event } from './events';
import { getModulesPaths } from './getModulesPaths';
import { getWatchFolders } from './getWatchFolders';
import { getRewriteRequestUrl } from './rewriteRequestUrl';
import type { JSModule } from './serializer/getCssDeps';
import type { CSSMetadata } from './serializer/jsOutput';
import { isVirtualModule } from './serializer/sideEffects';
import { withExpoSerializers } from './serializer/withExpoSerializers';
import { getPostcssConfigHash } from './transform-worker/postcss';
import { toPosixPath } from './utils/filePath';
import { getPkgVersion } from './utils/getPkgVersion';
import { setOnReadonly } from './utils/setOnReadonly';

export interface DefaultConfigOptions {
  /** @deprecated */
  mode?: 'exotic';
  /**
   * **Experimental:** Enable CSS support for Metro web, and shim on native.
   *
   * This is an experimental feature and may change in the future. The underlying implementation
   * is subject to change, and native support for CSS Modules may be added in the future during a non-major SDK release.
   */
  isCSSEnabled?: boolean;

  /**
   * **Experimental:** Modify premodules before a code asset is serialized
   *
   * This is an experimental feature and may change in the future. The underlying implementation
   * is subject to change.
   */
  unstable_beforeAssetSerializationPlugins?: ((serializationInput: {
    graph: ReadOnlyGraph<MixedOutput>;
    premodules: Module[];
    debugId?: string;
  }) => Module[])[];
}

let hasWarnedAboutReactNative = false;

function getReactNativeHostPackage(platform?: string | null): string {
  return isOutOfTreePlatform(platform) ? getHostPackageForPlatform(platform)! : 'react-native';
}

function getReactNativeHostPath(projectRoot: string, platform?: string | null): string {
  const hostPackage = getReactNativeHostPackage(platform);
  // TODO(@kitten): Switch to `@expo/require-utils` / assess manual require.resolve
  return path.dirname(
    resolveFrom(projectRoot, `${hostPackage}/package.json`) ??
      resolveFrom(projectRoot, 'react-native/package.json') ??
      'react-native/package.json'
  );
}

// Patch Metro's graph to support always parsing certain modules. This enables
// things like Tailwind CSS which update based on their own heuristics.
function patchMetroGraphToSupportUncachedModules() {
  const {
    Graph,
  }: typeof import('@expo/metro/metro/DeltaBundler/Graph') = require('@expo/metro/metro/DeltaBundler/Graph');

  interface TraverseDependencies {
    (paths: readonly string[], options: GraphOptions<any>): Promise<GraphResult<any>>;
    __patched?: boolean;
  }

  const original_traverseDependencies = Graph.prototype
    .traverseDependencies as TraverseDependencies;

  if (!original_traverseDependencies.__patched) {
    original_traverseDependencies.__patched = true;
    // eslint-disable-next-line no-inner-declarations
    function traverseDependencies(this: Graph, paths: string[], options: GraphOptions<any>) {
      this.dependencies.forEach((dependency: Module | JSModule) => {
        // Find any dependencies that have been marked as `skipCache` and ensure they are invalidated.
        // `skipCache` is set when a CSS module is found by PostCSS.
        if (
          // TODO(@kitten): MixedOutput needs to be upcast, but `data` isn't defined in `JSFile`?
          dependency.output.find((file) => (file as any).data.css?.skipCache)
        ) {
          // Ensure we invalidate the `unstable_transformResultKey` (input hash) so the module isn't removed in
          // the Graph._processModule method.
          setOnReadonly(
            dependency,
            'unstable_transformResultKey',
            dependency.unstable_transformResultKey + '.'
          );

          // Add the path to the list of modified paths so it gets run through the transformer again,
          // this will ensure it is passed to PostCSS -> Tailwind.
          if (!paths.includes(dependency.path)) {
            paths.push(dependency.path);
          }
        }
      });
      // Invoke the original method with the new paths to ensure the standard behavior is preserved.
      return original_traverseDependencies.call(this, paths, options);
    }
    // Ensure we don't patch the method twice.
    Graph.prototype.traverseDependencies = traverseDependencies;
    traverseDependencies.__patched = true;
  }

  const {
    default: DeltaCalculator,
  }: typeof import('@expo/metro/metro/DeltaBundler/DeltaCalculator') = require('@expo/metro/metro/DeltaBundler/DeltaCalculator');

  type GetChangedDependencies = DeltaCalculator<MixedOutput>['_getChangedDependencies'] & {
    __patched?: boolean;
  };

  const original_getChangedDependencies = DeltaCalculator.prototype
    ._getChangedDependencies as GetChangedDependencies;

  if (!original_getChangedDependencies.__patched) {
    original_getChangedDependencies.__patched = true;
    const getChangedDependencies: GetChangedDependencies = function (
      this: DeltaCalculator<MixedOutput>,
      modifiedFiles,
      deletedFiles,
      addedFiles
    ) {
      // A file PostCSS read is not a graph module, so a change to it marks the module whose compile read it.
      const changedFiles = new Set([...modifiedFiles, ...deletedFiles, ...addedFiles]);
      this._graph.dependencies.forEach((dependency) => {
        if (
          getUncachedFileDependencies(dependency).some((file) => changedFiles.has(file)) &&
          !deletedFiles.has(dependency.path)
        ) {
          modifiedFiles.add(dependency.path);
        }
      });
      return original_getChangedDependencies.call(this, modifiedFiles, deletedFiles, addedFiles);
    };
    getChangedDependencies.__patched = true;
    DeltaCalculator.prototype._getChangedDependencies = getChangedDependencies;
  }
}

/** The files an uncached module's compile read, as its transformer reported them on the CSS metadata. */
function getUncachedFileDependencies(dependency: Module<MixedOutput>): readonly string[] {
  for (const { data } of dependency.output) {
    if (typeof data === 'object' && data !== null && 'css' in data) {
      const { css } = data as { css?: Pick<CSSMetadata, 'skipCache' | 'fileDependencies'> };
      if (css?.skipCache) {
        return css.fileDependencies ?? [];
      }
    }
  }
  return [];
}

function createNumericModuleIdFactory(): (path: string) => number {
  const fileToIdMap = new Map();
  let nextId = 0;
  return (modulePath: string) => {
    let id = fileToIdMap.get(modulePath);
    if (typeof id !== 'number') {
      id = nextId++;
      fileToIdMap.set(modulePath, id);
    }
    return id;
  };
}

function memoize<T extends (...args: any[]) => any>(fn: T): T {
  const cache = new Map<string, any>();
  return ((...args: any[]) => {
    const key = JSON.stringify(args);
    if (cache.has(key)) {
      return cache.get(key);
    }
    const result = fn(...args);
    cache.set(key, result);
    return result;
  }) as T;
}

function asMetroConfigInput<T extends InputConfigT>(config: T): T {
  return config;
}

export function createStableModuleIdFactory(
  root: string
): (path: string, context?: { platform: string; environment?: string | null }) => number {
  const getModulePath = (modulePath: string, scope: string) => {
    // NOTE: Metro allows this but it can lead to confusing errors when dynamic requires cannot be resolved, e.g. `module 456 cannot be found`.
    if (modulePath == null) {
      return 'MODULE_NOT_FOUND';
    } else if (isVirtualModule(modulePath)) {
      // Virtual modules should be stable.
      return modulePath;
    } else if (path.isAbsolute(modulePath)) {
      return toPosixPath(path.relative(root, modulePath)) + scope;
    } else {
      return toPosixPath(modulePath) + scope;
    }
  };

  const memoizedGetModulePath = memoize(getModulePath);

  // This is an absolute file path.
  // TODO: We may want a hashed version for production builds in the future.
  return (
    modulePath: string,
    context?: { platform: string; environment?: string | null }
  ): number => {
    const env = context?.environment ?? 'client';

    if (env === 'client') {
      // Only need scope for server bundles where multiple dimensions could run simultaneously.
      // @ts-expect-error: we patch this to support being a string.
      return memoizedGetModulePath(modulePath, '');
    }

    // Helps find missing parts to the patch.
    if (!context?.platform) {
      // context = { platform: 'web' };
      throw new Error('createStableModuleIdFactory: `context.platform` is required');
    }

    // Only need scope for server bundles where multiple dimensions could run simultaneously.
    const scope = env !== 'client' ? `?platform=${context?.platform}&env=${env}` : '';
    // @ts-expect-error: we patch this to support being a string.
    return memoizedGetModulePath(modulePath, scope);
  };
}

export function getDefaultConfig(
  projectRoot: string,
  { mode, isCSSEnabled = true, unstable_beforeAssetSerializationPlugins }: DefaultConfigOptions = {}
) {
  const {
    getDefaultConfig: getDefaultMetroConfig,
    mergeConfig,
  }: typeof import('@expo/metro/metro-config') = require('@expo/metro/metro-config');

  if (isCSSEnabled) {
    patchMetroGraphToSupportUncachedModules();
  }

  const reactNativePath = path.dirname(
    resolveFrom(projectRoot, 'react-native/package.json') ?? 'react-native/package.json'
  );
  if (reactNativePath === 'react-native' && !hasWarnedAboutReactNative) {
    hasWarnedAboutReactNative = true;
    console.log(
      chalk.yellow(
        `\u203A Could not resolve react-native! Is it installed and a project dependency?`
      )
    );
  }

  const sourceExtsConfig = { isTS: true, isReact: true, isModern: true };
  const sourceExts = getBareExtensions([], sourceExtsConfig);

  // Add support for cjs (without platform extensions).
  sourceExts.push('cjs');

  const reanimatedVersion = getPkgVersion(projectRoot, 'react-native-reanimated');
  const babelRuntimeVersion = getPkgVersion(projectRoot, '@babel/runtime');
  const workletsVersion = getPkgVersion(
    projectRoot,
    'react-native-worklets',
    'react-native-reanimated'
  );

  let sassVersion: string | null = null;
  if (isCSSEnabled) {
    sassVersion = getPkgVersion(projectRoot, 'sass');
    // Enable SCSS by default so we can provide a better error message
    // when sass isn't installed.
    sourceExts.push('scss', 'sass', 'css');
  }

  let pkg: ReturnType<typeof getPackageJson> | undefined;
  try {
    pkg = getPackageJson(projectRoot);
  } catch (error: any) {
    if (error && error.name === 'ConfigError') {
      console.log(
        chalk.yellow(`\u203A Could not find a package.json at the project root! ("${projectRoot}")`)
      );
    } else {
      throw error;
    }
  }

  const watchFolders = getWatchFolders(projectRoot);
  const nodeModulesPaths = getModulesPaths(projectRoot);
  if (env.EXPO_DEBUG) {
    console.log();
    console.log(`Expo Metro config:`);
    try {
      console.log(`- Version: ${require('../package.json').version}`);
    } catch {}
    console.log(`- Extensions: ${sourceExts.join(', ')}`);
    console.log(`- React Native: ${reactNativePath}`);
    console.log(`- Watch Folders: ${watchFolders.join(', ')}`);
    console.log(`- Node Module Paths: ${nodeModulesPaths.join(', ')}`);
    console.log(`- Sass: ${sassVersion}`);
    console.log(`- Reanimated: ${reanimatedVersion}`);
    console.log(`- Worklets: ${workletsVersion}`);
    console.log(`- Babel Runtime: ${babelRuntimeVersion}`);
    console.log();
  }

  const metroDefaultValues = getDefaultMetroConfig.getDefaultValues(projectRoot);

  const restoredRoot = env.EXPO_METRO_CACHE_RESTORE_DIR;
  const outputRoot = env.EXPO_METRO_CACHE_OUTPUT_DIR;
  // The build runner supplies separate absolute directories and starts each job with
  // an empty output directory. Keep output across Metro invocations in the same job.
  // After bundling processes exit, archive only output to exclude unused restored entries.
  // One store keeps these directories together when projects reorder cacheStores.
  const cacheStores =
    restoredRoot && outputRoot
      ? [new BuildCacheStore<any>({ restoredRoot, outputRoot })]
      : [new FileStore<any>({ root: outputRoot || path.join(os.tmpdir(), 'metro-cache') })];

  const serverRoot = getMetroServerRoot(projectRoot);

  const expoMetroConfig = asMetroConfigInput({
    reporter: {
      // Remove the default reporter which metro always resolves to be the react-native-community/cli reporter.
      // This prints a giant React logo which is less accessible to users on smaller terminals.
      update() {
        /*noop*/
      },
    },
    watchFolders,
    resolver: {
      unstable_conditionsByPlatform: {
        ios: ['react-native'],
        android: ['react-native'],
        ...Object.fromEntries(
          OUT_OF_TREE_PLATFORMS.map((platform) => [platform, ['react-native']])
        ),
        // This is removed for server platforms.
        web: ['browser'],
      },
      resolverMainFields: ['react-native', 'browser', 'main'],
      // NOTE(@robhogan): Metro 0.88 reads `"exports"` from the package root, and applies `"browser"`
      // redirections after it, by default (https://github.com/react/metro/pull/2174). Both can change
      // which file a package import resolves to, so they stay off until a breaking SDK release.
      unstable_resolveExportsFromPackageRoot: false,
      unstable_applyBrowserSpecAfterExports: false,
      // NOTE(@robhogan): This is the file behind Metro 0.88's default specifier,
      // `metro:runtime/modules/empty-module`, which Metro before 0.87.2 can't resolve (e.g. React
      // Native's, under `react-native start` with an older lockfile), and which config code can't
      // read as a file path.
      emptyModulePath: require.resolve('metro-runtime/modules/empty-module', {
        paths: [path.dirname(require.resolve('@expo/metro/package.json'))],
      }),
      platforms: ['ios', 'android', ...OUT_OF_TREE_PLATFORMS],
      assetExts: metroDefaultValues.resolver.assetExts
        .concat(
          // Additional font files missing from default values
          ['woff', 'woff2'],
          // Add default support for `expo-image` file types.
          ['heic', 'avif'],
          // Add default support for `expo-sqlite` file types.
          ['db']
        )
        .filter((assetExt: string) => !sourceExts.includes(assetExt)),
      sourceExts,
      nodeModulesPaths,
      blockList: [
        // .expo/types contains generated declaration files which are not and should not be processed by Metro.
        // This prevents unwanted fast refresh on the declaration files changes.
        // NOTE(@kitten): `exclusionList` automatically adds Metro's default values
        exclusionList(['.expo/types', '.expo/web/cache']),
        // NOTE(@kitten): @expo/metro-file-map allows us to exclude project-relative directories, since the
        // pattern is reapplied to normal paths during the Node crawling phase
        /^(?:android[\\/]app[\\/]build|android[\\/]\.gradle|ios[\\/]Pods)$/,
      ],
    },
    cacheStores,
    watcher: {
      // The `.env` files that Expo reads during development: the dev env module reads the
      // development variants, and Expo CLI also reloads `.env.production.local` with `--no-dev`.
      // An extension matches after any dot, so `env.local` matches `.env.local`.
      additionalExts: [
        'env',
        'env.local',
        'env.development',
        'env.development.local',
        'env.production.local',
      ],
    },
    serializer: {
      isThirdPartyModule(module) {
        // Block virtual modules from appearing in the source maps.
        if (isVirtualModule(module.path)) return true;

        // Generally block node modules
        if (/(?:^|[/\\])node_modules[/\\]/.test(module.path)) {
          // Allow the expo-router/entry and expo/AppEntry modules to be considered first party so the root of the app appears in the trace.
          return !module.path.match(/[/\\](expo-router[/\\]entry|expo[/\\]AppEntry)/);
        }
        return false;
      },

      createModuleIdFactory: env.EXPO_USE_METRO_REQUIRE
        ? createStableModuleIdFactory.bind(null, serverRoot)
        : createNumericModuleIdFactory,

      getModulesRunBeforeMainModule: () => {
        const reactNativeHostPath = getReactNativeHostPath(projectRoot);
        const preModules: string[] = [
          // NOTE(@kitten): `getModulesRunBeforeMainModule` is deprecated, but still partially expected
          // We instead add the canonical path, but don't expect or enforce Metro to re-order modules
          // Out-of-tree platforms on React Native < 0.87 ship only `InitializeCore`
          resolveFrom(projectRoot, `react-native/setup-env`, { followSymlinks: true }) ??
            resolveFrom(reactNativeHostPath, './src/setup-env.js', { followSymlinks: true }) ??
            resolveFrom(reactNativeHostPath, 'Libraries/Core/InitializeCore'),
        ].filter((x): x is string => !!x);

        // NOTE(@kitten): This matches a package.json:exports entry exactly, but also mirrors the
        // `expo/build/winter/index.js` file via Node resolution. This is brittle, but only has
        // to stay in place until `getModulesRunBeforeMainModule` will be removed
        const stdRuntime = resolveFrom(projectRoot, 'expo/build/winter', { followSymlinks: true });
        if (stdRuntime) {
          preModules.push(stdRuntime);
        } else {
          event('missing_winter_runtime', {});
        }

        // We need to shift this to be the first module so web Fast Refresh works as expected.
        // This will only be applied if the module is installed and imported somewhere in the bundle already.
        const metroRuntime = getExpoMetroRuntimeOptional(projectRoot);
        if (metroRuntime) {
          preModules.push(metroRuntime);
        } else {
          event('missing_metro_runtime', {});
        }

        return preModules;
      },
      getPolyfills: ({ platform }) => {
        // Do nothing for nullish platforms.
        if (!platform) {
          return [];
        }

        return require('@react-native/js-polyfills')();
      },
    },
    server: {
      rewriteRequestUrl: getRewriteRequestUrl(projectRoot),
      port: Number(env.RCT_METRO_PORT) || 8081,
      // NOTE(EvanBacon): Moves the server root down to the monorepo root.
      // This enables proper monorepo support for web.
      unstable_serverRoot: serverRoot,
    },
    symbolicator: {
      customizeFrame: getDefaultCustomizeFrame(),
    },
    transformerPath: require.resolve('./transform-worker/transform-worker'),

    // NOTE: All of these values are used in the cache key. They should not contain any absolute paths.
    transformer: {
      unstable_workerThreads: true,
      // NOTE(@robhogan): Shared transform results break two Expo mechanisms. PostCSS output marked
      // `skipCache` must be transformed again on every traversal (see
      // `patchMetroGraphToSupportUncachedModules`), but sharing returns the first result. Graph
      // optimization and tree shaking write into module outputs and dependencies, which sharing gives
      // to every graph that holds the module. Turn this on once both are fixed.
      unstable_shareTransformResults: false,
      // Custom: These are passed to `getCacheKey` and ensure invalidation when the version changes.
      postcssHash: getPostcssConfigHash(projectRoot),
      browserslistHash: pkg?.browserslist
        ? stableHash(JSON.stringify(pkg?.browserslist)).toString('hex')
        : null,
      sassVersion,
      // Ensure invalidation when the version changes due to the Reanimated and Worklets Babel plugins.
      reanimatedVersion,
      workletsVersion,
      // Ensure invalidation when using identical projects in monorepos
      _expoRelativeProjectRoot: path.relative(serverRoot, projectRoot),
      // `require.context` support
      unstable_allowRequireContext: true,
      allowOptionalDependencies: true,
      babelTransformerPath: require.resolve('./babel-transformer'),
      // Only apply expo internal asyncRequireModulePath when `expo` is installed
      // This must be a module request, rather than an absolute path to keep the cache clean
      asyncRequireModulePath: getExpoOptional(projectRoot, 'internal/async-require-module')
        ? 'expo/internal/async-require-module'
        : metroDefaultValues.transformer.asyncRequireModulePath,
      assetRegistryPath: 'react-native/asset-registry',
      // Determines the minimum version of `@babel/runtime`, so we default it to the project's installed version of `@babel/runtime`
      enableBabelRuntime: babelRuntimeVersion ?? undefined,
      // Allows additional babelrc lookups (mostly unused). The default of `undefined` enables the project's custom Babel config without enabling babelrc/configFile discovery
      enableBabelRCLookup: undefined,
      // hermesParser: true,
      getTransformOptions: async () => ({
        transform: {
          experimentalImportSupport: true,
          inlineRequires: false,
        },
      }),
    },
  });

  // Merge in the default config from Metro here, even though loadConfig uses it as defaults.
  // This is a convenience for getDefaultConfig use in metro.config.js, e.g. to modify assetExts.
  const metroConfig = mergeConfig(
    // NOTE(@kitten): We neither want ConfigT/MetroConfig here, which is mostly marked as readonly,
    // nor InputConfigT which is inexact and partial. Instead, we want an exact type combination of
    // the default config and Expo's config
    metroDefaultValues as MetroConfig & typeof expoMetroConfig,
    expoMetroConfig
  );

  // Expo defaults to the Node crawler and watcher, where Metro defaults to Watchman.
  (metroConfig.resolver as { useWatchman: boolean }).useWatchman = false;

  // NOTE(@robhogan): Each Metro's default run statement calls the `__r` that its own `require`
  // polyfill defines. Metro 0.88 prefixes it with `transformer.globalPrefix`, and Metro 0.87
  // doesn't, so this leaves the run statement to the Metro that loads the config.
  delete (metroConfig.serializer as { getRunModuleStatement?: unknown }).getRunModuleStatement;

  return withExpoSerializers(metroConfig, { unstable_beforeAssetSerializationPlugins });
}

/** Use to access the Expo Metro transformer path */
export const unstable_transformerPath = require.resolve('./transform-worker/transform-worker');
export const internal_supervisingTransformerPath =
  require.resolve('./transform-worker/supervising-transform-worker');

// re-export for use in config files.
export { MetroConfig, INTERNAL_CALLSITES_REGEX };

// re-export for legacy cases.
export const EXPO_DEBUG = env.EXPO_DEBUG;

function getExpoOptional(projectRoot: string, subModule = 'package.json'): string | null {
  return resolveFrom(projectRoot, `expo/${subModule}`);
}

function getExpoMetroRuntimeOptional(projectRoot: string): string | null {
  const EXPO_METRO_RUNTIME = '@expo/metro-runtime';
  const metroRuntime = resolveFrom(projectRoot, EXPO_METRO_RUNTIME);
  if (metroRuntime) {
    return metroRuntime;
  }
  // NOTE(@kitten): While `@expo/metro-runtime` is a peer, auto-installing this peer is valid and expected
  // When it's auto-installed it may not be hoisted or not accessible from the project root, so we need to
  // try to also resolve it via `expo-router`, where it's a required peer
  const baseExpoRouter = resolveFrom(projectRoot, 'expo-router/package.json');
  if (baseExpoRouter) {
    return resolveFrom(baseExpoRouter, EXPO_METRO_RUNTIME);
  }
  // When expo-router isn't installed, however, we instead try to resolve it from `expo`, where it's an
  // optional peer dependency
  const baseExpo = getExpoOptional(projectRoot);
  return baseExpo ? resolveFrom(baseExpo, EXPO_METRO_RUNTIME) : null;
}
