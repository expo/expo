/**
 * Copyright © 2024 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */
// This module is bundled with Metro in web/react-server mode and redirects to platform specific renderers.
import Constants from 'expo-constants';
import type { RenderRscArgs } from 'expo-server/private';
import path from 'node:path';

import { createDebug } from '../utils/debug';
import { renderRsc } from './rsc-renderer';

declare const $$require_external: typeof require;

const debug = createDebug('expo:router:server:rsc-renderer');
// TODO(@kitten): Bundle RSC like the SSR renderer so the serializer handles chunking internally.
const serverOutputExtension = path.extname(__filename);

function serverRequire<T = any>(...targetOutputModulePath: string[]): T {
  // NOTE(@kitten): This `__dirname` will be located in the output file system, e.g. `dist/server/*`
  const filePath = path.join(__dirname, ...targetOutputModulePath);
  return $$require_external(filePath);
}

function getServerActionManifest(
  _distFolder: string,
  platform: string
): Record<
  // Input ID
  string,
  [metroId: string, chunk: string, exportNames: string[]]
> {
  const filePath = `../../rsc/${platform}/action-manifest${serverOutputExtension}`;
  return serverRequire(filePath);
}

function getSSRManifest(
  _distFolder: string,
  platform: string
): Record<
  // Input ID
  string,
  [
    // Metro ID
    string,
    // Chunk location.
    string,
  ]
> {
  const filePath = `../../rsc/${platform}/ssr-manifest${serverOutputExtension}`;
  return serverRequire(filePath);
}

// The import map allows us to use external modules from different bundling contexts.
type ImportMap = {
  router: () => Promise<import('./router').RouterModule>;
};

export async function renderRscWithImportsAsync(
  distFolder: string,
  imports: ImportMap,
  { body, platform, searchParams, config, method, input, contentType, headers }: RenderRscArgs
): Promise<ReadableStream<any>> {
  if (method === 'POST' && !body) {
    throw new Error('Server request must be provided when method is POST (server actions)');
  }

  // Must stay per-request; sharing this object across renders would leak headers between concurrent requests.
  const context = { __expo_requestHeaders: headers };
  const router = await imports.router();
  const entries = router.default({
    redirects: Constants.expoConfig?.extra?.router?.redirects,
    rewrites: Constants.expoConfig?.extra?.router?.rewrites,
  });

  const ssrManifest = getSSRManifest(distFolder, platform);
  const actionManifest = getServerActionManifest(distFolder, platform);
  return renderRsc(
    {
      body: body ?? undefined,
      context,
      config,
      input,
      method,
      headers,
      contentType,
      decodedBody: searchParams.get('x-expo-params'),
    },
    {
      isExporting: true,

      resolveClientEntry(file: string, isServer: boolean, name: string) {
        debug('resolveClientEntry', file, { isServer });

        if (isServer) {
          const actionManifestFile = actionManifest[file];

          if (actionManifestFile == null) {
            throw new Error(
              `Could not call a server function in "${file}": the file has no server functions registered by the compiler.`
            );
          }

          // NOTE(@kitten): A manifest from an older CLI has no export names and must fail closed.
          if (!actionManifestFile[2]?.includes(name)) {
            throw new Error(
              `Could not call server function "${file}#${name}": the export is not registered by the compiler as a server function.`
            );
          }

          const [id, chunk] = actionManifestFile;
          return {
            id,
            chunks: chunk ? [chunk] : [],
          };
        }

        const ssrManifestFile = ssrManifest[file];

        if (ssrManifestFile == null) {
          throw new Error(`Could not find file in SSR manifest: ${file}`);
        }

        const [id, chunk] = ssrManifestFile;
        return {
          id,
          chunks: chunk ? [chunk] : [],
        };
      },
      async loadServerModuleRsc(file) {
        debug('loadServerModuleRsc', file);
        // NOTE(@kitten): [WORKAROUND] Assumes __dirname is at `dist/server/_expo/functions/_flight`
        return serverRequire('../../../', file);
      },

      entries: entries!,
    }
  );
}

export async function renderRscAsync(
  distFolder: string,
  args: RenderRscArgs
): Promise<ReadableStream<any>> {
  const platform = args.platform;
  return renderRscWithImportsAsync(
    distFolder,
    {
      router: () => {
        // NOTE(@kitten): [WORKAROUND] Assumes __dirname is at `dist/server/_expo/functions/_flight`
        return serverRequire(`../../rsc/${platform}/router${serverOutputExtension}`);
      },
    },
    args
  );
}
