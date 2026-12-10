import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

import { serializeSplitAsync } from '../fork/__tests__/serializer-test-utils';
import { reconcileTransformSerializerPlugin } from '../reconcileTransformSerializerPlugin';
import type { SerialAsset } from '../serializerAssets';
import { treeShakeSerializer } from '../treeShakeSerializerPlugin';

const { readFileSync } = jest.requireActual<typeof import('node:fs')>('node:fs');
const runtime = readFileSync(
  createRequire(require.resolve('@expo/metro/metro-runtime/polyfills/require')).resolve(
    'metro-runtime/src/polyfills/require.js'
  ),
  'utf8'
);

const processors = [treeShakeSerializer, reconcileTransformSerializerPlugin];
const options = { optimize: true, treeshake: true, sourceMaps: true };

function countFactories(assets: SerialAsset[]) {
  return assets
    .filter(({ type }) => type === 'js')
    .reduce((sum, { source }) => sum + (source.match(/^__d\(/gm)?.length ?? 0), 0);
}

function execute(assets: SerialAsset[]) {
  const context = { __DEV__: false, __METRO_GLOBAL_PREFIX__: '', value: undefined };
  runInNewContext(`globalThis.global = globalThis;\n${runtime}`, context);
  runInNewContext(assets.find(({ type }) => type === 'js')!.source, context);
  return context.value;
}

const files = {
  'index.js': `globalThis.value = greet(globalThis.prefix) + day;
    import { greet, day } from './leaf';`,
  'leaf.js': `export const day = ' Tuesday';
    export function greet(name) { return name ?? 'Hello'; }`,
};

it('emits one factory, keeps both original sources, and initializes imports before the consumer', async () => {
  const bundle = await serializeSplitAsync(files, { ...options, minify: true }, processors);
  assert.ok(Array.isArray(bundle));
  assert.equal(countFactories(bundle), 1);
  assert.equal(execute(bundle), 'Hello Tuesday');
  const { sections } = JSON.parse(bundle.find(({ type }) => type === 'map')!.source);
  const section = sections.find(
    ({ map }: { map: { sources: string[] } }) =>
      map.sources.includes('/index.js') && map.sources.includes('/leaf.js')
  );
  assert.ok(section);
  assert.equal(
    section.map.sourcesContent[section.map.sources.indexOf('/leaf.js')],
    files['leaf.js']
  );
});

it('keeps separate factories for browser development, server exports, and native', async () => {
  for (const variant of [{ dev: true }, { isServer: true }, { platform: 'ios' }]) {
    const bundle = await serializeSplitAsync(files, { ...options, ...variant }, processors);
    assert.equal(countFactories(bundle), 2);
  }
});

it('keeps separate factories for lazy and shared dependencies', async () => {
  const bundle = await serializeSplitAsync(
    {
      'index.js': `import { greet } from './leaf'; globalThis.value = greet();
        globalThis.load = () => import('./other');`,
      'other.js': `import { greet } from './leaf'; export default greet;`,
      'leaf.js': files['leaf.js'],
    },
    options,
    processors
  );
  assert.ok(Array.isArray(bundle));
  const js = bundle.filter(({ type }) => type === 'js');
  assert.equal(js.length, 2);
  assert.equal(
    js.filter(({ metadata }) => metadata.modulePaths?.includes('/app/leaf.js')).length,
    1
  );
  assert.equal(countFactories(bundle), 4); // Includes Metro's dynamic import helper.
});

it('keeps separate factories when merging changes evaluation or lexical binding', async () => {
  for (const [leaf, entry] of [
    ['export const day = globalThis.readDay()', 'globalThis.value = day;'],
    ['export const day = 1;', 'day = 2;'],
    ['export function day() { return shadowed; }', 'const shadowed = 1; globalThis.value = day();'],
    ["module.exports.day = 'CommonJS';", 'globalThis.value = day;'],
  ] as const) {
    const bundle = await serializeSplitAsync(
      { 'index.js': `import { day } from './leaf'; ${entry}`, 'leaf.js': leaf },
      options,
      processors
    );
    assert.equal(countFactories(bundle), 2);
  }
});

it('keeps separate factories for the dependencies of an import cycle', async () => {
  const bundle = await serializeSplitAsync(
    {
      'index.js': `import { loop } from './loop'; globalThis.value = loop();`,
      'loop.js': `import './index'; import { day } from './leaf'; export const loop = () => day;`,
      'leaf.js': files['leaf.js'],
    },
    options,
    processors
  );
  assert.equal(countFactories(bundle), 3);
});
