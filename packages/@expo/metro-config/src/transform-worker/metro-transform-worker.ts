/**
 * Copyright 2023-present 650 Industries (Expo). All rights reserved.
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * Fork of the Metro transformer worker, but with additional transforms moved to `babel-preset-expo` and modifications made for web support.
 * https://github.com/facebook/metro/blob/412771475c540b6f85d75d9dcd5a39a6e0753582/packages/metro-transform-worker/src/index.js#L1
 */
import { transformFromAstSync, parse, types as t, template } from '@babel/core';
import type { ParseResult, PluginItem, NodePath } from '@babel/core';
import generate from '@babel/generator';
import type { BabelTransformer, BabelTransformerArgs } from '@expo/metro/metro-babel-transformer';
import { stableHash } from '@expo/metro/metro-cache';
import { getCacheKey as getMetroCacheKey } from '@expo/metro/metro-cache-key';
import { functionMapBabelPlugin } from '@expo/metro/metro-source-map';
import type { FBSourceFunctionMap } from '@expo/metro/metro-source-map';
import * as metroTransformPlugins from '@expo/metro/metro-transform-plugins';
import type {
  JsTransformerConfig,
  JsTransformOptions,
  Type,
} from '@expo/metro/metro-transform-worker';
import * as JsFileWrapping from '@expo/metro/metro/ModuleGraph/worker/JsFileWrapping';
import generateImportNames from '@expo/metro/metro/ModuleGraph/worker/generateImportNames';
import {
  importLocationsPlugin,
  locToKey,
} from '@expo/metro/metro/ModuleGraph/worker/importLocationsPlugin';
import assert from 'node:assert';

import type { ExpoBabelTransformer as ExpoBabelTransformerWithCacheKey } from '../babel-transformer';
import { embedCurrentFingerprints, type CacheVaryDim } from '../cache-vary/ambient';
import type { ExpoJsOutput, ReconcileTransformSettings } from '../serializer/jsOutput';
import {
  composeSourceMaps,
  rawMappingsToEncodedMap,
  vlqMapFromDecodedMap,
  vlqMapFromEncodedMap,
  type BabelDecodedMap,
  type BabelSourceMapSegment,
  type EncodedMappings,
  type EncodedTransformerSourceMap,
  type VlqMap,
} from '../serializer/sourceMap';
import { importExportPlugin, importExportLiveBindingsPlugin } from '../transform-plugins';
import * as assetTransformer from './asset-transformer';
import type {
  Dependency,
  DependencyTransformer,
  DynamicRequiresBehavior,
  CollectedDependencies,
  Options as CollectDependenciesOptions,
  State,
} from './collect-dependencies';
import collectDependencies, {
  InvalidRequireCallError as InternalInvalidRequireCallError,
} from './collect-dependencies';
import { debugEvent } from './events';
import {
  getNoxcturnalCacheKeyFiles,
  isNoxcturnalTransformWorkerEnabled,
  tryTransformJSWithNoxcturnal,
} from './noxcturnal/metro-transform-worker';
import {
  transformAssetWithNoxcturnalSync,
  type NoxcturnalMetroTransformAttempt,
} from './noxcturnal/noxcturnal-transformer';
import { resolveMinifierConfig, shouldMinify } from './resolveOptions';
import type { ExpoBabelFileMetadata, ExpoJsTransformerConfig } from './types';
import { getMinifier, resolveMinifier } from './utils/getMinifier';

export { JsTransformOptions };

interface BaseFile {
  readonly code: string;
  readonly filename: string;
  readonly inputFileSize: number;
}

interface AssetFile extends BaseFile {
  readonly type: 'asset';
}

type JSFileType = 'js/script' | 'js/module' | 'js/module/asset';

interface JSFile extends BaseFile {
  readonly ast?: ParseResult | t.File | null;
  readonly type: JSFileType;
  readonly functionMap: FBSourceFunctionMap | null;
  readonly unstable_importDeclarationLocs?: ReadonlySet<string> | null;
  readonly reactServerReference?: string;
  readonly reactServerExportNames?: string[];
  readonly reactClientReference?: string;
  readonly expoDomComponentReference?: string;
  readonly loaderReference?: string;
  readonly hasCjsExports?: boolean;
  readonly performConstantFolding?: boolean;
  readonly inputSourceMap?: {
    readonly mappings: string;
    readonly names: string[];
    readonly originalCode: string;
  };
  readonly cacheVary?: readonly CacheVaryDim[];
}

interface JSONFile extends BaseFile {
  readonly type: Type;
}

interface TransformationContext {
  readonly config: ExpoJsTransformerConfig;
  readonly projectRoot: string;
  readonly options: JsTransformOptions;
}

interface TransformResponse {
  readonly dependencies: CollectedDependencies['dependencies'];
  readonly output: readonly ExpoJsOutput[];
}

export class InvalidRequireCallError extends Error {
  innerError: InternalInvalidRequireCallError;
  filename: string;

  constructor(innerError: InternalInvalidRequireCallError, filename: string) {
    super(`${filename}:${innerError.message}`);
    this.innerError = innerError;
    this.filename = filename;
  }
}

function asWritable<T>(input: T): { -readonly [K in keyof T]: T[K] } {
  return input;
}

function nullthrows<T extends object>(x: T | null | undefined, message?: string): NonNullable<T> {
  assert(x != null, message);
  return x;
}

