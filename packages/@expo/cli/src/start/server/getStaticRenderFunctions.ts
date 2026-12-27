/**
 * Copyright © 2022 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { flattenSourceMap } from '@expo/metro-config/build/serializer/sourceMap';
import { evalModule } from '@expo/require-utils';
import fs from 'fs';
import Module from 'node:module';
import path from 'path';

import { SilentError } from '../../utils/errors';
import { toPosixPath } from '../../utils/filePath';
import { profile } from '../../utils/profile';
import { IS_METRO_BUNDLE_ERROR_SYMBOL, logMetroError } from './metro/metroErrorInterface';
import { event } from './metro/ssrEvents';
import { augmentLogs } from './serverLogLikeMetro';

interface RunnableBundle {
  src: string;
  // Node drops a module's source map along with the module, so it is held here.
  module: NodeModule;
  run(this: unknown, exports: unknown): void;
}

const runnableBundles = new Map<string, RunnableBundle>();

export function evalMetroAndWrapFunctions<T = Record<string, any>>(
  projectRoot: string,
  script: string,
  filename: string,
  sourceMap: string | undefined,
  isExporting: boolean
): T {
  // TODO: Add back stack trace logic that hides traces from metro-runtime and other internal modules.
  const contents = evalMetroNoHandling(projectRoot, script, filename, sourceMap, isExporting);

  if (!contents) {
    // This can happen if ErrorUtils isn't working correctly on web and failing to throw an error when a module throws.
    // This is unexpected behavior and should not be pretty formatted, therefore we're avoiding CommandError.
    throw new Error(
      '[Expo SSR] Module returned undefined, this could be due to a misconfiguration in Metro error handling'
    );
  }
  // wrap each function with a try/catch that uses Metro's error formatter
  return Object.keys(contents).reduce((acc, key) => {
    const fn = contents[key];
    if (typeof fn !== 'function') {
      return { ...acc, [key]: fn };
    }

    acc[key] = async function (...props: any[]) {
      try {
        return await fn.apply(this, props);
      } catch (error: any) {
        await logMetroError(projectRoot, { error });

        if (isExporting || error[IS_METRO_BUNDLE_ERROR_SYMBOL]) {
          throw error;
        } else {
          // TODO: When does this happen?
          throw new SilentError(error);
        }
      }
    };
    return acc;
  }, {} as any);
}

export function evalMetroNoHandling(
  projectRoot: string,
  src: string,
  filename: string,
  sourceMap?: string,
  isExporting = false
) {
  augmentLogs(projectRoot);

  if (isExporting) {
    return compileMetroBundle(projectRoot, src, filename, sourceMap);
  }

  const { module, run } = getRunnableBundle(projectRoot, src, filename, sourceMap);
  module.exports = {};
  run.call(module.exports, module.exports);
  return module.exports;
}

function getRunnableBundle(
  projectRoot: string,
  src: string,
  filename: string,
  sourceMap: string | undefined
): RunnableBundle {
  const cachedBundle = runnableBundles.get(filename);
  if (cachedBundle?.src === src) {
    return cachedBundle;
  }
  const { module, run } = compileMetroBundle(
    projectRoot,
    `module.exports = { module, run(exports) {${src}\n} };`,
    filename,
    sourceMap
  );
  const bundle: RunnableBundle = { src, module, run };
  runnableBundles.set(filename, bundle);
  return bundle;
}

function compileMetroBundle(
  projectRoot: string,
  src: string,
  filename: string,
  sourceMap: string | undefined
) {
  // NOTE(@kitten): `require-from-string` derives a base path from the filename we pass it,
  // but doesn't validate that the filename exists. These debug messages should help identify
  // these problems, if they occur in user projects without reproductions
  if (!fs.existsSync(path.dirname(filename))) {
    event('eval_filename_not_in_dir', { filename: event.path(filename) });
  } else if (!toPosixPath(path.dirname(filename)).startsWith(toPosixPath(projectRoot))) {
    event('eval_filename_outside_root', { filename: event.path(filename) });
  }

  return profile(evalModule, 'eval-metro-bundle')(src, filename, {
    // Resolve externals from the project root to match the resolver rather than from the bundle's
    // entry directory.
    // TODO: DVT-179
    paths: [...Module._nodeModulePaths(projectRoot)],
    cache: false,
    sourceMap: sourceMap && toFlatSourceMap(sourceMap),
  });
}

// Legacy serializers, including wrappers around Expo, may return indexed maps that Node cannot use.
function toFlatSourceMap(sourceMap: string): string {
  const parsed = JSON.parse(sourceMap);
  return 'sections' in parsed ? JSON.stringify(flattenSourceMap(parsed)) : sourceMap;
}
