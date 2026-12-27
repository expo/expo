/**
 * Copyright © 2022 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type { MetroConfig } from '@expo/metro/metro';
import type { ConfigT, InputConfigT } from '@expo/metro/metro-config';
import type { Module, ReadOnlyGraph, MixedOutput } from '@expo/metro/metro/DeltaBundler';
import getInlineSourceMappingURL from '@expo/metro/metro/DeltaBundler/Serializers/helpers/getInlineSourceMappingURL';
import type { ReadOnlyDependencies } from '@expo/metro/metro/DeltaBundler/types';
import { isJscSafeUrl, toNormalUrl } from 'jsc-safe-url';

import { env } from '../env';
import { stringToUUID } from './debugId';
import {
  environmentVariableSerializerPlugin,
  serverPreludeSerializerPlugin,
} from './environmentVariableSerializerPlugin';
import { event } from './events';
import type { ExpoSerializerOptions } from './fork/baseJSBundle';
import { getServerRunModuleStatement } from './getServerRunModuleStatement';
import { graphToSerialAssetsAsync, graphToSingleChunk } from './serializeChunks';
import { replaceSourceMapUrl } from './serializeJavaScriptArtifacts';
import { serializeServerBundleAsync } from './serializeServerBundle';
import {
  getModuleReferences,
  type ChunkingStrategy,
  type ModuleReferences,
} from './serializerAssets';
import { getSourceMapOptions, normalizeSourceMapString } from './sourceMap';

export type { SerialAsset } from './serializerAssets';

// Lazy-loaded to avoid pulling in @babel/generator, @babel/core at startup
let _reconcileTransformSerializerPlugin: typeof import('./reconcileTransformSerializerPlugin').reconcileTransformSerializerPlugin;
function getReconcileTransformSerializerPlugin() {
  if (!_reconcileTransformSerializerPlugin) {
    _reconcileTransformSerializerPlugin =
      require('./reconcileTransformSerializerPlugin').reconcileTransformSerializerPlugin;
  }
  return _reconcileTransformSerializerPlugin;
}

let _treeShakeSerializer: typeof import('./treeShakeSerializerPlugin').treeShakeSerializer;
function getTreeShakeSerializer() {
  if (!_treeShakeSerializer) {
    _treeShakeSerializer = require('./treeShakeSerializerPlugin').treeShakeSerializer;
  }
  return _treeShakeSerializer;
}

export type Serializer = NonNullable<ConfigT['serializer']['customSerializer']>;

/**
 * Snapshot of the stock serializer callbacks produced by `getDefaultConfig()`.
 * Stored non-enumerably on the stock `customSerializer` function under
 * `EXPO_STOCK_SERIALIZER_SYMBOL` so `@expo/cli` can verify exact callback identities before
 * caching serialized dev bundles.
 */
export interface ExpoStockSerializerRecord {
  readonly customSerializer: Serializer;
  readonly getRunModuleStatement: unknown;
  readonly getModulesRunBeforeMainModule: unknown;
  readonly processModuleFilter: unknown;
  readonly experimentalSerializerHook: unknown;
  readonly isThirdPartyModule: unknown;
  readonly createModuleIdFactory: unknown;
  readonly getPolyfills: unknown;
  readonly canCacheStaticArtifacts: () => boolean;
}

export const EXPO_STOCK_SERIALIZER_SYMBOL = Symbol.for('expo.metro.stockSerializer');

/**
 * Single-bundle output. An object result carries the graph's references as `metadata`, like the JS
 * artifact of artifact output. A `string` result cannot carry them.
 */
type SerializerResult = string | { code: string; map: string; metadata?: ModuleReferences };

function withModuleReferences(
  result: SerializerResult,
  graph: ReadOnlyGraph<MixedOutput>,
  isServer: boolean
): SerializerResult {
  if (result == null || typeof result !== 'object' || result.metadata) return result;
  return { ...result, metadata: getModuleReferences(graph.dependencies.values(), isServer) };
}

