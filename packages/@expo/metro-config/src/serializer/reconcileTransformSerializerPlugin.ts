/**
 * Copyright © 2024 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type { types as t } from '@babel/core';
import generate from '@babel/generator';
import type { SerializerConfigT } from '@expo/metro/metro-config';
import { normalizePseudoGlobals } from '@expo/metro/metro-transform-plugins';
import type { MixedOutput, Module, ReadOnlyGraph } from '@expo/metro/metro/DeltaBundler/types';
import * as JsFileWrapping from '@expo/metro/metro/ModuleGraph/worker/JsFileWrapping';
import { locToKey } from '@expo/metro/metro/ModuleGraph/worker/importLocationsPlugin';
import { isResolvedDependency } from '@expo/metro/metro/lib/isResolvedDependency';
import assert from 'assert';

import type { Dependency, DependencyData } from '../transform-worker/collect-dependencies';
import collectDependencies, {
  getKeyForDependency,
  hashKey,
  InvalidRequireCallError as InternalInvalidRequireCallError,
} from '../transform-worker/collect-dependencies';
import {
  applyImportSupport,
  InvalidRequireCallError,
  minifyCode,
} from '../transform-worker/metro-transform-worker';
import type { ExpoSerializerOptions } from './fork/baseJSBundle';
import type { ExpoJsOutput } from './jsOutput';
import { isExpoJsOutput } from './jsOutput';
import { scopeHoistWebModules } from './scopeHoistWebModules';
import { hasSideEffectWithDebugTrace } from './sideEffects';
import {
  composeSourceMaps,
  vlqMapFromDecodedMap,
  vlqMapFromEncodedMap,
  type BabelDecodedMap,
  type BabelSourceMapSegment,
  type ComposableSourceMap,
  type EncodedMappings,
  type VlqMap,
} from './sourceMap';

type Serializer = NonNullable<SerializerConfigT['customSerializer']>;

type SerializerParameters = Parameters<Serializer>;

const FORCE_REQUIRE_NAME_HINTS = false;

// Some imports may change order during the transform, so we need to resort them.
// Resort the dependencies to match the current order of the AST.
export function sortDependencies(
  dependencies: readonly Dependency[],
  accordingTo: Module['dependencies']
): Map<string, Dependency> {
  // Some imports may change order during the transform, so we need to resort them.
  // Resort the dependencies to match the current order of the AST.
  const nextDependencies = new Map<string, Dependency>();

  const findDependency = (
    dep: Readonly<{
      data: DependencyData;
      name: string;
    }>
  ) => {
    const original = accordingTo.get(dep.data.key);

    // We can do a quick check first but this may not always work.
    //
    // In cases where the original import was ESM but mutated during tree-shaking (such as `export * from "./"`) then the
    // key will always be based on CJS because we need to transform before collecting a second time.
    //
    // In this case, we'll create the inverse key based on ESM to try and find the original dependency.
    if (original) {
      return original;
    }

    // Only perform the hacky inverse key check if it's this specific case that we know about, otherwise throw an error.
    if (dep.data.isESMImport === false) {
      const inverseKey = hashKey(
        getKeyForDependency({
          asyncType: dep.data.asyncType,
          isESMImport: !dep.data.isESMImport,
          name: dep.name,
          contextParams: dep.data.contextParams,
        })
      );

      if (accordingTo.has(inverseKey)) {
        return accordingTo.get(inverseKey);
      }
    }

    // If the dependency was optional, then we can skip throwing the error.
    if (dep.data.isOptional) {
      return null;
    }

    throw new Error(
      `Dependency ${dep.data.key} (${dep.name}) not found in the original module during optimization pass. Available keys: ${Array.from(
        accordingTo.entries()
      )
        .map(([key, dep]) => `${key} (${dep.data.name})`)
        .join(', ')}`
    );
  };

  // Metro uses this Map hack so we need to create a new map and add the items in the expected order.
  dependencies.forEach((dep) => {
    const original = findDependency(dep);

    // In the case of missing optional dependencies, the absolutePath will not be defined.
    if (!original) {
      nextDependencies.set(dep.data.key, {
        // @ts-expect-error: Missing async types. This could be a problem for bundle splitting.
        data: dep,
      });
    }

    nextDependencies.set(dep.data.key, {
      ...original,
      // @ts-expect-error: Missing async types. This could be a problem for bundle splitting.
      data: dep,
    });
  });

  return nextDependencies;
}

function isOptimizeEnabled(graph: ReadOnlyGraph) {
  return isEnvBoolean(graph, 'optimize');
}

export function isEnvBoolean(graph: ReadOnlyGraph, name: string): boolean {
  if (!graph.transformOptions.customTransformOptions) return false;
  return String(graph.transformOptions.customTransformOptions[name]) === 'true';
}

// This is the insane step which reconciles the second half of the transformation process but it does it uncached at the end of the bundling process when we have tree shaking completed.
export async function reconcileTransformSerializerPlugin(
  entryPoint: string,
  preModules: readonly Module<MixedOutput>[],
  graph: ReadOnlyGraph,
  options: ExpoSerializerOptions
): Promise<SerializerParameters> {
  if (!isOptimizeEnabled(graph)) {
    return [entryPoint, preModules, graph, options];
  }

  const hoisted = scopeHoistWebModules(entryPoint, preModules, graph, options);
  graph = hoisted.graph;

  // Convert all remaining AST and dependencies to standard output that Metro expects.
  // This is normally done in the transformer, but we skipped it so we could perform graph analysis (tree-shake).
  for (const value of graph.dependencies.values()) {
    for (const index in value.output) {
      const output = value.output[index];
      if (isExpoJsOutput(output)) {
        // @ts-expect-error: Typed as readonly
        value.output[index] =
          //
          await transformDependencyOutput(value, output);
      }
    }
  }

  return [entryPoint, preModules, graph, options];

  async function transformDependencyOutput(
    value: Module<MixedOutput>,
    outputItem: ExpoJsOutput
  ): Promise<ExpoJsOutput> {
    // This should be cached by the transform worker for use here to ensure close to consistent
    // results between the tree-shake and the final transform.
    const reconcile = outputItem.data.reconcile;

    if (outputItem.type !== 'js/module' || !reconcile) {
      return outputItem;
    }

    let ast = outputItem.data.ast;
    assert(ast, 'Missing AST for module: ' + value.path);
    delete outputItem.data.ast;

    const { importDefault, importAll } = reconcile;

    const sideEffectReferences = () =>
      [...value.dependencies.values()]
        .filter((dep) => {
          const fullDep = isResolvedDependency(dep)
            ? graph.dependencies.get(dep.absolutePath)
            : undefined;
          return fullDep && hasSideEffectWithDebugTrace(options, graph, fullDep)[0];
        })
        .map((dep) => dep.data.name);

    const file = applyImportSupport(ast, {
      collectLocations: true,
      filename: value.path,
      importAll,
      importDefault,
      options: {
        // NOTE: This might not be needed...
        ...graph.transformOptions,

        experimentalImportSupport: true,

        inlineRequires: reconcile.inlineRequires,
        // Add side-effects to the ignore list.
        nonInlinedRequires: reconcile.inlineRequires
          ? graph.transformOptions.nonInlinedRequires
            ? sideEffectReferences().concat(graph.transformOptions.nonInlinedRequires)
            : sideEffectReferences()
          : [],
      },
    });

    ast = file.ast;

    let dependencyMapName = '';
    let dependencies: readonly Dependency[];

    const importDeclarationLocs = file.metadata?.metro?.unstable_importDeclarationLocs ?? null;
    // This pass converts the modules to use the generated import names.
    try {
      // Rewrite the deps to use Metro runtime, collect the new dep positions.
      ({ ast, dependencies, dependencyMapName } = collectDependencies(ast, {
        ...reconcile.collectDependenciesOptions,
        unstable_isESMImportAtSource:
          importDeclarationLocs != null
            ? (loc: t.SourceLocation) => {
                return importDeclarationLocs.has(locToKey(loc));
              }
            : null,
        collectOnly: false,
        // This is here for debugging purposes.
        keepRequireNames: FORCE_REQUIRE_NAME_HINTS,
        // This setting shouldn't be shared + it can't be serialized and cached anyways.
        dependencyTransformer: undefined,
      }));
    } catch (error) {
      if (error instanceof InternalInvalidRequireCallError) {
        throw new InvalidRequireCallError(error, value.path);
      }
      throw error;
    }

    // @ts-expect-error: Mutating the value in place.
    value.dependencies =
      //
      sortDependencies(dependencies, value.dependencies);

    const { ast: wrappedAst } = JsFileWrapping.wrapModule(
      ast,
      reconcile.importDefault,
      reconcile.importAll,
      dependencyMapName,
      reconcile.globalPrefix,
      { unstable_useStaticHermesModuleFactory: reconcile.unstable_useStaticHermesModuleFactory }
    );

    const reserved: string[] = [];
    if (reconcile.unstable_dependencyMapReservedName != null) {
      reserved.push(reconcile.unstable_dependencyMapReservedName);
    }
    if (reconcile.normalizePseudoGlobals) {
      // This MUST run before `generate` as it mutates the ast out of place.
      reserved.push(
        ...normalizePseudoGlobals(wrappedAst, {
          reservedNames: reserved,
        })
      );
    }

    const hoistedModules = hoisted.sources.get(value.path);
    const sourceModules = hoistedModules && [value, ...hoistedModules];
    const result = generate(
      wrappedAst,
      {
        // comments: true,
        // https://github.com/facebook/metro/blob/6151e7eb241b15f3bb13b6302abeafc39d2ca3ad/packages/metro-config/src/defaults/index.js#L137
        compact: reconcile.unstable_compactOutput,
        filename: value.path,
        retainLines: false,
        sourceFileName: value.path,
        sourceMaps: true,
      },
      sourceModules
        ? Object.fromEntries(
            sourceModules.map((module) => [module.path, module.getSource().toString('utf-8')])
          )
        : outputItem.data.code
    );

    let hoistedMap: ComposableSourceMap | null | undefined = sourceModules && result.map;
    let code = result.code;
    let lineCount: number;
    let map: VlqMap;

    if (reconcile.minify) {
      const source = value.getSource().toString('utf-8');
      // `rawMappings` is omitted from `@types/babel__generator`'s
      // `GeneratorResult`, but Babel emits it whenever `sourceMaps: true`.
      const rawMappings = (result as { rawMappings?: BabelSourceMapSegment[] }).rawMappings ?? [];

      let minifiedMap: EncodedMappings;
      ({ map: minifiedMap, code } = await minifyCode(
        reconcile.minify,
        value.path,
        result.code,
        source,
        // Metro's minifier describes a single input file. Compose its map with
        // Babel's multi-source map after minifying the combined factory.
        hoistedMap
          ? rawMappings.map(({ generated }) => ({ generated, original: generated }))
          : rawMappings,
        reserved
      ));
      if (hoistedMap) {
        hoistedMap = composeSourceMaps([
          hoistedMap,
          { version: 3, sources: [value.path], ...minifiedMap },
        ]);
      }
      ({ lineCount, map } = hoistedMap
        ? vlqMapFromDecodedMap(null, code)
        : vlqMapFromEncodedMap(minifiedMap, code));
    } else {
      ({ lineCount, map } = vlqMapFromDecodedMap(
        hoistedMap ? null : (result as { decodedMap?: BabelDecodedMap }).decodedMap,
        code
      ));
    }

    const newData = {
      ...outputItem.data,
      code,
      lineCount,
      map,
      scopeHoistedMap:
        hoistedMap && sourceModules ? { map: hoistedMap, modules: sourceModules } : undefined,
      functionMap:
        // @ts-expect-error: https://github.com/facebook/metro/blob/6151e7eb241b15f3bb13b6302abeafc39d2ca3ad/packages/metro-transform-worker/src/index.js#L508-L512
        ast.metadata?.metro?.functionMap ??
        // @ts-expect-error: Fallback to deprecated explicitly-generated `functionMap`
        ast.functionMap ??
        outputItem.data.functionMap ??
        null,
    };
    return { ...outputItem, data: newData };
  }
}
