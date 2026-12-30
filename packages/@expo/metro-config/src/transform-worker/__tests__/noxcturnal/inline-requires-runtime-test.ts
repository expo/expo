import * as babel from '@babel/core';
import { inlineRequiresPlugin, importExportPlugin } from '@expo/metro/metro-transform-plugins';
import { runInNewContext } from 'node:vm';

import { importExportLiveBindingsPlugin } from '../../../transform-plugins/importExportLiveBindings';
import { transformFileFullyWithNoxcturnalSync } from '../../noxcturnal/noxcturnal-transformer';
it('matches Babel interop, getters, import order, and ignored requires', () => {
  const sources: {
    source: string;
    first: number | number[];
    esmFirst: number | number[];
    inlinedLegacyFirst?: number | number[];
    inlinedLegacyEsmFirst?: number | number[];
  }[] = [
    {
      source: "import {value} from 'a'; export function read(){return value;}",
      first: 7,
      esmFirst: 7,
    },
    {
      source: "import value from 'a'; export function read(){return value.value;}",
      first: 7,
      esmFirst: 17,
    },
    {
      source: "import * as ns from 'a'; export function read(){return ns.value;}",
      first: 7,
      esmFirst: 7,
    },
    {
      source: "import {fn} from 'a'; export function read(){return fn();}",
      first: 7,
      esmFirst: 7,
      inlinedLegacyFirst: -1,
      inlinedLegacyEsmFirst: -1,
    },
    {
      source: "export {value} from 'a'; export function read(){return exports.value;}",
      first: 7,
      esmFirst: 7,
    },
    {
      source:
        "export {default as item} from 'a'; export function read(){return exports.item.value;}",
      first: 7,
      esmFirst: 17,
    },
    {
      source: "export * as ns from 'a'; export function read(){return exports.ns.value;}",
      first: 7,
      esmFirst: 7,
    },
    {
      source: "export * from 'a'; export function read(){return exports.value;}",
      first: 7,
      esmFirst: 7,
    },
    {
      source:
        "import {value} from 'a'; export {value}; export function read(){return exports.value;}",
      first: 7,
      esmFirst: 7,
    },
    {
      source: "import item, {value} from 'a'; export function read(){return [item.value,value];}",
      first: [7, 7],
      esmFirst: [17, 7],
    },
    {
      source: "import {value} from 'a'; export function read(__noxcturnalImport){return value;}",
      first: 7,
      esmFirst: 7,
    },
    {
      source:
        "import item from 'a'; export function read(__noxcturnalImportDefault){return item.value;}",
      first: 7,
      esmFirst: 17,
    },
    {
      source:
        "import * as item from 'a'; export function read(__noxcturnalImportAll){return item.value;}",
      first: 7,
      esmFirst: 7,
    },
    { source: "import unused from 'a'; export function read(){return 7;}", first: 7, esmFirst: 7 },
    {
      source: "import {value as unused} from 'a'; export function read(){return 7;}",
      first: 7,
      esmFirst: 7,
    },
    {
      source: "import * as unused from 'a'; export function read(){return 7;}",
      first: 7,
      esmFirst: 7,
    },
    {
      source:
        "import one from 'a'; import {value as two} from 'b'; import {value as three} from 'a'; export function read(){return [one.value,two,three];}",
      first: [7, 7, 7],
      esmFirst: [17, 7, 7],
    },
    {
      source:
        "import one, {value as two,fn} from 'a'; export function read(){return [one.value,two,fn()];}",
      first: [7, 7, 7],
      esmFirst: [17, 7, 7],
      inlinedLegacyFirst: [7, 7, -1],
      inlinedLegacyEsmFirst: [17, 7, -1],
    },
    {
      source:
        "import one from 'a'; import two from 'a'; export function read(){return [one.value,two.value];}",
      first: [7, 7],
      esmFirst: [17, 17],
    },
    {
      source:
        "import * as one from 'a'; import * as two from 'a'; export function read(){return [one.value,two.value];}",
      first: [7, 7],
      esmFirst: [7, 7],
    },
    {
      source: "import 'a'; import value from 'a'; export function read(){return value.value;}",
      first: 7,
      esmFirst: 17,
    },
    { source: "export * from 'a';", first: 7, esmFirst: 7 },
    { source: "export * as ns from 'a';", first: 7, esmFirst: 7 },
    { source: "export {default as item} from 'a';", first: 7, esmFirst: 17 },
    {
      source:
        'export default 7; export const value = 9; export function read(){return exports.default;}',
      first: 7,
      esmFirst: 7,
    },
    {
      source:
        "export {default} from 'a'; export const value = 9; export function read(){return exports.default.value;}",
      first: 7,
      esmFirst: 17,
    },
    { source: 'export default 7;', first: 7, esmFirst: 7 },
    { source: "export {default} from 'a';", first: 7, esmFirst: 17 },
  ];
  function execute(code: string, names: string[], shape: string) {
    const events: string[] = [];
    let value = 7;
    const target: any = shape === 'function' ? function () {} : {};
    Object.defineProperty(target, 'value', {
      enumerable: true,
      get() {
        events.push('get');
        return value;
      },
    });
    target.fn = function (this: unknown) {
      return this == null ? 7 : -1;
    };
    if (shape === 'esm') {
      Object.defineProperty(target, '__esModule', {
        get() {
          events.push('interop');
          return true;
        },
      });
      target.default = { value: 17 };
    }
    const cache: Record<string, unknown> = {};
    const load = (name: string) => {
      events.push(`require:${name}`);
      return target;
    };
    const def = (name: string) => {
      events.push(`default:${name}`);
      return target.__esModule ? target.default : target;
    };
    const all = (name: string) => {
      events.push(`all:${name}`);
      if (!cache[name]) cache[name] = target.__esModule ? target : { ...target, default: target };
      return cache[name];
    };
    const module = { exports: {} as any };
    const context = {
      module,
      exports: module.exports,
      require: load,
      _importDefault: def,
      _importAll: all,
      __d: (factory: (...args: unknown[]) => void) =>
        factory(context, load, def, all, module, module.exports, names),
    };
    try {
      runInNewContext(code, context);
      const before = [...events];
      events.length = 0;
      const read = () =>
        module.exports.read
          ? module.exports.read()
          : module.exports.ns
            ? module.exports.ns.value
            : module.exports.item
              ? module.exports.item.value
              : 'default' in module.exports
                ? typeof module.exports.default === 'object' ||
                  typeof module.exports.default === 'function'
                  ? module.exports.default.value
                  : module.exports.default
                : module.exports.value;
      const first = read();
      const firstEvents = [...events];
      events.length = 0;
      value = 9;
      const second = read();
      return JSON.parse(
        JSON.stringify({
          esModule: module.exports.__esModule === true,
          keys: Object.keys(module.exports),
          before,
          first,
          firstEvents,
          second,
          secondEvents: events,
        })
      );
    } catch (error) {
      const thrown = error as { name: string; message: string };
      return { error: { name: thrown.name, message: thrown.message } };
    }
  }
  for (const liveBindings of [true, false])
    for (const dev of [true, false])
      for (const ignored of [false, true])
        for (const shape of ['object', 'esm', 'function'])
          for (const {
            source,
            first,
            esmFirst,
            inlinedLegacyFirst,
            inlinedLegacyEsmFirst,
          } of sources) {
            const expectedCode = babel.transformSync(source, {
              babelrc: false,
              configFile: false,
              plugins: [
                [
                  liveBindings ? importExportLiveBindingsPlugin : importExportPlugin,
                  {
                    importDefault: '_importDefault',
                    importAll: '_importAll',
                    dev,
                    inlineRequires: true,
                  },
                ],
                [
                  inlineRequiresPlugin,
                  {
                    inlineableCalls: ['_importDefault', '_importAll'],
                    ignoredRequires: ignored ? ['a', 'b'] : [],
                  },
                ],
              ],
            })!.code!;
            const native = transformFileFullyWithNoxcturnalSync({
              source,
              filename: '/app/runtime.js',
              projectRoot: '/app',
              isDefaultExpoTransformer: true,
              options: {
                dev,
                inlinePlatform: false,
                customTransformOptions: { liveBindings: String(liveBindings) },
                experimentalImportSupport: true,
                inlineRequires: true,
                nonInlinedRequires: ignored ? ['a', 'b'] : [],
                minify: false,
                platform: 'android',
                type: 'module',
                unstable_transformProfile: 'hermes-stable',
              },
              config: {
                allowOptionalDependencies: false,
                asyncRequireModulePath: 'metro-runtime',
                globalPrefix: '',
                unstable_compactOutput: false,
              },
            });
            if (native.status !== 'complete') throw new Error(native.reason);
            const expected = execute(expectedCode, [], shape);
            const expectedFirst = shape === 'esm' ? esmFirst : first;
            const inlinedFirst = shape === 'esm' ? inlinedLegacyEsmFirst : inlinedLegacyFirst;
            const observed = 'first' in expected ? expected.first : undefined;
            const required =
              !liveBindings && !ignored && inlinedFirst !== undefined
                ? inlinedFirst
                : expectedFirst;
            expect({ source, shape, liveBindings, dev, ignored, value: observed }).toEqual({
              source,
              shape,
              liveBindings,
              dev,
              ignored,
              value: required,
            });
            const actual = execute(
              native.result.code,
              native.dependencies.map((dependency) => dependency.name),
              shape
            );
            expect({ source, liveBindings, dev, ignored, shape, ...actual }).toEqual({
              source,
              liveBindings,
              dev,
              ignored,
              shape,
              ...expected,
            });
          }
});
