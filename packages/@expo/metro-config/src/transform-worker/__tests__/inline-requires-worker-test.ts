import type { JsTransformerConfig, JsTransformOptions } from '@expo/metro/metro-transform-worker';
import * as fs from 'fs';
import { vol } from 'memfs';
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
    for (const inlineRequires of [false]) {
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