function isDefaultExpoBabelTransformer(
  transformerPath: string,
  transformer: BabelTransformer
): boolean {
  const defaultTransformer: BabelTransformer = require('../babel-transformer');
  if (transformer.transform === defaultTransformer.transform) return true;
  // Jest resolves the package export to build/ while this source-relative import resolves src/.
  // Both are canonical @expo/metro-config entry points; arbitrary transformer paths stay excluded.
  return /[/\\]@expo[/\\]metro-config[/\\](?:build|src)[/\\]babel-transformer\.[cm]?js$/.test(
    transformerPath
  );
}

type ExpoBabelTransformer = BabelTransformer & {
  isDefaultConfig?: (args: BabelTransformerArgs) => boolean;
};

function hasNonDefaultProjectBabelConfig(
  transformer: ExpoBabelTransformer,
  args: BabelTransformerArgs
): boolean {
  return transformer.isDefaultConfig?.(args) === false;
}

function getDynamicDepsBehavior(
  inPackages: DynamicRequiresBehavior,
  filename: string
): DynamicRequiresBehavior {
  switch (inPackages) {
    case 'reject':
      return 'reject';
    case 'throwAtRuntime':
      return /(?:^|[/\\])node_modules[/\\]/.test(filename) ? inPackages : 'reject';
    default:
      throw new Error(`invalid value for dynamic deps behavior: \`${inPackages}\``);
  }
}

export const minifyCode = async (
  config: Pick<JsTransformerConfig, 'minifierPath' | 'minifierConfig'>,
  filename: string,
  code: string,
  source: string,
  rawMappings: readonly BabelSourceMapSegment[],
  reserved: string[] = [],
  inputSourceMap?: EncodedTransformerSourceMap
): Promise<{
  code: string;
  map: EncodedMappings;
}> => {
  const sourceMap = inputSourceMap ?? rawMappingsToEncodedMap({ filename, source, rawMappings });

  const minify = getMinifier(config.minifierPath);

  const done = debugEvent.span();
  try {
    const minified = await minify({
      code,
      map: sourceMap,
      filename,
      reserved,
      config: config.minifierConfig,
    });

    done('minify', { file: debugEvent.path(filename) });
    return {
      code: minified.code,
      map: minified.map ?? { mappings: '', names: [] },
    };
  } catch (error: any) {
    if (error.constructor.name === 'JS_Parse_Error') {
      throw new Error(`${error.message} in file ${filename} at ${error.line}:${error.col}`);
    }

    throw error;
  }
};

function applyUseStrictDirective(ast: t.File) {
  // Add "use strict" if the file was parsed as a module, and the directive did
  // not exist yet.
  const { directives } = ast.program;

  if (
    ast.program.sourceType === 'module' &&
    directives != null &&
    directives.findIndex((d) => d.value.value === 'use strict') === -1
  ) {
    directives.push(t.directive(t.directiveLiteral('use strict')));
  }
}

function getImportNames(options: JsTransformOptions, ast: t.File) {
  if (
    options.experimentalImportSupport === true &&
    options.customTransformOptions?.liveBindings !== 'false'
  ) {
    // NOTE(@kitten): The live bindings import/export plugin doesn't use these helpers
    // If it's used, we can assume that there's no conflicts (since we reserve this name, and assume users won't use it)
    // and skip the expensive `generateImportNames` call
    return {
      importAll: '_$$_IMPORT_ALL',
      importDefault: '_$$_IMPORT_DEFAULT',
    };
  }
  // NOTE(EvanBacon): This can be really expensive on larger files. We should replace it with a cheaper alternative that just iterates and matches.
  return generateImportNames(ast);
}

export function applyImportSupport<TFile extends t.File>(
  ast: TFile,
  {
    filename,
    options,
    importDefault,
    importAll,
    collectLocations,
    performConstantFolding,
    disableModuleWrapping,
  }: {
    filename: string;

    options: Pick<
      JsTransformOptions,
      | 'experimentalImportSupport'
      | 'inlineRequires'
      | 'nonInlinedRequires'
      | 'customTransformOptions'
    >;
    importDefault: string;
    importAll: string;
    collectLocations?: boolean;
    performConstantFolding?: boolean;
    disableModuleWrapping?: boolean;
  }
): { ast: TFile; metadata?: any } {
  // Perform the import-export transform (in case it's still needed), then
  // fold requires and perform constant folding (if in dev).
  const plugins: PluginItem[] = [];
  const babelPluginOpts = {
    ...options,
    inlineableCalls: [importDefault, importAll],
    importDefault,
    importAll,
  };

  if (collectLocations) {
    plugins.push(
      // TODO: Only enable this during reconciling.
      importLocationsPlugin
    );
  }

  // NOTE(EvanBacon): This is effectively a replacement for the `@babel/plugin-transform-modules-commonjs`
  // plugin that's running in `@react-native/babel-preset`, but with shared names for inlining requires.
  if (options.experimentalImportSupport === true) {
    const liveBindings = options.customTransformOptions?.liveBindings !== 'false';
    plugins.push([
      liveBindings ? importExportLiveBindingsPlugin : importExportPlugin,
      {
        ...babelPluginOpts,
        // Unwrapped modules only have `require` at runtime, so the live bindings plugin keeps its
        // interop helpers there instead of calling `importAll`
        importAll: liveBindings && disableModuleWrapping ? undefined : importAll,
        performConstantFolding,
      },
    ]);
  }

  // NOTE(EvanBacon): This can basically never be safely enabled because it doesn't respect side-effects and
  // has no ability to respect side-effects because the transformer hasn't collected all dependencies yet.
  if (options.inlineRequires) {
    plugins.push([
      metroTransformPlugins.inlineRequiresPlugin,
      {
        ...babelPluginOpts,
        ignoredRequires: options.nonInlinedRequires,
      },
    ]);
  }

  // NOTE(EvanBacon): We apply this conditionally in `babel-preset-expo` with other AST transforms.
  // plugins.push([metroTransformPlugins.inlinePlugin, babelPluginOpts]);

  // TODO: This MUST be run even though no plugins are added, otherwise the babel runtime generators are broken.
  if (plugins.length) {
    const done = debugEvent.span();
    const result = nullthrows(
      transformFromAstSync(ast, '', {
        ast: true,
        babelrc: false,
        code: false,
        configFile: false,
        comments: true,
        filename,
        plugins,
        sourceMaps: false,

        // NOTE(kitten): This was done to wipe the paths/scope caches, which the `constantFoldingPlugin` needs to work,
        // but has been replaced with `programPath.scope.crawl()`.
        // Old Note from Metro:
        // > Not-Cloning the input AST here should be safe because other code paths above this call
        // > are mutating the AST as well and no code is depending on the original AST.
        // > However, switching the flag to false caused issues with ES Modules if `experimentalImportSupport` isn't used https://github.com/facebook/metro/issues/641
        // > either because one of the plugins is doing something funky or Babel messes up some caches.
        // > Make sure to test the above mentioned case before flipping the flag back to false.
        cloneInputAst: false,
      })
    );
    done('import_support', { file: debugEvent.path(filename) });
    return {
      ast: result.ast as TFile,
      metadata: result.metadata,
    };
  }
  return { ast };
}

