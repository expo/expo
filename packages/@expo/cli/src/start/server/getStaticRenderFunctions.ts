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

export function evalMetroAndWrapFunctions<T = Record<string, any>>(
  projectRoot: string,
  script: string,
  filename: string,
  sourceMap: string | undefined,
  isExporting: boolean,
  globalPrefix: string | null = ''
): T {
  // TODO: Add back stack trace logic that hides traces from metro-runtime and other internal modules.
  const contents = evalMetroNoHandling(projectRoot, script, filename, sourceMap, globalPrefix);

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
  globalPrefix: string | null = ''
) {
  augmentLogs(projectRoot);

  // NOTE(@kitten): `require-from-string` derives a base path from the filename we pass it,
  // but doesn't validate that the filename exists. These debug messages should help identify
  // these problems, if they occur in user projects without reproductions
  if (!fs.existsSync(path.dirname(filename))) {
    event('eval_filename_not_in_dir', { filename: event.path(filename) });
  } else if (!toPosixPath(path.dirname(filename)).startsWith(toPosixPath(projectRoot))) {
    event('eval_filename_outside_root', { filename: event.path(filename) });
  }

  const options = {
    // Resolve externals from the project root to match the resolver rather than from the bundle's
    // entry directory.
    // TODO: DVT-179
    paths: [...Module._nodeModulePaths(projectRoot)],
    cache: false,
    sourceMap: sourceMap && toFlatSourceMap(sourceMap),
  };
  const evaluate = profile(evalModule, 'eval-metro-bundle');

  // RSC chunks register modules in the runtime installed by an earlier bundle.
  if (globalPrefix === null) return evaluate(src, filename, options);

  // Lazy imports must use this bundle's require after we restore the globals.
  src += '\nfunction $$require_external(id) { return require(id); }';
  return withIsolatedMetroGlobals(globalPrefix, () => evaluate(src, filename, options));
}

function getMetroGlobalKeys(prefix: string) {
  // NOTE(@kitten): Keep these globals in sync with Expo's fork in metro-require/require.ts.
  return [
    prefix + '__c',
    prefix + '__r',
    prefix + '__d',
    prefix + '__registerSegment',
    prefix + '__accept',
    '$RefreshReg$',
    '$RefreshSig$',
    'ErrorUtils',
    '$$require_external',
  ];
}

function withIsolatedMetroGlobals<T>(prefix: string, evaluate: () => T): T {
  const previous = getMetroGlobalKeys(prefix).map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const
  );
  try {
    // In production the require polyfill reuses an existing registry if __d is present.
    Reflect.deleteProperty(globalThis, prefix + '__d');
    return evaluate();
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

// Legacy serializers, including wrappers around Expo, may return indexed maps that Node cannot use.
function toFlatSourceMap(sourceMap: string): string {
  const parsed = JSON.parse(sourceMap);
  return 'sections' in parsed ? JSON.stringify(flattenSourceMap(parsed)) : sourceMap;
}
