/**
 * Copyright © 2022 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { evalModule } from '@expo/require-utils';
import fs from 'fs';
import path from 'path';

import { IS_METRO_BUNDLE_ERROR_SYMBOL, logMetroError } from './metro/metroErrorInterface';
import { augmentLogs } from './serverLogLikeMetro';
import { SilentError } from '../../utils/errors';
import { toPosixPath } from '../../utils/filePath';
import { profile } from '../../utils/profile';

const debug = require('debug')('expo:start:server:getStaticRenderFunctions') as typeof console.log;

export function evalMetroAndWrapFunctions<T = Record<string, any>>(
  projectRoot: string,
  script: string,
  filename: string,
  sourceMap: string | undefined,
  isExporting: boolean
): T {
  // TODO: Add back stack trace logic that hides traces from metro-runtime and other internal modules.
  const contents = evalMetroNoHandling(projectRoot, script, filename, sourceMap);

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
  sourceMap?: string
) {
  augmentLogs(projectRoot);

  // NOTE(@kitten): `require-from-string` derives a base path from the filename we pass it,
  // but doesn't validate that the filename exists. These debug messages should help identify
  // these problems, if they occur in user projects without reproductions
  if (!fs.existsSync(path.dirname(filename))) {
    debug(`evalMetroNoHandling received filename in a directory that does not exist: ${filename}`);
  } else if (!toPosixPath(path.dirname(filename)).startsWith(toPosixPath(projectRoot))) {
    debug(`evalMetroNoHandling received filename outside of the project root: ${filename}`);
  }

  return profile(evalModule, 'eval-metro-bundle')(src, filename, {
    cache: false,
    sourceMap,
  });
}