function performConstantFolding(ast: t.File | ParseResult, { filename }: { filename: string }) {
  // NOTE(kitten): Any Babel helpers that have been added (`path.hub.addHelper(...)`) will usually not have any
  // references, and hence the `constantFoldingPlugin` below will remove them.
  // To fix the references we add an explicit `programPath.scope.crawl()`. Alternatively, we could also wipe the
  // Babel traversal cache (`traverse.cache.clear()`)
  const clearProgramScopePlugin: PluginItem = {
    visitor: {
      Program: {
        enter(path) {
          path.scope.crawl();
        },
      },
    },
  };

  // Run the constant folding plugin in its own pass, avoiding race conditions
  // with other plugins that have exit() visitors on Program (e.g. the ESM
  // transform).
  const done = debugEvent.span();
  const result = transformFromAstSync(ast, '', {
    ast: true,
    babelrc: false,
    code: false,
    configFile: false,
    comments: true,
    filename,
    plugins: [clearProgramScopePlugin, metroTransformPlugins.constantFoldingPlugin],
    sourceMaps: false,

    // NOTE(kitten): In Metro, this is also false, but only works because the prior run of `transformFromAstSync` was always
    // running with `cloneInputAst: true`.
    // This isn't needed anymore since `clearProgramScopePlugin` re-crawls the AST’s scope instead.
    cloneInputAst: false,
  })?.ast;
  done('constant_folding', { file: debugEvent.path(filename) });

  return nullthrows(result) as ParseResult;
}