export type SerializerParameters = [
  string,
  readonly Module[],
  ReadOnlyGraph,
  ExpoSerializerOptions,
];

export type SerializerConfigOptions = {
  unstable_beforeAssetSerializationPlugins?: ((serializationInput: {
    graph: ReadOnlyGraph<MixedOutput>;
    premodules: Module[];
    debugId?: string;
  }) => Module[])[];
};

// A serializer that processes the input and returns a modified version.
// Unlike a serializer, these can be chained together.
export type SerializerPlugin = (
  ...props: SerializerParameters
) => SerializerParameters | Promise<SerializerParameters>;

export function withExpoSerializers<Config extends InputConfigT = InputConfigT>(
  config: Config,
  options: SerializerConfigOptions = {}
): Config {
  const processors: SerializerPlugin[] = [];
  processors.push(serverPreludeSerializerPlugin);
  if (!env.EXPO_NO_CLIENT_ENV_VARS) {
    processors.push(environmentVariableSerializerPlugin);
  }

  // Then tree-shake the modules.
  processors.push(getTreeShakeSerializer());

  // Then finish transforming the modules from AST to JS.
  processors.push(getReconcileTransformSerializerPlugin());

  return withSerializerPlugins(config, processors, options);
}

// There can only be one custom serializer as the input doesn't match the output.
// Here we simply run
export function withSerializerPlugins<Config extends InputConfigT = InputConfigT>(
  config: Config,
  processors: SerializerPlugin[],
  options: SerializerConfigOptions = {}
): Config {
  const expoSerializer = createSerializerFromSerialProcessors(
    config,
    processors,
    config.serializer?.customSerializer ?? null,
    options
  );

  // We can't object-spread the config, it loses the reference to the original config
  // Meaning that any user-provided changes are not propagated to the serializer config

  // @ts-expect-error TODO(cedric): it's a read only property, but we can actually write it
  config.serializer ??= {};
  // @ts-expect-error TODO(cedric): it's a read only property, but we can actually write it
  config.serializer.customSerializer = expoSerializer;

  return config;
}

function createConventionalSerializer(
  config: Partial<MetroConfig>,
  configOptions: SerializerConfigOptions = {}
): Serializer {
  return async (
    entryPoint: string,
    preModules: readonly Module<MixedOutput>[],
    graph: ReadOnlyGraph<MixedOutput>,
    options: ExpoSerializerOptions
  ): Promise<string | { code: string; map: string }> => {
    const environment = graph.transformOptions.customTransformOptions?.environment;
    const isServer = environment === 'node' || environment === 'react-server';
    // NOTE(@kitten): My guess is that this was supposed to always be disabled for `node` since we set `hot: true` manually for it
    const isPossiblyDev = graph.transformOptions.dev || environment === 'node';
    // TODO: Align debug-ID eligibility for conventional and artifact output.
    const enableDebugId = options.inlineSourceMap !== true && !isPossiblyDev;

    const chunk = graphToSingleChunk(entryPoint, preModules, graph, options);
    const serializeBundle = (preModules: readonly Module[], debugId?: string, inlineMap?: string) =>
      chunk.serializeToCode(config.serializer ?? {}, {
        preModules,
        runBeforeMainModule: options.runBeforeMainModule,
        debugId,
        ...(inlineMap != null
          ? {
              inlineSourceMap: false,
              sourceMapUrl: getInlineSourceMappingURL(inlineMap),
              serializerOptions: { ...options.serializerOptions, includeSourceMaps: true },
            }
          : {}),
      });

    // TODO(@kitten): Find a way to avoid serializing just to create a debugId
    const debugId = enableDebugId ? stringToUUID(serializeBundle(preModules).code) : undefined;
    let premodulesToBundle = [...preModules];
    for (const plugin of configOptions.unstable_beforeAssetSerializationPlugins ?? []) {
      premodulesToBundle = plugin({ graph, premodules: [...premodulesToBundle], debugId });
    }
    const inlineMap = options.inlineSourceMap
      ? await chunk.serializeToSourceMapAsync(premodulesToBundle, options.debugId)
      : undefined;
    const bundleCode = serializeBundle(premodulesToBundle, debugId, inlineMap).code;

    if (options.sourceUrl) {
      const url = isJscSafeUrl(options.sourceUrl)
        ? toNormalUrl(options.sourceUrl)
        : options.sourceUrl;
      const parsed = new URL(url, 'http://expo.dev');
      // Is dev server request for source maps...
      if (parsed.pathname.endsWith('.map')) {
        return {
          code: bundleCode,
          map: inlineMap ?? (await chunk.serializeToSourceMapAsync(premodulesToBundle)),
        };
      }
    }

    if (isPossiblyDev && !isServer) {
      return bundleCode;
    }

    return {
      code: bundleCode,
      map: inlineMap ?? (await chunk.serializeToSourceMapAsync(premodulesToBundle, debugId)),
    };
  };
}

