/**
 * Copyright © 2024 650 Industries.
 * Copyright © 2024 dai-shi.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * From waku https://github.com/dai-shi/waku/blob/32d52242c1450b5f5965860e671ff73c42da8bd0/packages/waku/src/lib/renderers/rsc-renderer.ts
 */

// This file must remain platform agnostic for production exports.

// Import the runtime to support polyfills for webpack to load modules in the server using Metro.
import '@expo/metro-runtime/rsc/runtime';
import { decodeActionId } from 'expo-router/internal/rsc';
import type { ReactNode } from 'react';
import { renderToReadableStream, decodeReply } from 'react-server-dom-webpack/server';

import { fileURLToFilePath } from './path';
import { runWithRenderStore, type EntriesDev, type EntriesPrd } from './server';

declare namespace globalThis {
  function __webpack_chunk_load__(id: string): Promise<unknown>;
  function __webpack_require__(id: string): any;
}

export interface RenderContext<T = unknown> {
  rerender: (input: string, searchParams?: URLSearchParams) => void;
  context: T;
}

type ResolvedConfig = any;

export type RenderRscArgs = {
  // TODO:
  config: ResolvedConfig;

  // Done
  input: string;
  context: Record<string, unknown> | undefined;
  body?: ReadableStream | undefined;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  contentType?: string | undefined;
  decodedBody?: unknown;
  moduleIdCallback?: (module: {
    id: string;
    chunks: string[];
    name: string;
    async: boolean;
  }) => void;
  onError?: (err: unknown) => void;
};

type ResolveClientEntry = (
  id: string,
  server: boolean,
  name: string
) => { id: string; chunks: string[] };

type RenderRscOpts = {
  isExporting: boolean;
  entries: EntriesDev;
  resolveClientEntry: ResolveClientEntry;
  loadServerModuleRsc: (url: string) => Promise<any>;
  /** Maps the exports that `__webpack_require__` returns for a module id. */
  resolveModuleExports?: (id: string, moduleExports: unknown) => unknown;
};