async function transformJS(
  file: JSFile,
  { config, options }: TransformationContext
): Promise<TransformResponse> {
  const targetEnv = options.customTransformOptions?.environment;
  const isServerEnv = targetEnv === 'node' || targetEnv === 'react-server';

  const optimize =
    // Ensure we don't enable tree shaking for scripts or assets.
    file.type === 'js/module' &&
    String(options.customTransformOptions?.optimize) === 'true' &&
    // Disable tree shaking on JSON files.
    !file.filename.match(/\.(json|s?css|sass)$/);

  const unstable_disableModuleWrapping = optimize || config.unstable_disableModuleWrapping;

  if (optimize && !options.experimentalImportSupport) {
    // Add a warning so devs can incrementally migrate since experimentalImportSupport may cause other issues in their app.
    throw new Error(
      'Experimental graph optimizations only work with experimentalImportSupport enabled.'
    );
  }

  // Transformers can output null ASTs (if they ignore the file). In that case
  // we need to parse the module source code to get their AST.
  let ast: t.File | ParseResult =
    file.ast ?? nullthrows(parse(file.code, { sourceType: 'unambiguous' }));

  const { importDefault, importAll } = getImportNames(options, ast);

  // Add "use strict" if the file was parsed as a module, and the directive did
  // not exist yet.
  applyUseStrictDirective(ast);

  const unstable_useStaticHermesModuleFactory = Boolean(
    options.customTransformOptions?.unstable_staticHermesOptimizedRequire
  );

  // NOTE(@hassankhan): Constant folding can be an expensive/slow operation, so we limit it to
  // production builds, or files that have specifically seen a change in their exports
  if (!options.dev || file.performConstantFolding) {
    ast = performConstantFolding(ast, { filename: file.filename });
  }

  // Disable all Metro single-file optimizations when full-graph optimization will be used.
  if (!optimize) {
    ast = applyImportSupport(ast, {
      filename: file.filename,
      performConstantFolding: Boolean(file.performConstantFolding),
      options,
      importDefault,
      importAll,
      disableModuleWrapping: unstable_disableModuleWrapping === true,
    }).ast;
  }

  let dependencyMapName: string = '';
  let dependencies: readonly Dependency[];
  let wrappedAst: t.File;

  // If the module to transform is a script (meaning that is not part of the
  // dependency graph and it code will just be prepended to the bundle modules),
  // we need to wrap it differently than a commonJS module (also, scripts do
  // not have dependencies).
  let collectDependenciesOptions: CollectDependenciesOptions | undefined;
  if (file.type === 'js/script') {
    dependencies = [];
    wrappedAst = JsFileWrapping.wrapPolyfill(ast);
  } else {
    try {
      const importDeclarationLocs = file.unstable_importDeclarationLocs ?? null;

      // These values must be serializable to JSON as they're stored in the transform cache when tree shaking is enabled.
      collectDependenciesOptions = {
        asyncRequireModulePath: config.asyncRequireModulePath,
        dependencyTransformer:
          config.unstable_disableModuleWrapping === true
            ? disabledDependencyTransformer
            : undefined,
        dynamicRequires: isServerEnv
          ? // NOTE(EvanBacon): Allow arbitrary imports in server environments.
            // This requires a patch to Metro collectDeps.
            'warn'
          : getDynamicDepsBehavior(config.dynamicDepsInPackages, file.filename),
        inlineableCalls: [importDefault, importAll],
        keepRequireNames: options.dev,
        allowOptionalDependencies: config.allowOptionalDependencies,
        dependencyMapName: config.unstable_dependencyMapReservedName,
        unstable_allowRequireContext: config.unstable_allowRequireContext,
        unstable_isESMImportAtSource: null,
        // If tree shaking is enabled, then preserve the original require calls.
        // This ensures require.context calls are not broken.
        collectOnly: optimize === true,
      };

      const doneDeps = debugEvent.span();
      ({ ast, dependencies, dependencyMapName } = collectDependencies(ast, {
        ...collectDependenciesOptions,
        // This setting shouldn't be shared with the tree shaking transformer.
        dependencyTransformer:
          unstable_disableModuleWrapping === true ? disabledDependencyTransformer : undefined,
        unstable_isESMImportAtSource:
          importDeclarationLocs != null
            ? (loc: t.SourceLocation) => importDeclarationLocs.has(locToKey(loc))
            : null,
      }));
      doneDeps('collect_dependencies', {
        file: debugEvent.path(file.filename),
        count: dependencies.length,
      });

      // Ensure we use the same name for the second pass of the dependency collection in the serializer.
      collectDependenciesOptions = {
        ...collectDependenciesOptions,
        dependencyMapName,
      };
    } catch (error) {
      if (error instanceof InternalInvalidRequireCallError) {
        throw new InvalidRequireCallError(error, file.filename);
      }
      throw error;
    }

    if (unstable_disableModuleWrapping === true) {
      wrappedAst = ast;
    } else {
      // TODO: Replace this with a cheaper transform that doesn't require AST.
      ({ ast: wrappedAst } = JsFileWrapping.wrapModule(
        ast,
        importDefault,
        importAll,
        dependencyMapName,
        config.globalPrefix,
        { unstable_useStaticHermesModuleFactory }
      ));
    }
  }
  const minify = shouldMinify(options);

  const shouldNormalizePseudoGlobals =
    minify &&
    file.inputFileSize <= config.optimizationSizeLimit &&
    !config.unstable_disableNormalizePseudoGlobals;

  const reserved: string[] = [];
  if (config.unstable_dependencyMapReservedName != null) {
    reserved.push(config.unstable_dependencyMapReservedName);
  }

  if (
    shouldNormalizePseudoGlobals &&
    // TODO: If the module wrapping is disabled then the normalize function needs to change to account for not being in a body.
    !unstable_disableModuleWrapping
  ) {
    // NOTE(EvanBacon): Simply pushing this function will mutate the AST, so it must run before the `generate` step!!
    reserved.push(
      ...metroTransformPlugins.normalizePseudoGlobals(wrappedAst, {
        reservedNames: reserved,
      })
    );
  }

  const doneCodegen = debugEvent.span();
  const result = generate(
    wrappedAst,
    {
      comments: true,
      compact: config.unstable_compactOutput,
      filename: file.filename,
      retainLines: false,
      sourceFileName: file.filename,
      sourceMaps: true,
    },
    file.code
  );
  doneCodegen('codegen', { file: debugEvent.path(file.filename) });

  // `rawMappings` is omitted from `@types/babel__generator`'s
  // `GeneratorResult`, but Babel emits it whenever `sourceMaps: true`.
  const rawMappings =
    (result as { rawMappings?: BabelSourceMapSegment[] } | null)?.rawMappings ?? [];
  const generatedSourceMap = file.inputSourceMap
    ? composeSourceMaps([
        {
          version: 3,
          mappings: file.inputSourceMap.mappings,
          names: file.inputSourceMap.names,
          sources: [file.filename],
          sourcesContent: [file.inputSourceMap.originalCode],
        },
        rawMappingsToEncodedMap({
          filename: file.filename,
          source: file.code,
          rawMappings,
        }),
      ])
    : null;
  let code = result.code;
  let lineCount: number;
  let map: VlqMap;

  const minifierConfig = minify
    ? resolveMinifierConfig(config.minifierConfig, options)
    : config.minifierConfig;

  // NOTE: We might want to enable this on native + hermes when tree shaking is enabled.
  if (minify) {
    let minifiedMap: EncodedMappings;
    ({ map: minifiedMap, code } = await minifyCode(
      {
        minifierPath: config.minifierPath,
        minifierConfig,
      },
      file.filename,
      result.code,
      file.code,
      rawMappings,
      reserved,
      generatedSourceMap
        ? {
            ...generatedSourceMap,
            version: 3,
            sources: generatedSourceMap.sources.map((source) => source ?? file.filename),
          }
        : undefined
    ));
    ({ lineCount, map } = vlqMapFromEncodedMap(minifiedMap, code));
  } else if (generatedSourceMap) {
    ({ lineCount, map } = vlqMapFromEncodedMap(generatedSourceMap, code));
  } else {
    ({ lineCount, map } = vlqMapFromDecodedMap(
      (result as { decodedMap?: BabelDecodedMap } | null)?.decodedMap,
      code
    ));
  }

  const possibleReconcile: ReconcileTransformSettings | undefined =
    optimize && collectDependenciesOptions
      ? {
          inlineRequires: options.inlineRequires,
          importDefault,
          importAll,
          normalizePseudoGlobals: shouldNormalizePseudoGlobals,
          globalPrefix: config.globalPrefix,
          unstable_compactOutput: config.unstable_compactOutput,
          collectDependenciesOptions,
          minify: minify
            ? {
                minifierPath: config.minifierPath,
                minifierConfig,
              }
            : undefined,
          unstable_dependencyMapReservedName: config.unstable_dependencyMapReservedName,
          optimizationSizeLimit: config.optimizationSizeLimit,
          unstable_disableNormalizePseudoGlobals: config.unstable_disableNormalizePseudoGlobals,
          unstable_useStaticHermesModuleFactory,
        }
      : undefined;

  // Clean the AST for tree shaking by stripping non-serializable values (Symbols, functions, etc.)
  // that React Compiler and other Babel plugins may add.
  const output: ExpoJsOutput[] = [
    {
      data: {
        code,
        lineCount,
        // Reconcile re-runs Babel codegen and replaces `data.map` before any reader sees it.
        map: possibleReconcile ? { mappings: '', names: [] } : map,
        functionMap: file.functionMap,
        hasCjsExports: file.hasCjsExports,
        reactServerReference: file.reactServerReference,
        reactServerExportNames: file.reactServerExportNames,
        reactClientReference: file.reactClientReference,
        expoDomComponentReference: file.expoDomComponentReference,
        loaderReference: file.loaderReference,
        expoCacheVary: await embedCurrentFingerprints(file.cacheVary),
        ...(possibleReconcile
          ? {
              ast: wrappedAst,
              // Store settings for the module that will be used to finish transformation after graph-based optimizations
              // have finished.
              reconcile: possibleReconcile,
            }
          : {}),
      },
      type: file.type,
    },
  ];

  if (possibleReconcile) {
    // TODO(@kitten): Check why `reactCompilerFlag === true` is checked below
    const reactCompilerFlag = options.customTransformOptions?.reactCompiler as
      | 'true'
      | true
      | undefined;
    if (reactCompilerFlag === true || reactCompilerFlag === 'true') {
      try {
        return {
          dependencies,
          // React compiler adds symbols to the AST which break threading. This will ensure the
          // AST and other properties are fully serialized before being sent to the worker.
          output: JSON.parse(JSON.stringify(output)),
        };
      } catch (error: any) {
        throw new Error(`Failed to serialize output for file ${file.filename}: ${error}`);
      }
    }
  }

  return {
    dependencies,
    output,
  };
}

