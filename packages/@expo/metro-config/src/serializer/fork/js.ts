/**
 * Copyright © 2022 650 Industries.
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * Fork of the metro helper, but with bundle splitting support.
 * https://github.com/facebook/metro/blob/bbdd7d7c5e6e0feb50a9967ffae1f723c1d7c4e8/packages/metro/src/DeltaBundler/Serializers/helpers/js.js#L1
 */

import { addParamsToDefineCall } from '@expo/metro/metro-transform-plugins';
import type { JsOutput } from '@expo/metro/metro-transform-worker';
import type { MixedOutput, Module } from '@expo/metro/metro/DeltaBundler';
import { inlineModuleIdReferences } from '@expo/metro/metro/DeltaBundler/Serializers/helpers/js';
import type { SerializerOptions } from '@expo/metro/metro/DeltaBundler/types';
import { isResolvedDependency } from '@expo/metro/metro/lib/isResolvedDependency';
import { RESERVED_STRING } from '@expo/metro/metro/lib/reservedString';
import assert from 'assert';
import jscSafeUrl from 'jsc-safe-url';
import path from 'path';

import type { AsyncDependencyType } from '../../transform-worker/collect-dependencies';
import { toPosixPath as normalizePathSeparatorsToPosix } from '../../utils/filePath';
import type { AsyncModulePaths } from '../serializerAssets';

const MODULE_ID_PLACEHOLDER = `${RESERVED_STRING}MODULE_ID`;

export type Options = Pick<
  SerializerOptions,
  'unstable_getAsyncDependencyPath' | 'dependencyMapReservedName' | 'unstable_inlineDependencyMap'
> & {
  createModuleId: (module: string) => number | string;
  dev: boolean;
  includeAsyncPaths: boolean;
  projectRoot: string;
  serverRoot: string;
  sourceUrl?: string | null;
  splitChunks: boolean;
  computedAsyncModulePaths: Record<string, string> | null;
};

export function wrapModule(
  module: Module,
  options: Options
): { src: string; paths: AsyncModulePaths } {
  const output = getJsOutput(module);

  if (output.type.startsWith('js/script')) {
    return { src: output.data.code, paths: {} };
  }

  const { params, paths, moduleId, dependencyIds } = getModuleParams(module, options);
  const code = inlineModuleIdPlaceholder(output.data.code, moduleId);

  if (options.unstable_inlineDependencyMap === true && options.dependencyMapReservedName != null) {
    const inlinedCode = inlineModuleIdReferences(
      code,
      options.dependencyMapReservedName,
      dependencyIds.map((id) => (id == null ? 'null' : id))
    );
    // `import()` reads `<dependencyMap>.paths`, so a module with async dependencies gets `{paths}`,
    // even if `paths` is empty. Otherwise, in dev, `null` keeps the verbose name in its position.
    const hasAsyncDependencies = Array.from(module.dependencies.values()).some(
      (dependency) => dependency.data.data.asyncType != null
    );
    const inlinedParams: unknown[] = [moduleId];
    if (hasAsyncDependencies) {
      inlinedParams.push({ paths });
    } else if (options.dev) {
      inlinedParams.push(null);
    }
    inlinedParams.push(...params.slice(2));
    return { src: addParamsToDefineCall(inlinedCode, ...inlinedParams), paths };
  }

  const src = addParamsToDefineCall(code, ...params);
  return { src, paths };
}

/**
 * Replaces the module ID placeholder, which the transformer emits in
 * `$SHBuiltin.moduleFactory(<placeholder>, factory)` under
 * `unstable_staticHermesOptimizedRequire`, with the module's ID, right-padded to the placeholder's
 * length so that the code after it keeps its columns and the module's source map stays valid. For
 * module ID 42:
 *
 *   __d($SHBuiltin.moduleFactory(_$$_METRO_MODULE_ID, function (...) {...}));
 *   __d($SHBuiltin.moduleFactory(42                 , function (...) {...}));
 *
 * Minified code puts the whole module on one line, so without the padding the entire module's
 * mappings would be wrong.
 *
 * TODO: Import Metro's `inlineModuleIdPlaceholder` (https://github.com/react/metro/pull/2421,
 * exported in https://github.com/react/metro/pull/2436) once `@expo/metro` includes both.
 */
function inlineModuleIdPlaceholder(code: string, moduleId: number | string): string {
  const index = code.indexOf(MODULE_ID_PLACEHOLDER);
  if (index === -1) {
    return code;
  }
  const idStr = JSON.stringify(moduleId);
  if (idStr.length > MODULE_ID_PLACEHOLDER.length) {
    throw new Error(
      `The module ID ${idStr} is longer than ${MODULE_ID_PLACEHOLDER}, so the bundler cannot write it into the Static Hermes module factory without breaking the source map. Use a createModuleIdFactory that returns shorter IDs, or turn off unstable_staticHermesOptimizedRequire.`
    );
  }
  return (
    code.slice(0, index) +
    idStr.padEnd(MODULE_ID_PLACEHOLDER.length) +
    code.slice(index + MODULE_ID_PLACEHOLDER.length)
  );
}