function getDefaultSerializer(
  config: MetroConfig,
  fallbackSerializer?: Serializer | null,
  configOptions: SerializerConfigOptions = {}
): Serializer {
  const defaultSerializer =
    fallbackSerializer ?? createConventionalSerializer(config, configOptions);

  const expoSerializer = async (
    entryPoint: string,
    preModules: readonly Module<MixedOutput>[],
    graph: ReadOnlyGraph<MixedOutput>,
    inputOptions: ExpoSerializerOptions
  ): Promise<SerializerResult> => {
    const context = {
      platform: graph.transformOptions?.platform,
      environment: graph.transformOptions?.customTransformOptions?.environment ?? 'client',
    };
    const isServer = context.environment === 'node' || context.environment === 'react-server';

    const isLoaderBundle =
      graph.transformOptions?.customTransformOptions?.isLoaderBundle === 'true';
    const loaderPaths = isLoaderBundle ? getLoaderPaths(graph.dependencies) : new Set<string>();

    const options: ExpoSerializerOptions = {
      ...inputOptions,
      createModuleId: (moduleId, ...props) => {
        // For loader bundles, append `+loader` to modules with `loaderReference`.
        // This creates different module IDs from `render.js` for the same source file,
        // avoiding module ID collisions when both bundles are loaded in the same runtime.
        let pathToHash = moduleId;
        if (isLoaderBundle && loaderPaths.has(moduleId)) {
          pathToHash = `${moduleId}+loader`;
        }

        if (props.length > 0) {
          return inputOptions.createModuleId(pathToHash, ...props);
        }
        return inputOptions.createModuleId(
          pathToHash,
          // @ts-expect-error: context is added by Expo and not part of the upstream Metro implementation.
          context
        );
      },
    };

    const customSerializerOptions = inputOptions.serializerOptions;

    // Custom options can only be passed outside of the dev server, meaning
    // we don't need to stringify the results at the end, i.e. this is `npx expo export` or `npx expo export:embed`.
    const supportsNonSerialReturn = !!customSerializerOptions?.output;

    const serializerOptions = (() => {
      if (customSerializerOptions) {
        return customSerializerOptions;
      }
      if (options.sourceUrl) {
        const sourceUrl = isJscSafeUrl(options.sourceUrl)
          ? toNormalUrl(options.sourceUrl)
          : options.sourceUrl;

        const url = new URL(sourceUrl, 'https://expo.dev');
        // NOTE(@robhogan): Metro before 0.88.1 (e.g. React Native's, under `react-native start`)
        // doesn't pass `excludeSource` to custom serializers, so this reads it from the URL.
        const excludeSource = url.searchParams.get('excludeSource');
        if (options.excludeSource == null && excludeSource != null) {
          (options as { excludeSource?: boolean }).excludeSource =
            excludeSource === 'true' || excludeSource === '1';
        }

        return {
          output:
            url.searchParams.get('serializer.output') === 'static'
              ? ('static' as const)
              : undefined,
          usedExports: url.searchParams.get('serializer.usedExports') === 'true',
          splitChunks: url.searchParams.get('serializer.splitChunks') === 'true',
          includeSourceMaps: url.searchParams.get('serializer.map') === 'true',
        };
      }
      return null;
    })();

    if (serializerOptions?.output !== 'static') {
      const result = await defaultSerializer(
        entryPoint,
        preModules,
        graph,
        isServer
          ? {
              ...options,
              getRunModuleStatement: getServerRunModuleStatement(entryPoint, options),
            }
          : options
      );
      // Legacy serializers captured by Expo may return unnormalized maps. Wrappers around Expo
      // run after this boundary and remain responsible for any changes to Expo's finished output.
      if (isServer && fallbackSerializer && typeof result !== 'string' && result.map) {
        const map = normalizeSourceMapString(result.map, getSourceMapOptions(options, true));
        return withModuleReferences(
          {
            ...result,
            code: options.inlineSourceMap
              ? replaceSourceMapUrl(result.code, getInlineSourceMappingURL(map))
              : result.code,
            map,
          },
          graph,
          isServer
        );
      }
      return withModuleReferences(result, graph, isServer);
    }

    options.serializerOptions = { ...serializerOptions };

    const customTransformOptions = graph.transformOptions.customTransformOptions;
    const isLazyBundle = options.includeAsyncPaths;
    const isGranularEligible =
      customSerializerOptions?.chunkingStrategy === 'granular' &&
      customSerializerOptions.exporting &&
      serializerOptions.splitChunks &&
      context.platform === 'web' &&
      context.environment === 'client' &&
      customTransformOptions?.dom == null &&
      !options.dev &&
      !isLazyBundle;
    const chunkingStrategy: ChunkingStrategy = isGranularEligible ? 'granular' : 'legacy';

    // Legacy server serializers return single bundles instead of artifacts, so adapt their output
    // rather than replacing their generated code with Expo's chunk serialization.
    const assets =
      isServer && fallbackSerializer
        ? await serializeServerBundleAsync(
            await fallbackSerializer(entryPoint, preModules, graph, {
              ...options,
              getRunModuleStatement: getServerRunModuleStatement(entryPoint, options),
            }),
            entryPoint,
            preModules,
            graph,
            options,
            config
          )
        : await graphToSerialAssetsAsync(
            config,
            {
              includeSourceMaps: !!serializerOptions.includeSourceMaps,
              splitChunks: !!serializerOptions.splitChunks,
              ...configOptions,
              chunkingStrategy,
            },
            entryPoint,
            preModules,
            graph,

            options
          );

    if (supportsNonSerialReturn) {
      // @ts-expect-error: this is future proofing for adding assets to the output as well.
      return assets;
    }

    return JSON.stringify(assets);
  };

  return expoSerializer;
}

export function createSerializerFromSerialProcessors(
  config: MetroConfig,
  processors: (SerializerPlugin | undefined)[],
  originalSerializer: Serializer | null,
  options: SerializerConfigOptions = {}
): Serializer {
  const finalSerializer = getDefaultSerializer(config, originalSerializer, options);

  return async (...props: SerializerParameters): ReturnType<Serializer> => {
    const done = event.span();
    for (const processor of processors) {
      if (processor) {
        props = await processor(...props);
      }
    }

    const result = await finalSerializer(...props);
    done('serialize', { modules: props[2]?.dependencies?.size ?? 0 });
    return result;
  };
}

/**
 * Collect paths of modules that have `loaderReference` metadata.
 * In loader bundles, these modules need different IDs to avoid collisions with `render.js`.
 */
function getLoaderPaths(dependencies: ReadOnlyDependencies) {
  const loaderPaths = new Set<string>();
  for (const module of dependencies.values()) {
    for (const output of module.output) {
      // TODO: Module type should be upcast
      const data = output.data as any;
      if ('loaderReference' in data && typeof data.loaderReference === 'string') {
        loaderPaths.add(module.path);
      }
    }
  }
  return loaderPaths;
}