/** Transforms an asset file. */
async function transformAsset(
  file: AssetFile,
  context: TransformationContext
): Promise<TransformResponse> {
  const { assetRegistryPath, assetPlugins } = context.config;
  const assetArgs = {
    filename: file.filename,
    options: {
      platform: context.options.platform,
      customTransformOptions: context.options.customTransformOptions,
      projectRoot: context.projectRoot,
      publicPath: context.config.publicPath,
    },
  };

  if (isNoxcturnalTransformWorkerEnabled(context.config)) {
    const result = await assetTransformer.transformToSource(
      assetArgs,
      assetRegistryPath,
      assetPlugins
    );
    const jsFile: JSFile = {
      ...file,
      code: result.code,
      type: 'js/module/asset',
      functionMap: null,
      hasCjsExports: true,
      reactClientReference: result.reactClientReference,
    };
    const done = debugEvent.span();
    const native = transformAssetWithNoxcturnalSync({
      filename: file.filename,
      source: result.code,
      projectRoot: context.projectRoot,
      options: context.options,
      config: context.config,
    });
    done('noxcturnal:full', {
      file: debugEvent.path(file.filename),
      status: native.status,
    });
    return completeFullNoxcturnalTransform(jsFile, context, native);
  }

  const result = await assetTransformer.transform(assetArgs, assetRegistryPath, assetPlugins);

  const jsFile: JSFile = {
    ...file,
    type: 'js/module/asset',
    ast: result.ast,
    functionMap: null,
    hasCjsExports: true,
    reactClientReference: result.reactClientReference,
  };

  return transformJS(jsFile, context);
}

/**
 * Transforms a JavaScript file with Babel before processing the file with
 * the generic JavaScript transformation.
 */
