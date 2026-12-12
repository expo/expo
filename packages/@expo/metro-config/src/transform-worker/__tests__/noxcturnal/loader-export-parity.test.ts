import * as babel from '@babel/core';
import type { JsTransformOptions } from '@expo/metro/metro-transform-worker';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  defineNativePipeline,
  defineNativePlugin,
  defineVisitor,
  transform as transformWithNoxcturnal,
} from 'noxcturnal';

import { createExpoRouterServerExportsPlugin } from '../../noxcturnal/plugins/expo-router-server-exports';
import {
  describeLoaderExportFixtures,
  PROJECT_ROOT,
  ROUTE_FILENAME,
  type BundleType,
} from './loader-export-fixtures';

// `babel-preset-expo` is a dependency of `expo`, not of this package. Its entry point does not
// export the plugin, so load the plugin source.
const babelPresetExpoRoot = path.dirname(
  createRequire(require.resolve('expo/package.json')).resolve('babel-preset-expo/package.json')
);
const { serverDataLoadersPlugin }: { serverDataLoadersPlugin: babel.PluginItem } = require(
  path.join(babelPresetExpoRoot, 'src/plugins/server-data-loaders-plugin')
);

const BABEL_CALLERS: Record<BundleType, { isServer: boolean; isLoaderBundle?: boolean }> = {
  client: { isServer: false },
  server: { isServer: true },
  loader: { isServer: true, isLoaderBundle: true },
};

const NOXCTURNAL_CUSTOM_TRANSFORM_OPTIONS: Record<BundleType, Record<string, string>> = {
  client: {},
  server: { environment: 'node' },
  loader: { environment: 'node', isLoaderBundle: 'true' },
};

const STRICT_MODE_PROLOGUE = '"use strict";\n';

describe('Babel plugin', () => {
  describeLoaderExportFixtures('babel', (source, bundleType) => {
    const result = babel.transformSync(source, {
      filename: ROUTE_FILENAME,
      babelrc: false,
      configFile: false,
      caller: {
        name: 'metro',
        platform: 'web',
        projectRoot: PROJECT_ROOT,
        supportsStaticESM: true,
        ...BABEL_CALLERS[bundleType],
      } as babel.TransformCaller,
      parserOpts: { plugins: ['typescript', 'jsx'] },
      plugins: [serverDataLoadersPlugin],
    });
    if (result?.code == null) throw new Error('Failed to transform code');

    return { code: result.code, metadata: result.metadata ?? {} };
  });
});

describe('Noxcturnal plugin', () => {
  describeLoaderExportFixtures('noxcturnal', (source, bundleType) => {
    const input = {
      filename: ROUTE_FILENAME,
      projectRoot: PROJECT_ROOT,
      source,
      options: {
        dev: false,
        platform: 'web',
        type: 'module',
        customTransformOptions: NOXCTURNAL_CUSTOM_TRANSFORM_OPTIONS[bundleType],
      } as unknown as JsTransformOptions,
      isDefaultExpoTransformer: true,
    };
    const result = transformWithNoxcturnal(
      source,
      ROUTE_FILENAME,
      defineNativePipeline({
        phases: [
          {
            name: 'router-server-exports',
            plugins: [
              createExpoRouterServerExportsPlugin({ defineNativePlugin, defineVisitor } as any),
            ],
          },
        ],
      }),
      { pluginData: { input } }
    );
    if (result.status !== 'complete') throw new Error(result.reason);
    if (!result.code.startsWith(STRICT_MODE_PROLOGUE)) {
      throw new Error('Expected Noxcturnal to add a strict mode prologue');
    }

    return { code: result.code.slice(STRICT_MODE_PROLOGUE.length), metadata: result.metadata };
  });
});
