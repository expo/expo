import type {
  PluginOptions as EntryOptions,
  PluginTarget as EntryTarget,
  ConfigItem,
} from '@babel/core';
import generate from '@babel/generator';
import path from 'path';

import { importExportLiveBindingsPlugin } from '../../index';
import { transformToAst } from '../__mocks__/test-helpers-upstream';

type PluginEntry =
  | EntryTarget
  | ConfigItem
  | [EntryTarget]
  | [EntryTarget, EntryOptions]
  | [EntryTarget, EntryOptions, string | void];

export const makeEval = ({
  plugins = [importExportLiveBindingsPlugin],
  ...rest
}: {
  plugins?: readonly PluginEntry[];
  [option: string]: unknown;
} = {}) => {
  return (code: string | { entry: string; [request: string]: string }) => {
    const input: Record<string, string> = {
      ...(typeof code !== 'string' ? code : {}),
      entry: typeof code === 'string' ? code : code.entry,
    };

    const modules = Object.create(null);

    function transform(code: string): string {
      return generate(transformToAst(plugins, code, rest)).code;
    }

    // Mirrors Metro's runtime `importAll`, which the plugin uses for default and namespace imports when it's passed
    const namespaces = new Map<unknown, unknown>();
    function importAll(target: string): unknown {
      const exports = require(target) as any;
      if (exports && exports.__esModule) return exports;
      let namespace = namespaces.get(exports);
      if (!namespace) {
        namespace = Object.create(null);
        for (const key of Object.keys(exports)) {
          if (key === 'default') continue;
          const descriptor = Object.getOwnPropertyDescriptor(exports, key)!;
          Object.defineProperty(
            namespace,
            key,
            descriptor.get ? descriptor : { enumerable: true, get: () => exports[key] }
          );
        }
        (namespace as any).default = exports;
        namespaces.set(exports, namespace);
      }
      return namespace;
    }

    function require(target: string): unknown {
      const request = input[path.normalize(target)] != null ? path.normalize(target) : target;
      if (input[request] == null) {
        throw new Error(`Unknown request: ${request}`);
      }
      const mod =
        modules[request] ||
        (modules[request] = {
          loaded: false,
          exports: Object.create(null),
          require,
          path: request,
        });
      if (!mod.loaded) {
        mod.loaded = true;
        const code = transform(input[request]);
        // eslint-disable-next-line no-new-func
        const wrapper = new Function(
          'exports',
          'require',
          'module',
          '__filename',
          '__dirname',
          typeof rest.importAll === 'string' ? rest.importAll : '_importAll',
          code
        );
        const { exports, require, path: dirname } = mod;
        try {
          Reflect.apply(wrapper, exports, [exports, require, mod, request, dirname, importAll]);
        } catch (error) {
          (error as Error).message += ` (eval: ${dirname})`;
          throw error;
        }
      }
      return mod.exports;
    }

    const exports = require('entry') as any;
    const requests = Object.keys(modules).filter((x) => x !== 'entry');
    return { requests, exports };
  };
};