async function transformJSWithBabel(
  file: JSFile,
  context: TransformationContext
): Promise<TransformResponse> {
  const { babelTransformerPath } = context.config;
  const transformer: ExpoBabelTransformer = require(babelTransformerPath);
  const sourceDefaultTransformer: ExpoBabelTransformer = require('../babel-transformer');
  const babelConfigArgs = getBabelTransformArgs(file, context);
  const isDefaultExpoTransformer = isDefaultExpoBabelTransformer(babelTransformerPath, transformer);
  const hasNonDefaultBabelConfig =
    isDefaultExpoTransformer &&
    hasNonDefaultProjectBabelConfig(
      transformer.isDefaultConfig ? transformer : sourceDefaultTransformer,
      babelConfigArgs
    );

  if (!isNoxcturnalTransformWorkerEnabled(context.config)) {
    enableExperimentalImportSupportForReactCompiler(context);
    return transformJSWithBabelFallback(file, context, transformer);
  }

  const noxcturnal = await tryTransformJSWithNoxcturnal<
    JSFile,
    TransformationContext,
    TransformResponse
  >(
    file,
    context,
    {
      hasNonDefaultBabelConfig,
      isDefaultExpoTransformer,
    },
    {
      completeFullTransform: completeNoxcturnalSourceTransform,
    }
  );
  if (noxcturnal.status === 'complete') {
    return noxcturnal.response;
  }

  enableExperimentalImportSupportForReactCompiler(context);
  return transformJSWithBabelFallback(file, context, transformer);
}

function enableExperimentalImportSupportForReactCompiler(context: TransformationContext): void {
  // HACK: React Compiler injects import statements and exits the Babel process which leaves the code in
  // a malformed state. For now, we'll enable the experimental import support which compiles import statements
  // outside of the standard Babel process.
  if (!context.options.experimentalImportSupport) {
    // TODO(@kitten): Check why `reactCompilerFlag === true` is checked below
    const reactCompilerFlag = context.options.customTransformOptions?.reactCompiler as
      | 'true'
      | true
      | undefined;
    if (reactCompilerFlag === true || reactCompilerFlag === 'true') {
      asWritable(context.options).experimentalImportSupport = true;
    }
  }
}

async function completeNoxcturnalSourceTransform(
  file: JSFile,
  context: TransformationContext,
  fullNoxcturnal: Extract<NoxcturnalMetroTransformAttempt, { status: 'complete' }>
): Promise<TransformResponse> {
  const cacheVary = fullNoxcturnal.result.metadata.cacheVary as readonly CacheVaryDim[] | undefined;
  // Graph optimization still needs the Babel AST and import metadata from transformJS.
  if (String(context.options.customTransformOptions?.optimize) === 'true') {
    return transformJS(
      {
        ...file,
        code: fullNoxcturnal.result.code,
        ast: null,
        inputSourceMap: {
          ...fullNoxcturnal.result.map,
          originalCode: file.code,
        },
        hasCjsExports:
          typeof fullNoxcturnal.result.metadata.hasCjsExports === 'boolean'
            ? fullNoxcturnal.result.metadata.hasCjsExports
            : file.hasCjsExports,
        reactServerReference:
          typeof fullNoxcturnal.result.metadata.reactServerReference === 'string'
            ? fullNoxcturnal.result.metadata.reactServerReference
            : file.reactServerReference,
        reactServerExportNames: Array.isArray(fullNoxcturnal.result.metadata.reactServerExportNames)
          ? fullNoxcturnal.result.metadata.reactServerExportNames
          : file.reactServerExportNames,
        reactClientReference:
          typeof fullNoxcturnal.result.metadata.reactClientReference === 'string'
            ? fullNoxcturnal.result.metadata.reactClientReference
            : file.reactClientReference,
        expoDomComponentReference:
          typeof fullNoxcturnal.result.metadata.expoDomComponentReference === 'string'
            ? fullNoxcturnal.result.metadata.expoDomComponentReference
            : file.expoDomComponentReference,
        loaderReference:
          typeof fullNoxcturnal.result.metadata.loaderReference === 'string'
            ? fullNoxcturnal.result.metadata.loaderReference
            : file.loaderReference,
        functionMap: fullNoxcturnal.result.functionMap ?? file.functionMap,
        cacheVary,
      },
      context
    );
  }

  return completeFullNoxcturnalTransform(file, context, fullNoxcturnal);
}

async function completeFullNoxcturnalTransform(
  file: JSFile,
  context: TransformationContext,
  fullNoxcturnal: Extract<NoxcturnalMetroTransformAttempt, { status: 'complete' }>
): Promise<TransformResponse> {
  const cacheVary = fullNoxcturnal.result.metadata.cacheVary as readonly CacheVaryDim[] | undefined;
  let code = fullNoxcturnal.result.code;
  let lineCount: number;
  let map: VlqMap;
  if (shouldMinify(context.options)) {
    const reserved =
      context.config.unstable_dependencyMapReservedName == null
        ? []
        : [context.config.unstable_dependencyMapReservedName];
    let minifiedMap: EncodedMappings;
    ({ code, map: minifiedMap } = await minifyCode(
      {
        minifierPath: context.config.minifierPath,
        minifierConfig: resolveMinifierConfig(context.config.minifierConfig, context.options),
      },
      file.filename,
      code,
      file.code,
      [],
      reserved,
      {
        version: 3,
        sources: [file.filename],
        sourcesContent: [file.code],
        names: fullNoxcturnal.result.map.names,
        mappings: fullNoxcturnal.result.map.mappings,
      }
    ));
    ({ lineCount, map } = vlqMapFromEncodedMap(minifiedMap, code));
  } else {
    ({ lineCount, map } = vlqMapFromEncodedMap(fullNoxcturnal.result.map, code));
  }

  return {
    dependencies: fullNoxcturnal.dependencies,
    output: [
      {
        type: file.type,
        data: {
          code,
          lineCount,
          map,
          functionMap: fullNoxcturnal.result.functionMap ?? file.functionMap,
          hasCjsExports:
            typeof fullNoxcturnal.result.metadata.hasCjsExports === 'boolean'
              ? fullNoxcturnal.result.metadata.hasCjsExports
              : file.hasCjsExports,
          reactServerReference:
            typeof fullNoxcturnal.result.metadata.reactServerReference === 'string'
              ? fullNoxcturnal.result.metadata.reactServerReference
              : file.reactServerReference,
          reactServerExportNames: Array.isArray(
            fullNoxcturnal.result.metadata.reactServerExportNames
          )
            ? fullNoxcturnal.result.metadata.reactServerExportNames
            : file.reactServerExportNames,
          reactClientReference:
            typeof fullNoxcturnal.result.metadata.reactClientReference === 'string'
              ? fullNoxcturnal.result.metadata.reactClientReference
              : file.reactClientReference,
          expoDomComponentReference:
            typeof fullNoxcturnal.result.metadata.expoDomComponentReference === 'string'
              ? fullNoxcturnal.result.metadata.expoDomComponentReference
              : file.expoDomComponentReference,
          loaderReference:
            typeof fullNoxcturnal.result.metadata.loaderReference === 'string'
              ? fullNoxcturnal.result.metadata.loaderReference
              : file.loaderReference,
          expoCacheVary: await embedCurrentFingerprints(cacheVary),
        },
      },
    ],
  };
}