export function getModuleParams(
  module: Module,
  options: Pick<
    Options,
    | 'createModuleId'
    | 'sourceUrl'
    | 'includeAsyncPaths'
    | 'serverRoot'
    | 'splitChunks'
    | 'dev'
    | 'projectRoot'
    | 'computedAsyncModulePaths'
    | 'unstable_getAsyncDependencyPath'
  >
): {
  params: any[];
  paths: AsyncModulePaths;
  moduleId: number | string;
  dependencyIds: (number | string | null)[];
} {
  const moduleId = options.createModuleId(module.path);

  const paths: AsyncModulePaths = {};
  let hasPaths = false;

  const dependencyMapArray = Array.from(module.dependencies.values()).map((dependency) => {
    if (!isResolvedDependency(dependency)) {
      return null;
    }
    let modulePath = dependency.absolutePath;

    if (modulePath == null) {
      if (dependency.data.data.isOptional) {
        // For optional dependencies, that could not be resolved.
        modulePath = dependency.data.name;
      } else {
        throw new Error(
          `Module "${module.path}" has a dependency with missing absolutePath: ${JSON.stringify(
            dependency,
            null,
            2
          )}`
        );
      }
    }
    const id = options.createModuleId(modulePath);
    if (
      // NOTE(EvanBacon): Disabled this to ensure that paths are provided even when the entire bundle
      // is created. This is required for production bundle splitting.
      // options.includeAsyncPaths &&

      dependency.data.data.asyncType != null
    ) {
      if (options.unstable_getAsyncDependencyPath) {
        // Prefer the callback: production exports also set sourceUrl.
        if (options.includeAsyncPaths) {
          const asyncPath = options.unstable_getAsyncDependencyPath(dependency, options);
          if (asyncPath != null) {
            assert(
              typeof asyncPath === 'string' ||
                (Array.isArray(asyncPath) && asyncPath.every((path) => typeof path === 'string')),
              `Async path for ${dependency.absolutePath} must be a string or an array of strings.`
            );
            paths[id] = asyncPath;
            hasPaths = true;
          }
        }
      } else if (options.includeAsyncPaths) {
        if (options.sourceUrl) {
          hasPaths = true;
          // TODO: Only include path if the target is not in the bundle

          // Construct a server-relative URL for the split bundle, propagating
          // most parameters from the main bundle's URL.

          const { searchParams } = new URL(jscSafeUrl.toNormalUrl(options.sourceUrl));
          if ((dependency.data.data.asyncType as AsyncDependencyType | null) === 'worker') {
            // Include all modules and run the module when of type worker.
            searchParams.set('modulesOnly', 'false');
            searchParams.set('runModule', 'true');
            searchParams.delete('shallow');
          } else {
            searchParams.set('modulesOnly', 'true');
            searchParams.set('runModule', 'false');
          }

          const bundlePath = path.relative(options.serverRoot, dependency.absolutePath);
          paths[id] =
            '/' +
            path.join(
              // TODO: This is not the proper Metro URL encoding of a file path
              path.dirname(bundlePath),
              // Strip the file extension
              path.basename(bundlePath, path.extname(bundlePath))
            ) +
            '.bundle?' +
            searchParams.toString();
        }
      } else if (
        (options.splitChunks ||
          (dependency.data.data.asyncType as AsyncDependencyType) === 'worker') &&
        options.computedAsyncModulePaths != null
      ) {
        hasPaths = true;
        // A template string that we'll match and replace later when we know the content hash for a given path.
        paths[id] = options.computedAsyncModulePaths[dependency.absolutePath]!;
      }
    }
    return id;
  });

  const params = [
    moduleId,
    hasPaths
      ? {
          ...dependencyMapArray,
          paths,
        }
      : dependencyMapArray,
  ];

  if (options.dev) {
    // Add the relative path of the module to make debugging easier.
    // This is mapped to `module.verboseName` in `require.js`.
    params.push(normalizePathSeparatorsToPosix(path.relative(options.projectRoot, module.path)));
  }

  return { params, paths, moduleId, dependencyIds: dependencyMapArray };
}

export function getJsOutput(module: {
  output: readonly MixedOutput[];
  path?: string;
  // ...
}): JsOutput {
  const jsModules = module.output.filter(({ type }) => type.startsWith('js/'));

  assert(
    jsModules.length === 1,
    `Modules must have exactly one JS output, but ${module.path ?? 'unknown module'} has ${
      jsModules.length
    } JS outputs.`
  );

  const jsOutput: JsOutput = jsModules[0] as unknown as any;

  assert(
    Number.isFinite(jsOutput.data.lineCount),
    `JS output must populate lineCount, but ${module.path ?? 'unknown module'} has ${
      jsOutput.type
    } output with lineCount '${jsOutput.data.lineCount}'`
  );

  return jsOutput;
}

export function isJsModule(module: Module): boolean {
  return module.output.filter(isJsOutput).length > 0;
}

export function isJsOutput(output: MixedOutput): output is MixedOutput {
  return output.type.startsWith('js/');
}
