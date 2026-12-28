import type { Module } from '@expo/metro/metro/DeltaBundler/types';

import { getModuleReferences } from '../serializerAssets';

it.each([false, true])(
  'uses the current module path for cached loaders (server: %s)',
  (isServer) => {
    const output = { data: { loaderReference: '/first/app/index.js' } };
    const modules = [
      { path: '/second/app/index.js', output: [output, output] },
      { path: '/second/app/other.js', output: [{ data: {} }] },
    ] as unknown as Module[];

    expect(getModuleReferences(modules, isServer).loaderReferences).toEqual([
      '/second/app/index.js',
    ]);
  }
);