async function transformJSWithBabelFallback(
  file: JSFile,
  context: TransformationContext,
  transformer: ExpoBabelTransformer
): Promise<TransformResponse> {
  // TODO: Add a babel plugin which returns if the module has commonjs, and if so, disable all tree shaking optimizations early.
  const transformResult = await transformer.transform(
    getBabelTransformArgs(file, context, [
      // functionMapBabelPlugin populates metadata.metro.functionMap
      functionMapBabelPlugin,
      // importLocationsPlugin populates metadata.metro.unstable_importDeclarationLocs
      importLocationsPlugin,
    ])
  );
  const metadata = transformResult.metadata as ExpoBabelFileMetadata | undefined;

  const jsFile: JSFile = {
    ...file,
    ast: transformResult.ast,
    functionMap: transformResult.metadata?.metro?.functionMap ?? null,
    unstable_importDeclarationLocs:
      transformResult?.metadata?.metro?.unstable_importDeclarationLocs,
    hasCjsExports: metadata?.hasCjsExports,
    reactServerReference: metadata?.reactServerReference,
    reactServerExportNames: metadata?.reactServerExportNames,
    reactClientReference: metadata?.reactClientReference,
    expoDomComponentReference: metadata?.expoDomComponentReference,
    loaderReference: metadata?.loaderReference,
    performConstantFolding: metadata?.performConstantFolding,
    cacheVary: metadata?.cacheVary,
  };

  return await transformJS(jsFile, context);
}

async function transformJSON(
  file: JSONFile,
  { options, config }: TransformationContext
): Promise<TransformResponse> {
  let code =
    config.unstable_disableModuleWrapping === true
      ? JsFileWrapping.jsonToCommonJS(file.code)
      : JsFileWrapping.wrapJson(file.code, config.globalPrefix);
  let encodedMap: EncodedMappings = { mappings: '', names: [] };

  const minify = shouldMinify(options);

  if (minify) {
    ({ map: encodedMap, code } = await minifyCode(config, file.filename, code, file.code, []));
  }

  let jsType: JSFileType;

  if (file.type === 'asset') {
    jsType = 'js/module/asset';
  } else if (file.type === 'script') {
    jsType = 'js/script';
  } else {
    jsType = 'js/module';
  }

  const { lineCount, map } = vlqMapFromEncodedMap(encodedMap, code);

  const output: ExpoJsOutput[] = [
    {
      data: { code, lineCount, map, functionMap: null },
      type: jsType,
    },
  ];

  return {
    dependencies: [],
    output,
  };
}

function getBabelTransformArgs(
  file: { filename: string; code: string },
  { options, config, projectRoot }: TransformationContext,
  plugins: PluginItem[] = []
): BabelTransformerArgs {
  const { inlineRequires: _, ...babelTransformerOptions } = options;
  return {
    filename: file.filename,
    options: {
      ...babelTransformerOptions,
      enableBabelRCLookup: config.enableBabelRCLookup,
      // NOTE(@kitten): Hint for babel transformer on where to look up Babel config from
      extendsBabelConfigPath:
        config.enableBabelRCLookup !== false ? config.extendsBabelConfigPath : undefined,
      // NOTE(@kitten): This shouldn't be relevant via this code path. However, in case it does,
      // this prevents us from adding imports/requires to @babel/runtime when we're transforming a script
      enableBabelRuntime: options.type === 'script' ? false : config.enableBabelRuntime,
      hermesParser: config.hermesParser,
      projectRoot,
      publicPath: config.publicPath,
      globalPrefix: config.globalPrefix,
      platform: babelTransformerOptions.platform ?? null,
    },
    plugins,
    src: file.code,
  };
}

