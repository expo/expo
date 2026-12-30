import { types as t, type NodePath } from '@babel/core';
import type { BabelTransformerArgs } from '@expo/metro/metro-babel-transformer';
import type { JsTransformerConfig, JsTransformOptions } from '@expo/metro/metro-transform-worker';
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';
import * as fs from 'fs';
import { vol } from 'memfs';
import { constants, runInNewContext } from 'node:vm';
import type { NativePipeline } from 'noxcturnal';

jest.mock('fs');
jest.unmock('metro-minify-terser');
const transformerPath = require.resolve('@expo/metro-config/babel-transformer');
const transformerContents = jest
  .requireActual<typeof import('fs')>('fs')
  .readFileSync(transformerPath);
const config = {
  allowOptionalDependencies: false,
  assetPlugins: [],
  assetRegistryPath: '',
  asyncRequireModulePath: 'asyncRequire',
  babelTransformerPath: transformerPath,
  dynamicDepsInPackages: 'reject',
  enableBabelRCLookup: false,
  enableBabelRuntime: true,
  globalPrefix: '',
  hermesParser: false,
  minifierConfig: { output: { comments: false } },
  minifierPath: require.resolve('metro-minify-terser'),
  optimizationSizeLimit: 100000,
  publicPath: '/assets',
  unstable_dependencyMapReservedName: null,
  unstable_compactOutput: false,
  unstable_disableModuleWrapping: false,
  unstable_disableNormalizePseudoGlobals: false,
  unstable_allowRequireContext: false,
} as JsTransformerConfig & { unstable_noxcturnalTransformWorker?: boolean };
let worker: typeof import('../metro-transform-worker');
beforeEach(() => {
  jest.dontMock('node:fs');
  jest.resetModules();
  vol.reset();
  fs.mkdirSync('/root/local', { recursive: true });
  fs.mkdirSync(require('path').dirname(transformerPath), { recursive: true });
  fs.writeFileSync(transformerPath, transformerContents);
  worker = require('../metro-transform-worker');
});
async function pair(
  source: string,
  overrides: Partial<JsTransformOptions> = {},
  configOverrides: Partial<JsTransformerConfig> = {},
  filename = 'local/file.js'
) {
  const options: JsTransformOptions = {
    dev: true,
    inlinePlatform: false,
    inlineRequires: true,
    experimentalImportSupport: true,
    minify: false,
    platform: 'android',
    type: 'module',
    unstable_transformProfile: 'hermes-stable',
    ...overrides,
  };
  const run = (enabled: boolean) => {
    const selected = { ...config, ...configOverrides, unstable_noxcturnalTransformWorker: enabled };
    return worker.transform(selected, '/root', filename, Buffer.from(source), options);
  };
  const babel = await run(false);
  const nativeTransform = jest.spyOn(require('noxcturnal'), 'transform');
  try {
    const native = await run(true);
    expect(nativeTransform).toHaveBeenCalledTimes(1);
    expect(nativeTransform.mock.results.at(-1)!.value.status).toBe('complete');
    return { babel, native, pipeline: nativeTransform.mock.calls[0]![2] as NativePipeline };
  } finally {
    nativeTransform.mockRestore();
  }
}
type Result = Awaited<ReturnType<typeof worker.transform>>;
function execute(result: Result, globalRequire = true, modules?: Record<string, unknown>) {
  let value = 7;
  const loads: string[] = [];
  const target = {
    fn(this: unknown) {
      return this == null ? 7 : -1;
    },
    get value() {
      return value;
    },
  };
  const module = { exports: {} as { read(): unknown } };
  const names = result.dependencies.map((dependency) => dependency.name);
  const load = (name: string) => {
    if (name.startsWith('@babel/runtime/'))
      return jest.requireActual(
        require.resolve(name, { paths: [require.resolve('babel-preset-expo')] })
      );
    loads.push(name);
    return modules?.[name] ?? target;
  };
  const context = {
    module,
    exports: module.exports,
    ...(globalRequire ? { require: load } : {}),
    __d: (factory: (...args: unknown[]) => void) =>
      factory(context, load, load, load, module, module.exports, names),
  };
  runInNewContext(result.output[0]!.data.code, context);
  const before = [...loads];
  const first = module.exports.read();
  value = 9;
  const second = module.exports.read();
  return { before, first, second, loads };
}
it.each(['android', 'ios', 'web'])(
  'defers live interop until first use on %s',
  async (platform) => {
    const source = `
      import item from 'a';
      import * as ns from 'b';
      import { value } from 'c';
      let previous;
      export function read() {
        const result = [item(), ns.value, value, previous === ns];
        previous = ns;
        return result;
      }
    `;
    for (const minify of [false, true]) {
      const { babel, native } = await pair(source, { platform, dev: false, minify });
      for (const result of [babel, native]) {
        let reads = 0;
        const { before, first, second, loads } = execute(result, true, {
          a: {
            __esModule: true,
            get default() {
              const value = ++reads;
              return function (this: unknown) {
                return this === undefined ? value : -1;
              };
            },
          },
        });
        expect(before).toEqual([]);
        expect(first).toEqual([1, 7, 7, false]);
        expect(second).toEqual([2, 9, 9, true]);
        expect(loads).toEqual(['a', 'b', 'c', 'c']);
      }
    }
  }
);

