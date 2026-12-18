import type { MixedOutput, Module, ReadOnlyGraph } from '@expo/metro/metro/DeltaBundler';
import CountingSet from '@expo/metro/metro/lib/CountingSet';
import assert from 'assert';

import { microBundle } from '../fork/__tests__/mini-metro';
import { reconcileTransformSerializerPlugin } from '../reconcileTransformSerializerPlugin';
import { treeShakeSerializer } from '../treeShakeSerializerPlugin';
import type { SerialAsset } from '../withExpoSerializers';
import { createSerializerFromSerialProcessors } from '../withExpoSerializers';

const fs = {
  'index.js': `
import { used } from './values';
import { other } from './values';
import { lazyUnused } from './lazy';
import('./lazy').then((lazy) => console.log(lazy.lazyUsed));
console.log(used);
/* between statements */
console.log('end');
`,
  'values.js': `
export const used = 'kept';
export const other = 'other-dropped';
`,
  'lazy.js': `
export const lazyUsed = 'lazy-kept';
export const lazyUnused = 'lazy-unused';
`,
};

type SerializerArgs = Awaited<ReturnType<typeof microBundle>>;

function withInverseDependenciesFrom(
  graph: ReadOnlyGraph<MixedOutput>,
  InverseDependencies: typeof CountingSet
): ReadOnlyGraph<MixedOutput> {
  const dependencies = new Map<string, Module<MixedOutput>>();
  for (const [path, module] of graph.dependencies) {
    const inverseDependencies = new InverseDependencies<string>();
    for (const inversePath of module.inverseDependencies) {
      for (let count = module.inverseDependencies.count(inversePath); count > 0; count--) {
        inverseDependencies.add(inversePath);
      }
    }
    dependencies.set(path, { ...module, inverseDependencies });
  }
  return { ...graph, dependencies };
}

function snapshotGraph(graph: ReadOnlyGraph<MixedOutput>) {
  return structuredClone(
    [...graph.dependencies].map(([path, module]) => ({
      path,
      output: module.output,
      dependencies: [...module.dependencies],
      inverseDependencies: [...module.inverseDependencies].map((inversePath) => [
        inversePath,
        module.inverseDependencies.count(inversePath),
      ]),
    }))
  );
}

async function serializeAsync([entryPoint, preModules, graph, options]: SerializerArgs) {
  const serializer = createSerializerFromSerialProcessors(
    { projectRoot: '/app' },
    [treeShakeSerializer, reconcileTransformSerializerPlugin],
    null
  );
  const output = await serializer(entryPoint, preModules, graph, options);
  assert(typeof output === 'object' && 'artifacts' in output);
  return (output.artifacts as SerialAsset[]).map((artifact) => artifact.source).join('\n');
}

async function bundleAsync({ treeshake = true }: { treeshake?: boolean } = {}) {
  return microBundle({
    fs,
    options: {
      platform: 'web',
      dev: false,
      output: 'static',
      treeshake,
      optimize: true,
      splitChunks: true,
      minify: false,
      inlineRequires: true,
    },
  });
}

test.each([[true], [false]])(
  'serializing with treeshake: %s writes to neither the graph nor its transform results',
  async (treeshake) => {
    const args = await bundleAsync({ treeshake });
    const before = snapshotGraph(args[2]);

    await serializeAsync(args);

    expect(snapshotGraph(args[2])).toEqual(before);
  }
);

test('serializing keeps inverse dependency counts from another copy of Metro', async () => {
  const [entryPoint, preModules, graph, options] = await bundleAsync();
  let OtherCountingSet: typeof CountingSet = CountingSet;
  jest.isolateModules(() => {
    OtherCountingSet = require('@expo/metro/metro/lib/CountingSet').default;
  });
  expect(OtherCountingSet).not.toBe(CountingSet);
  const otherGraph = withInverseDependenciesFrom(graph, OtherCountingSet);

  const code = await serializeAsync([entryPoint, preModules, otherGraph, options]);

  expect(code).toMatch('lazy-kept');
  expect(code).not.toMatch('-dropped');
});

test('serializing keeps a comment shared by two statements once', async () => {
  const code = await serializeAsync(await bundleAsync());

  expect(code.split('/* between statements */')).toHaveLength(2);
});