export async function transform(
  config: ExpoJsTransformerConfig,
  projectRoot: string,
  filename: string,
  data: Buffer,
  options: JsTransformOptions
): Promise<TransformResponse> {
  const context: TransformationContext = {
    config,
    projectRoot,
    options,
  };
  const sourceCode = data.toString('utf8');

  const { unstable_dependencyMapReservedName } = config;
  if (unstable_dependencyMapReservedName != null) {
    const position = sourceCode.indexOf(unstable_dependencyMapReservedName);
    if (position > -1) {
      throw new SyntaxError(
        'Source code contains the reserved string `' +
          unstable_dependencyMapReservedName +
          '` at character offset ' +
          position
      );
    }
  }

  if (filename.endsWith('.json')) {
    const jsonFile: JSONFile = {
      filename,
      inputFileSize: data.length,
      code: sourceCode,
      type: options.type,
    };

    return transformJSON(jsonFile, context);
  }

  if (options.type === 'asset') {
    const file: AssetFile = {
      filename,
      inputFileSize: data.length,
      code: sourceCode,
      type: options.type,
    };

    return transformAsset(file, context);
  }

  const file: JSFile = {
    filename,
    inputFileSize: data.length,
    code: sourceCode,
    type: options.type === 'script' ? 'js/script' : 'js/module',
    functionMap: null,
  };

  return transformJSWithBabel(file, context);
}

// NOTE: Increment if cache becomes incompatible (original value would be '')
// 1. Added new packed source map format
// 3. Replaced the packed source map format with Metro's compact `VlqMap`
// 4. `expoCacheVary` is embedded in cached transform results
// 5. `reactServerExportNames` is embedded in cached transform results
// 6. DOM component references and dev `?file=` URLs are project-relative instead of `file://` URLs
const CACHE_VERSION = '6';

export function getCacheKey(
  config: ExpoJsTransformerConfig,
  opts?: Readonly<{ projectRoot: string }>
): string {
  const {
    // The `expo_customTransformerPath` from `./supervising-transform-worker` should not be part of the cache key
    expo_customTransformerPath: _customTransformerPath,
    babelTransformerPath,
    minifierPath,
    ...remainingConfig
  } = config;

  // TODO(@kitten): We can now tie this into `@expo/metro`, which could also simply export a static version export
  const filesKey = getMetroCacheKey([
    require.resolve(babelTransformerPath),
    resolveMinifier(minifierPath),
    require.resolve('@expo/metro/metro-transform-worker/utils/getMinifier'),
    require.resolve('./collect-dependencies'),
    require.resolve('./asset-transformer'),
    require.resolve('./resolveOptions'),
    require.resolve('@expo/metro/metro/ModuleGraph/worker/generateImportNames'),
    require.resolve('@expo/metro/metro/ModuleGraph/worker/JsFileWrapping'),
    ...metroTransformPlugins.getTransformPluginCacheKeyFiles(),
    ...getNoxcturnalCacheKeyFiles(),
  ]);

  let babelTransformer: ExpoBabelTransformerWithCacheKey = require(babelTransformerPath);

  // NOTE(@kitten): Many custom Babel transformers won't have `getCacheKey` yet and won't
  // pass ours through. We should still try to derive a cache key though, since the default
  // looks at a user's Babel config, if they have one
  if (config.extendsBabelConfigPath && !babelTransformer.getCacheKey) {
    babelTransformer = require('../babel-transformer');
  }

  const babelTransformerCacheKey = babelTransformer.getCacheKey
    ? babelTransformer.getCacheKey({
        projectRoot: opts?.projectRoot,
        enableBabelRCLookup: config.enableBabelRCLookup,
        // NOTE(@kitten): Custom modification to pass this custom Babel resolution option to `getCacheKey` for consistency
        extendsBabelConfigPath: config.extendsBabelConfigPath,
      })
    : '';

  const keyParts: string[] = [];
  if (CACHE_VERSION) {
    keyParts.push(CACHE_VERSION);
  }
  keyParts.push(filesKey, stableHash(remainingConfig).toString('hex'), babelTransformerCacheKey);
  return keyParts.join('$');
}

/**
 * Produces a Babel template that transforms an "import(...)" call into a
 * "require(...)" call to the asyncRequire specified.
 */
const makeShimAsyncRequireTemplate = template.expression(`require(ASYNC_REQUIRE_MODULE_PATH)`);

type InternalDependency = any;

const disabledDependencyTransformer: DependencyTransformer = {
  transformSyncRequire: (path) => {},
  transformImportMaybeSyncCall: () => {},
  transformImportCall: (path: NodePath, dependency: InternalDependency, state: State) => {
    // TODO: Prevent extraneous includes of the async require for normal imports.
    // HACK: Ensure the async import code is included in the bundle when an import() call is found.
    let topParent: NodePath & { _handled?: true } = path;
    while (topParent.parentPath) {
      topParent = topParent.parentPath;
    }

    if (topParent._handled) {
      return;
    }

    path.insertAfter(
      makeShimAsyncRequireTemplate({
        ASYNC_REQUIRE_MODULE_PATH: nullthrows(state.asyncRequireModulePathStringLiteral),
      })
    );
    topParent._handled = true;
  },
  transformPrefetch: () => {},
  transformIllegalDynamicRequire: () => {},
};

export function collectDependenciesForShaking(ast: t.File, options: CollectDependenciesOptions) {
  const collectDependenciesOptions = {
    ...options,

    // If tree shaking is enabled, then preserve the original require calls.
    // This ensures require.context calls are not broken.
    collectOnly: true,
  };

  return collectDependencies(ast, {
    ...collectDependenciesOptions,
    // This setting shouldn't be shared with the tree shaking transformer.
    dependencyTransformer: disabledDependencyTransformer,
  });
}