it('keeps lazy interop caches distinct from helpers and shadowed aliases', async () => {
  const { babel } = await pair(`
    import interopDefault from 'a';
    import item from 'a';
    import * as interopNamespace from 'b';
    import * as ns from 'b';
    export function read(interopDefault, interopNamespace) {
      return [item.value, ns.value];
    }
  `);
  const { before, first, second } = execute(babel);
  expect(before).toEqual([]);
  expect(first).toEqual([7, 7]);
  expect(second).toEqual([9, 9]);
});

it('reuses direct re-export getters and shares interop across multiple readers', async () => {
  for (const [source, shared] of [
    ["export { default as item } from 'a';", false],
    ["export * as item from 'a';", false],
    ["import unused from 'a'; export { default as item } from 'a';", false],
    ["export * as item from 'a'; import * as unused from 'a';", false],
    ["export { default as item, default as other } from 'a';", true],
    ["export { default as item } from 'a'; import other from 'a'; export { other };", true],
    ["import * as other from 'a'; export * as item from 'a'; export { other };", true],
  ] as const) {
    const { native } = await pair(`
      ${source}
      export function read() {
        return [exports.item.value, exports.item === exports.other];
      }
    `);
    const { before, first, second, loads } = execute(native);
    expect(before).toEqual([]);
    expect(first).toEqual([7, shared]);
    expect(second).toEqual([9, shared]);
    expect(loads).toEqual(['a']);
    expect(native.output[0]!.data.code.match(/function _get_\w+\(/g) ?? []).toHaveLength(
      shared ? 1 : 0
    );
  }
});

it('keeps named, default and namespace re-exports from one dependency live', async () => {
  const source = `
    export { default as item, value } from 'a';
    export * as ns from 'a';
    export function read() {
      return [exports.item.value, exports.value, exports.ns.value, exports.ns.default === exports.item];
    }
  `;
  for (const minify of [false, true]) {
    const { babel, native } = await pair(source, { dev: false, minify });
    for (const result of [native, babel]) {
      expect(result.dependencies.map((dep) => [dep.name, dep.data.isESMImport])).toEqual([
        ['a', true],
      ]);
      const { before, first, second } = execute(result);
      expect(before).toEqual([]);
      expect(first).toEqual([7, 7, 7, true]);
      expect(second).toEqual([9, 9, 9, true]);
    }
  }
});

it.each([
  "import 'b'; export * as ns from 'b';",
  "export * as ns from 'b'; export * from 'b';",
  "import * as ns from 'b'; export { ns }; import 'b';",
])('discards a partial namespace read during a require cycle for %s', async (source) => {
  const { babel, native } = await pair(source, { dev: false });
  for (const result of [babel, native]) {
    const a = { exports: {} as { ns: { final?: number } } };
    const b: { final?: number } = {};
    let started = false;
    const load = () => {
      if (!started) {
        started = true;
        // b reads a's namespace re-export before adding its last CommonJS export.
        void a.exports.ns;
        b.final = 42;
      }
      return b;
    };
    runInNewContext(result.output[0]!.data.code, {
      __d: (factory: (...args: unknown[]) => void) =>
        factory({}, load, load, load, a, a.exports, ['b']),
    });
    expect(started).toBe(true);
    const ns = a.exports.ns;
    expect(ns.final).toBe(42);
    expect(a.exports.ns).toBe(ns);
  }
});

it('uses the star re-export to satisfy a bare import once in source order', async () => {
  const { babel, native } = await pair(`
    import 'a';
    import 'b';
    export * from 'a';
    export function read() { return exports.value; }
  `);
  for (const result of [babel, native]) {
    const { before, first, second } = execute(result);
    expect(before).toEqual(['a', 'b']);
    expect([first, second]).toEqual([7, 9]);
  }
});

it('keeps an empty re-export eager while deferring interop from the same source', async () => {
  const { babel, native } = await pair(`
    export { default as item } from 'a';
    export {} from 'a';
    export function read() {
      require('markRead')();
      return exports.item;
    }
  `);
  for (const result of [native, babel]) {
    const events: string[] = [];
    let reads = 0;
    const { before, first, second } = execute(result, true, {
      markRead: () => events.push('read'),
      a: {
        get __esModule() {
          events.push('interop');
          return true;
        },
        get default() {
          return ++reads;
        },
      },
    });
    expect(before).toEqual(['a']);
    expect(events).toEqual(['read', 'interop', 'read']);
    expect([first, second]).toEqual([1, 2]);
  }
});

it('keeps explicit side effects and excluded imports eager alongside lazy re-exports', async () => {
  const { babel, native } = await pair(
    `import item from 'a';
     import 'a';
     import * as ignored from 'b';
     export { default as other } from 'c';
     export * as ns from 'd';
     export function read() { return [item.value, ignored.value, exports.other.value, exports.ns.value]; }`,
    { nonInlinedRequires: ['b'] }
  );
  for (const result of [babel, native]) {
    const { before, first, second } = execute(result);
    expect(before).toEqual(['a', 'b']);
    expect(first).toEqual([7, 7, 7, 7]);
    expect(second).toEqual([9, 9, 9, 9]);
  }
});

it('avoids captures of real runtime helpers and dependency maps after ESM inlining', async () => {
  for (const name of ['require', 'r', 'd', 'i', 'a'])
    for (const liveBindings of [true, false])
      for (const dev of [true, false])
        for (const minify of [true, false]) {
          const source = `${name === 'i' ? "import item from 'a';" : name === 'a' ? "import * as item from 'a';" : "import {value} from 'a';"} export function read(){var ${name}=1;return ${name === 'i' || name === 'a' ? 'item.value' : 'value'}+${name};}`;
          const results = await pair(source, {
            minify,
            dev,
            customTransformOptions: { liveBindings: String(liveBindings) },
          });
          const expected = execute(results.babel);
          expect(expected.first).toBe(8);
          expect(execute(results.native)).toEqual(expected);
        }
});
it('folds before Metro module lowering without dropping import side effects', async () => {
  const results = await pair(
    "import {value} from 'a'; export function read(){return process.env.NODE_ENV === 'production' ? 7 : value;}",
    { dev: false }
  );
  const expected = execute(results.babel);
  expect(expected.before).toEqual(['a']);
  expect(execute(results.native)).toEqual(expected);
  expect(results.native.dependencies.map((d) => d.name)).toEqual(
    results.babel.dependencies.map((d) => d.name)
  );
});
it('ignores the Babel compiler selector without mutating native caller options', async () => {
  for (const source of [
    "import {value} from 'a'; export default value; export function read(){return exports.default;}",
    "import {value} from 'a'; export function read(){return value;}",
    "import item from 'a'; export function read(){return item.value;}",
    "var a = require('a'); exports.read = function(){return a.value;};",
    "import {value} from 'a'; export function read(){var require=1;return value+require;}",
  ]) {
    for (const liveBindings of [true, false]) {
      const yes = await pair(source, {
        experimentalImportSupport: true,
        customTransformOptions: { liveBindings: String(liveBindings) },
      });
      const no = await pair(source, {
        experimentalImportSupport: false,
        customTransformOptions: { liveBindings: String(liveBindings) },
      });
      expect(no.native.dependencies).toEqual(yes.native.dependencies);
      expect(no.native.output).toEqual(yes.native.output);
      expect(execute(no.native)).toEqual(execute(yes.native));
    }
  }
  const options = Object.freeze({
    dev: true,
    inlinePlatform: false,
    inlineRequires: true,
    experimentalImportSupport: false,
    minify: false,
    platform: 'android',
    type: 'module',
    unstable_transformProfile: 'hermes-stable',
  }) as JsTransformOptions;
  await worker.transform(
    { ...config, ...{ unstable_noxcturnalTransformWorker: true } },
    '/root',
    'local/file.js',
    Buffer.from('exports.read = () => typeof require;'),
    options
  );
  expect(options.experimentalImportSupport).toBe(false);
});
it('uses native Metro global handling regardless of the Babel selector', async () => {
  const results = await pair(
    'function global() {} module.exports.read = function(){return global.name;};',
    { experimentalImportSupport: false }
  );
  const enabled = await pair(
    'function global() {} module.exports.read = function(){return global.name;};',
    { experimentalImportSupport: true }
  );
  expect(execute(results.native)).toEqual(execute(enabled.native));
});
it('defers inlineRequires to reconciliation when graph optimization is enabled', async () => {
  const results = await pair(
    "var a=require('a'); module.exports.read=function(){return a.value;};",
    { customTransformOptions: { optimize: 'true' } }
  );
  expect(results.native.output[0]!.data.code).toMatch(/var a\s*=\s*require/);
  expect(execute(results.native)).toEqual(execute(results.babel));
  expect(results.native.dependencies.map((d) => d.name)).toEqual(
    results.babel.dependencies.map((d) => d.name)
  );
});

it.each([
  ["var r = require('a');\nexports.read = function(){return r.value;};", 1],
  ["import {value} from 'a'; const x = value; export function read(){return x;}", 1],
  ["// header\nimport {value} from 'a';\nexport const answer = value;", 2],
  ["var r = require('a'), x = r.value; exports.read = function(){return x;};", 1],
  ["if (__DEV__) { a(); }\nexports.read=function(){return require('a');};", 2],
  ["// header\nexport {value} from 'a';", 2],
  ["// header\nexport * from 'a';", 2],
  ["exports.read = function(){return import('a');};", 1],
  ["const promise = import('a'); exports.read = function(){return promise;};", 1],
  ["exports.read = () => import('a');", 1],
  [
    "type Props={value:number};\n// header\nimport {value} from 'a';\nexport function read(){return <label>{value}</label>;}",
    3,
    'local/file.tsx',
  ],
])(
  'frames unresolved dependencies against original source: %s',
  async (source, line, filename = 'local/file.js') => {
    const originalPath = `/root/${filename}`;
    fs.writeFileSync(originalPath, source);
    for (const inlineRequires of [false, true]) {
      const { native } = await pair(source, { inlineRequires, dev: false }, {}, filename);
      const dependency = native.dependencies.find((dep) => dep.name === 'a')!;
      expect(dependency.data.locs[0]!.start.line).toBe(line);
      jest.doMock('node:fs', () => fs);
      let error!: Error;
      jest.isolateModules(() => {
        const {
          UnableToResolveError,
        } = require('@expo/metro/metro/node-haste/DependencyGraph/ModuleResolution');
        error = new UnableToResolveError(originalPath, 'a', 'Missing module', { dependency });
      });
      expect(error.message).toMatch(new RegExp(`>\\s*${line} \\|`));
      for (const location of dependency.data.locs) {
        expect(location.end.column).toBeLessThanOrEqual(
          source.split('\n')[location.end.line - 1]!.length
        );
      }
    }
  }
);

it.each([false, true])(
  'classifies native dependencies by request semantics with inlineRequires=%s',
  async (inlineRequires) => {
    for (const [source, expected] of [
      [String.raw`import {value} from './a\u002db'; export const answer=value;`, [['./a-b', true]]],
      [
        "import {value} from './a-b'; const x=value; export function read(){return x;}",
        [['./a-b', true]],
      ],
      ['export const view=<div/>;', [['react/jsx-runtime', false]]],
      ["// 'react/jsx-runtime'\nexport const view=<div/>;", [['react/jsx-runtime', false]]],
      [
        "import {jsx} from 'react/jsx-runtime'; export const view=[jsx,<div/>];",
        [
          ['react/jsx-runtime', false],
          ['react/jsx-runtime', true],
        ],
      ],
      [
        "const runtime=require('react/jsx-runtime'); export const view=[runtime,<div/>];",
        [['react/jsx-runtime', false]],
      ],
    ] as const) {
      const { native } = await pair(source, { inlineRequires, dev: false });
      const actual = native.dependencies
        .map((dep) => [dep.name, dep.data.isESMImport])
        .sort((a, b) => Number(a[1]) - Number(b[1]));
      expect({ source, dependencies: actual }).toEqual({ source, dependencies: expected });
      expect(new Set(native.dependencies.map((dep) => dep.data.key)).size).toBe(
        native.dependencies.length
      );
    }
  }
);

it('keeps bare require references bound to the module loader', async () => {
  for (const dev of [false, true])
    for (const minify of [false, true]) {
      const results = await pair(
        "var a = require('a'); exports.read = function(){return [typeof require, require.cache, ({require}).require === require, a.value];};",
        { dev, minify }
      );
      expect(execute(results.native, false)).toEqual(execute(results.babel, false));
    }
});

it.each(
  [false, true].flatMap((inlineRequires) =>
    [
      'export const view = <div />;',
      '// hello\nexport const view = <div />;',
      "// 'react/jsx-runtime'\nexport const view = <div />;",
      '/* hello */ export const view = <div />;',
      "export const name = 'other'; export const view = <div />;",
      "export const name = 'react/jsx-runtime'; export const view = <div />;",
    ].map((source) => ({ inlineRequires, source }))
  )
)(
  'omits invented authored ranges for injected JSX: $inlineRequires $source',
  async ({ inlineRequires, source }) => {
    const results = await pair(source, { inlineRequires, dev: false });
    const runtime = results.native.dependencies.find(
      (dependency) => dependency.name === 'react/jsx-runtime'
    )!;
    expect(runtime.data.isESMImport).toBe(false);
    expect(runtime.data.locs).toEqual([]);
  }
);

it('emits native unwrapped ESM imports without Metro wrapper names', async () => {
  for (const inlineRequires of [true, false]) {
    for (const liveBindings of [true, false]) {
      for (const source of [
        "import {value} from 'a'; exports.read = function(){return value;};",
        "import item from 'a'; exports.read = function(){return item.value;};",
        "import * as item from 'a'; exports.read = function(){return item.value;};",
        "import {value} from 'a'; exports.read = function(){var require=1;return value+require+value;};",
      ]) {
        const results = await pair(
          source,
          { inlineRequires, customTransformOptions: { liveBindings: String(liveBindings) } },
          { unstable_disableModuleWrapping: true }
        );
        expect(execute(results.native).first).toBe(source.includes('var require') ? 15 : 7);
        expect(results.native.output[0]!.data.code).not.toMatch(/_dependencyMap|_require\(/);
        expect(results.native.dependencies.map((dep) => [dep.name, dep.data.isESMImport])).toEqual([
          ['a', true],
        ]);
      }
    }
  }
});

it('keeps generated interop helpers distinct from authored helper names', async () => {
  for (const [binding, importStatement] of [
    ['_interopDefault', "import item from 'a';"],
    ['_interopNamespace', "import * as item from 'a';"],
  ]) {
    const results = await pair(
      `${importStatement} function ${binding}(){return 1;} export function read(){return item.value + ${binding}();}`
    );
    expect(execute(results.native).first).toBe(8);
  }
});

it('normalizes the native selector through graph completion and keeps custom liveBindings independent', async () => {
  for (const source of [
    "import {value} from 'a'; export const answer=value;",
    "var a=require('a'); exports.read=()=>a.value;",
  ]) {
    const options = {
      experimentalImportSupport: false,
      customTransformOptions: { optimize: 'true' },
    };
    const run = (experimentalImportSupport: boolean) =>
      worker.transform(
        { ...config, ...{ unstable_noxcturnalTransformWorker: true } },
        '/root',
        'local/file.js',
        Buffer.from(source),
        {
          dev: true,
          inlinePlatform: false,
          inlineRequires: true,
          minify: false,
          platform: 'android',
          type: 'module',
          unstable_transformProfile: 'hermes-stable',
          ...options,
          experimentalImportSupport,
        }
      );
    const off = await run(false);
    const on = await run(true);
    expect(off.dependencies).toEqual(on.dependencies);
    expect(off.output).toEqual(on.output);
  }
});

it('reports unsupported native syntax without invoking a Babel fallback', async () => {
  const source = 'export const dep = require(moduleName);';
  const options = {
    dev: true,
    inlinePlatform: false,
    inlineRequires: true,
    experimentalImportSupport: false,
    minify: false,
    platform: 'android',
    type: 'module',
    unstable_transformProfile: 'hermes-stable',
  } as JsTransformOptions;
  await expect(
    worker.transform(
      { ...config, ...{ unstable_noxcturnalTransformWorker: true } },
      '/root',
      'local/file.js',
      Buffer.from(source),
      options
    )
  ).rejects.toThrow('dynamic-require');
  expect(options.experimentalImportSupport).toBe(false);
});

it('resolves authored ESM aliases and CommonJS calls through their package export conditions', async () => {
  const root = '/root/node_modules/conditional';
  const manifest = {
    name: 'conditional',
    exports: { import: './import.js', require: './require.js' },
  };
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(`${root}/package.json`, JSON.stringify(manifest));
  fs.writeFileSync(`${root}/import.js`, "module.exports={value:'import'};");
  fs.writeFileSync(`${root}/require.js`, "module.exports={value:'require'};");
  const {
    ModuleResolver,
  } = require('@expo/metro/metro/node-haste/DependencyGraph/ModuleResolution');
  const resolver = new ModuleResolver({
    projectRoot: '/root',
    assetExts: new Set(),
    sourceExts: ['js'],
    mainFields: ['main'],
    preferNativePlatform: false,
    nodeModulesPaths: [],
    disableHierarchicalLookup: false,
    extraNodeModules: {},
    getHasteModulePath: () => null,
    getHastePackagePath: () => null,
    resolveAsset: () => null,
    doesFileExist: (file: string) => fs.existsSync(file),
    fileSystemLookup: (file: string) => {
      try {
        const stat = fs.statSync(file);
        return { exists: true, type: stat.isDirectory() ? 'd' : 'f', realPath: file };
      } catch {
        return { exists: false };
      }
    },
    getPackage: (file: string) => (file === `${root}/package.json` ? manifest : null),
    getPackageForModule: (file: string) =>
      file === root || file.startsWith(`${root}/`)
        ? {
            rootPath: root,
            packageJson: manifest,
            packageRelativePath: file.slice(root.length + 1),
          }
        : null,
    unstable_conditionNames: [],
    unstable_conditionsByPlatform: {},
    unstable_enablePackageExports: true,
    reporter: { update: () => {} },
  });
  const source =
    "import {value} from 'conditional'; export const answer=value; export function read(){return [answer,require('conditional').value];}";
  for (const experimentalImportSupport of [false, true])
    for (const inlineRequires of [false, true]) {
      const { native } = await pair(source, {
        experimentalImportSupport,
        inlineRequires,
        dev: false,
      });
      const ids = native.dependencies.map(
        (dependency) =>
          resolver.resolveDependency('/root/local/file.js', dependency, false, 'android', {
            dev: false,
          }).filePath
      );
      expect(new Set(ids)).toEqual(new Set([`${root}/import.js`, `${root}/require.js`]));
      const module = { exports: {} as { read(): unknown } };
      const load = (file: string) => ({
        value: file === `${root}/import.js` ? 'import' : 'require',
      });
      const context = {
        module,
        exports: module.exports,
        __d: (factory: (...args: unknown[]) => void) =>
          factory(context, load, load, load, module, module.exports, ids),
      };
      runInNewContext(native.output[0]!.data.code, context);
      expect(module.exports.read()).toEqual(['import', 'require']);
    }
});

it.each([
  "exports.read=()=>require.resolveWeak('a');",
  "exports.read=()=>require.unstable_resolveWorker('a');",
  "exports.read=()=>require.unstable_importMaybeSync('a');",
  "exports.read=()=>import('a');",
  "exports.read=()=>new Worker(new URL('a','https://example.test'));",
])('keeps unwrapped dependency expressions free of wrapper parameters: %s', async (source) => {
  const { native } = await pair(source, {}, { unstable_disableModuleWrapping: true });
  expect(native.output[0]!.data.code).not.toMatch(/_dependencyMap|_require\(/);
});

it.each(['(fn)()', '((fn))()', '(fn)`hello`', 'fn?.()'])(
  'preserves unbound imported calls in dependency source: %s',
  async (expression) => {
    const source = `import {fn} from 'a'; export function read(){return ${expression};}`;
    for (const inlineRequires of [false, true]) {
      const results = await pair(source, { inlineRequires }, {}, 'node_modules/example/index.js');
      expect(execute(results.native).first).toBe(7);
      if (!expression.includes('`') && !expression.includes('?.')) {
        expect(execute(results.native)).toEqual(execute(results.babel));
      }
    }
  }
);

it('keeps authored CommonJS export detection stable across inlining and pseudo-global normalization', async () => {
  for (const [source, expected] of [
    ["import {value} from 'a'; export function read(){return value;}", false],
    ["exports.read=()=>require('a').value;", true],
    ['const exports={};exports.read=()=>1;', false],
    ['const module={exports:{}};module.exports.read=()=>1;', false],
  ] as const)
    for (const inlineRequires of [false, true])
      for (const minify of [false, true]) {
        const { native } = await pair(source, { inlineRequires, minify });
        expect(native.output[0]!.data.hasCjsExports).toBe(expected);
      }
});

it('preserves __proto__ shorthand as an own data property', async () => {
  for (const [declaration, inlineRequires] of [
    ["var __proto__=require('a');", true],
    ["var {value:__proto__}=require('a');", true],
    ["import {value as __proto__} from 'a';", false],
    ["import {value as __proto__} from 'a';", true],
  ] as const)
    for (const minify of [false, true]) {
      const source = `${declaration} exports.read=()=>{const object={__proto__};return [Object.hasOwn(object,'__proto__'),Object.getPrototypeOf(object)===Object.prototype,object.__proto__===__proto__];};`;
      const { native } = await pair(source, { inlineRequires, minify });
      const value = { marker: 1 };
      const target = { value };
      const module = { exports: {} as { read(): unknown } };
      const load = () => target;
      const context = {
        module,
        exports: module.exports,
        __d: (factory: (...args: unknown[]) => void) =>
          factory(
            context,
            load,
            load,
            load,
            module,
            module.exports,
            native.dependencies.map((dep) => dep.name)
          ),
      };
      runInNewContext(native.output[0]!.data.code, context);
      expect({ declaration, inlineRequires, minify, result: module.exports.read() }).toEqual({
        declaration,
        inlineRequires,
        minify,
        result: [true, true, true],
      });
    }
});

it('retains unused authored import side effects without an explicit fold policy', async () => {
  for (const dev of [false, true])
    for (const inlineRequires of [false, true]) {
      const { native } = await pair("import unused from 'a'; exports.read=()=>42;", {
        dev,
        inlineRequires,
      });
      expect(execute(native).before).toEqual(['a']);
      expect(execute(native).first).toBe(42);
    }
});

it('supports quoted module import and export names through the complete worker', async () => {
  for (const source of [
    "import {'a-b' as value} from 'a'; exports.read=()=>value;",
    "const value=7;export {value as 'a-b'};exports.read=()=>exports['a-b'];",
    "const value=7;export {value as '__proto__'};exports.read=()=>exports['__proto__'];",
  ])
    for (const inlineRequires of [false, true])
      for (const liveBindings of [false, true]) {
        const native = await worker.transform(
          { ...config, ...{ unstable_noxcturnalTransformWorker: true } },
          '/root',
          'local/file.js',
          Buffer.from(source),
          {
            dev: true,
            inlinePlatform: false,
            inlineRequires,
            experimentalImportSupport: true,
            minify: false,
            platform: 'android',
            type: 'module',
            unstable_transformProfile: 'hermes-stable',
            customTransformOptions: { liveBindings: String(liveBindings) },
          }
        );
        const module = { exports: {} as { read(): unknown } };
        const load = () => ({ 'a-b': 7 });
        const context = {
          module,
          exports: module.exports,
          __d: (factory: (...args: unknown[]) => void) =>
            factory(
              context,
              load,
              load,
              load,
              module,
              module.exports,
              native.dependencies.map((dep) => dep.name)
            ),
        };
        runInNewContext(native.output[0]!.data.code, context);
        expect(module.exports.read()).toBe(7);
      }
});

it('rejects malformed require candidates before inlining can erase argument effects', async () => {
  for (const source of [
    "var unused=require('a',sideEffect());exports.read=()=>42;",
    "var a=require('a',a);exports.read=()=>42;",
    "var a=require('a',b),b=require('b',a);exports.read=()=>42;",
    "var a=require('a',b);var b=require('b');exports.read=()=>42;",
    "var unused=require(require.resolve('a',sideEffect()));exports.read=()=>42;",
  ])
    for (const inlineRequires of [false, true]) {
      await expect(
        worker.transform(
          { ...config, ...{ unstable_noxcturnalTransformWorker: true } },
          '/root',
          'local/file.js',
          Buffer.from(source),
          {
            dev: true,
            inlinePlatform: false,
            inlineRequires,
            experimentalImportSupport: true,
            minify: false,
            platform: 'android',
            type: 'module',
            unstable_transformProfile: 'hermes-stable',
          }
        )
      ).rejects.toThrow('dynamic-require');
    }
});

it.each([
  "var {value}=require('a');exports.read=()=>value;",
  "var {value:renamed,fn}=require('a');exports.read=()=>[renamed,fn()];",
  "var {value}=require('a'),next=value;exports.read=()=>next;",
  "var {value}=require('a');exports.read=function(require){return value;};",
  "var {value}=require('a');exports.read=()=>({value});",
  "var {value}=require('a');value=4;exports.read=()=>value;",
  "var root=require('a');root.value=1;var {value}=require('a');exports.read=()=>value;",
])('matches Metro destructuring execution through the full worker: %s', async (source) => {
  for (const dev of [false, true]) {
    for (const minify of [false, true]) {
      const results = await pair(source, { dev, minify });
      expect(execute(results.native)).toEqual(execute(results.babel));
      expect(results.native.dependencies.map((d) => [d.name, d.data.isESMImport])).toEqual(
        results.babel.dependencies
          .filter((d) => !d.name.startsWith('@babel/runtime/'))
          .map((d) => [d.name, d.data.isESMImport])
      );
    }
  }
});

it('avoids scoped source diagnostics when loader names are absent', async () => {
  const { native, pipeline } = await pair(
    "import {value} from 'a'; exports.read = function(){ return String(value); };",
    { inlineRequires: false, dev: false }
  );
  const phase = pipeline.phases.find((phase) =>
    phase.name.startsWith('metro-source-dependency-diagnostics')
  )!;
  expect(phase).toBeDefined();
  const routes = phase
    .plugins!.flatMap((plugin) => plugin.visitors ?? [])
    .map((visitor) => visitor.route);
  expect(routes).not.toContain('CallExpression');
  expect(routes).not.toContain('NewExpression');
  expect(
    phase
      .plugins!.flatMap((plugin) => plugin.visitors ?? [])
      .every((visitor) => !visitor.contract.children)
  ).toBe(true);
  expect(
    native.dependencies.find((dependency) => dependency.name === 'a')!.data.locs[0]!.start.line
  ).toBe(1);
  for (const [source, filename] of [
    [
      "import {type T} from 'a';\nimport item, {value} from 'a'; export const answer=[item,value];",
      'local/file.ts',
    ],
    ["export {type T} from 'a';\nexport {value} from 'a';", 'local/file.ts'],
    ["function f(require){return require('a');}\nmodule.exports=require('a');", 'local/file.js'],
  ] as const) {
    const { native } = await pair(source, { inlineRequires: false, dev: false }, {}, filename);
    const locations = native.dependencies.find((dependency) => dependency.name === 'a')!.data.locs;
    expect(locations).toHaveLength(1);
    expect(locations[0]!.start.line).toBe(2);
  }
  const constant = await pair('export const answer = 42;', { inlineRequires: false, dev: false });
  expect(
    constant.pipeline.phases.some((phase) =>
      phase.name.startsWith('metro-source-dependency-diagnostics')
    )
  ).toBe(false);
  for (const source of [
    String.raw`module.exports = \u0072equire('a');`,
    String.raw`module.exports = new Work\u0065r(new U\u0052L('a', 'https://expo.dev'));`,
  ]) {
    const { native } = await pair(`// header\n${source}`, {
      inlineRequires: false,
      dev: false,
      platform: 'web',
    });
    expect(
      native.dependencies.find((dependency) => dependency.name === 'a')!.data.locs[0]!.start.line
    ).toBe(2);
  }
});

it.each(['node', 'react-server'])(
  'preserves unresolved server dependency calls in %s without Babel',
  async (environment) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const dev of [false, true]) {
        for (const minify of [false, true]) {
          for (const expression of [
            'import(request)',
            'require(request)',
            '__prefetchImport(request)',
            'require.unstable_importMaybeSync(request)',
          ]) {
            warn.mockClear();
            const { babel, native } = await pair(
              `module.exports = function(request) { return ${expression}; };`,
              { dev, minify, inlineRequires: false, customTransformOptions: { environment } }
            );
            expect(native.dependencies).toEqual([]);
            expect(babel.dependencies).toEqual([]);
            expect(warn).toHaveBeenCalledWith(
              expect.stringContaining('the module name is not statically known')
            );
            for (const result of [babel, native]) {
              const module = { exports: undefined as unknown as (name: string) => any };
              const load = Object.assign((name: string) => jest.requireActual(name), {
                unstable_importMaybeSync: (name: string) => jest.requireActual(name),
              });
              const context = {
                __prefetchImport: load,
                __d: (factory: (...args: unknown[]) => void) =>
                  factory(context, load, load, load, module, module.exports, []),
              };
              runInNewContext(result.output[0]!.data.code, context, {
                importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
              });
              const loaded = await module.exports('node:path');
              expect(loaded.join('/a', 'b')).toBe('/a/b');
            }
            warn.mockClear();
            const clientConfig = { ...config, unstable_noxcturnalTransformWorker: true };
            await expect(
              worker.transform(
                clientConfig,
                '/root',
                'local/client.js',
                Buffer.from(`module.exports = function(request) { return ${expression}; };`),
                {
                  dev,
                  minify,
                  type: 'module',
                  inlinePlatform: false,
                  inlineRequires: false,
                  unstable_transformProfile: 'hermes-stable',
                  platform: 'web',
                  experimentalImportSupport: true,
                }
              )
            ).rejects.toThrow();
            expect(warn).not.toHaveBeenCalled();
          }
        }
      }
    } finally {
      warn.mockRestore();
    }
  }
);

it('keeps the mappings of nodes from another file when minifying', async () => {
  const babelTransformerPath = '/root/relocating-transformer.js';
  jest.doMock(
    babelTransformerPath,
    () => ({
      transform: (args: BabelTransformerArgs) =>
        require(transformerPath).transform({
          ...args,
          // Like `react-native-worklets/plugin` does for the files it generates
          plugins: [
            {
              visitor: {
                Program({ node }: NodePath) {
                  t.traverseFast(node, ({ loc }) => {
                    if (loc) loc.filename = '/root/local/original.js';
                  });
                },
              },
            },
          ],
        }),
    }),
    { virtual: true }
  );
  const result = await worker.transform(
    { ...config, babelTransformerPath },
    '/root',
    'local/file.js',
    Buffer.from('\nglobalThis.answer = value;'),
    { dev: true, minify: true, platform: 'android', type: 'module' } as JsTransformOptions
  );
  const { code, map } = result.output[0]!.data;
  const trace = new TraceMap({ ...map, version: 3, sources: ['local/file.js'] });
  expect(originalPositionFor(trace, { line: 1, column: code.indexOf('value') })).toMatchObject({
    line: 2,
    column: 'globalThis.answer = '.length,
  });
});