export async function renderRsc(args: RenderRscArgs, opts: RenderRscOpts): Promise<ReadableStream> {
  const { input, body, contentType, context, onError } = args;
  const { resolveClientEntry, entries } = opts;

  const {
    default: { renderEntries },
    // @ts-expect-error
    buildConfig,
  } = entries as (EntriesDev & { loadModule: never; buildConfig: never }) | EntriesPrd;

  function assertServerFunctionsEnabled() {
    if (!opts.isExporting && !process.env.EXPO_UNSTABLE_SERVER_FUNCTIONS) {
      throw new Error('Experimental support for React Server Functions is not enabled');
    }
  }

  function resolveRequest(isServer: boolean, encodedId: string) {
    if (isServer) {
      assertServerFunctionsEnabled();
    }
    const [
      // File is the on-disk location of the module, this is injected during the "use client" transformation (babel).
      file,
      // The name of the import (e.g. "default" or "")
      // This will be empty when using `module.exports = ` and `require('...')`.
      name = '',
    ] = encodedId.split('#') as [string, string];

    const filePath = file.startsWith('file://') ? fileURLToFilePath(file) : file;

    args.moduleIdCallback?.({
      id: filePath,
      chunks: [
        // TODO: Add a lookup later which reads from the SSR manifest to get the correct chunk.
        // NOTE(EvanBacon): This is a placeholder since we need to render RSC to get the client boundaries, which we then inject later.
        'chunk:' + filePath,
      ],
      name,
      async: true,
    });
    // We'll augment the file path with the incoming RSC request which will forward the metro props required to make a cache hit, e.g. platform=web&...
    // This is similar to how we handle lazy bundling.
    const resolved = resolveClientEntry(filePath, isServer, name);
    return { id: resolved.id, chunks: resolved.chunks, name, async: true };
  }

  const bundlerConfig: Record<string, ReturnType<typeof resolveRequest>> = new Proxy(
    {},
    {
      get(_target, encodedId: string) {
        return resolveRequest(false, encodedId);
      },
    }
  );

  const serverConfig: Record<string, ReturnType<typeof resolveRequest>> = new Proxy(
    {},
    {
      get(_target, encodedId: string) {
        return resolveRequest(true, encodedId);
      },
    }
  );

  // @ts-ignore: Not part of global types. This is added to support server actions loading more actions.
  global[`${__METRO_GLOBAL_PREFIX__}__loadBundleAsync`] = opts.loadServerModuleRsc;
  // @ts-ignore: Not part of global types. `__webpack_require__` passes module exports through this.
  global[`${__METRO_GLOBAL_PREFIX__}__resolveModuleExports`] = opts.resolveModuleExports;

  const renderWithContext = async (
    context: Record<string, unknown> | undefined,
    input: string,
    params: unknown
  ) => {
    const renderStore = {
      context: context || {},
      rerender: () => {
        throw new Error('Cannot rerender');
      },
    };
    return runWithRenderStore(renderStore, async () => {
      const elements = await renderEntries(input, {
        params,
        buildConfig,
      });
      if (elements === null) {
        const err = new Error('No function component found at: ' + input);
        (err as any).statusCode = 404;
        throw err;
      }
      if (Object.keys(elements).some((key) => key.startsWith('_'))) {
        throw new Error('"_" prefix is reserved');
      }
      return renderToReadableStream(elements, bundlerConfig, {
        onError,
      });
    });
  };

  const renderWithContextWithAction = async (
    context: Record<string, unknown> | undefined,
    actionFn: (...args: unknown[]) => unknown,
    actionArgs: unknown[]
  ) => {
    let elementsPromise: Promise<Record<string, ReactNode>> = Promise.resolve({});
    let rendered = false;
    const renderStore = {
      context: context || {},
      rerender: async (input: string, params?: unknown) => {
        if (rendered) {
          throw new Error('already rendered');
        }
        elementsPromise = Promise.all([
          elementsPromise,
          renderEntries(input, { params, buildConfig }),
        ]).then(([oldElements, newElements]) => ({
          ...oldElements,
          // FIXME we should actually check if newElements is null and send an error
          ...newElements,
        }));
      },
    };
    return runWithRenderStore(renderStore, async () => {
      const actionValue = await actionFn(...actionArgs);
      const elements = await elementsPromise;
      rendered = true;
      if (Object.keys(elements).some((key) => key.startsWith('_'))) {
        throw new Error('"_" prefix is reserved');
      }
      return renderToReadableStream({ ...elements, _value: actionValue }, bundlerConfig, {
        onError,
      });
    });
  };

  const actionId = decodeActionId(input);
  if (actionId) {
    assertServerFunctionsEnabled();
  }
  // NOTE(@kitten): Reject before decodeReply, which loads modules for server references in any body.
  // CSRF preflight checks
  // - Enforces Sec-Fetch-Site isn't "cross-site"
  // - Otherwise, we enforce expo-platform to enforce preflight
  if (actionId || body) {
    const request = actionId ? `Server action "${actionId}"` : `Server request "${input}"`;
    const fetchSite = args.headers?.['sec-fetch-site'];
    if (args.method !== 'POST') {
      throw new Error(`${request} rejected: Invalid method`);
    } else if (fetchSite === 'cross-site') {
      throw new Error(`${request} rejected: Cross-site request`);
    } else if (!fetchSite && !args.headers?.['expo-platform']) {
      throw new Error(`${request} rejected: Missing required header`);
    }
  }

  let decodedBody: unknown | undefined = args.decodedBody;
  if (body) {
    const bodyStr = await streamToString(body);
    if (typeof contentType === 'string' && contentType.startsWith('multipart/form-data')) {
      // XXX This doesn't support streaming unlike busboy
      const formData = parseFormData(bodyStr, contentType);
      decodedBody = await decodeReply(formData, serverConfig);
    } else if (bodyStr) {
      decodedBody = await decodeReply(bodyStr, serverConfig);
    }
  }

  if (actionId) {
    const actionArgs = Array.isArray(decodedBody) ? decodedBody : [];
    const chunkInfo = serverConfig[actionId];
    if (!chunkInfo) {
      throw new Error(`Could not find server action "${actionId}" in the server config.`);
    }

    // Load module into memory.
    await Promise.all(chunkInfo.chunks.map((chunk) => globalThis.__webpack_chunk_load__(chunk)));

    // Import module.
    const mod: any = globalThis.__webpack_require__(chunkInfo.id);

    let fn: ((...args: unknown[]) => unknown) | undefined;
    if (mod == null || (typeof mod !== 'object' && typeof mod !== 'function')) {
      fn = undefined;
    } else if (chunkInfo.name === '*' || chunkInfo.name === '') {
      fn = mod.__esModule === true && Object.hasOwn(mod, 'default') ? mod.default : mod;
    } else if (Object.hasOwn(mod, chunkInfo.name)) {
      fn = mod[chunkInfo.name];
    } else {
      fn = undefined;
    }

    if (typeof fn !== 'function') {
      throw new Error(
        `Could not find server action: ${actionId}. Module: ${JSON.stringify(chunkInfo, null, 2)}`
      );
    }

    return renderWithContextWithAction(context, fn, actionArgs);
  } else {
    // method === 'GET'
    return renderWithContext(context, input, decodedBody);
  }
}

// TODO is this correct? better to use a library?
const parseFormData = (body: string, contentType: string) => {
  const boundary = contentType.split('boundary=')[1];
  const parts = body.split(`--${boundary}`);
  const formData = new FormData();
  for (const part of parts) {
    if (part.trim() === '' || part === '--') continue;
    const [rawHeaders, content] = part.split('\r\n\r\n', 2);
    const headers = rawHeaders!.split('\r\n').reduce(
      (acc, currentHeader) => {
        const [key, value] = currentHeader.split(': ');
        acc[key!.toLowerCase()] = value!;
        return acc;
      },
      {} as Record<string, string>
    );
    const contentDisposition = headers['content-disposition'];
    const nameMatch = /name="([^"]+)"/.exec(contentDisposition!);
    const filenameMatch = /filename="([^"]+)"/.exec(contentDisposition!);
    if (nameMatch) {
      const name = nameMatch[1];
      if (filenameMatch) {
        const filename = filenameMatch[1];
        const type = headers['content-type'] || 'application/octet-stream';
        const blob = new Blob([content!], { type });
        formData.append(name!, blob, filename);
      } else {
        formData.append(name!, content!.trim());
      }
    }
  }
  return formData;
};

const streamToString = async (stream: ReadableStream): Promise<string> => {
  const decoder = new TextDecoder();
  const reader = stream.getReader();
  const outs: string[] = [];
  let result: ReadableStreamReadResult<unknown>;
  do {
    result = await reader.read();
    if (result.value) {
      if (!(result.value instanceof Uint8Array)) {
        throw new Error('Unexpected buffer type');
      }
      outs.push(decoder.decode(result.value, { stream: true }));
    }
  } while (!result.done);
  outs.push(decoder.decode());
  return outs.join('');
};
