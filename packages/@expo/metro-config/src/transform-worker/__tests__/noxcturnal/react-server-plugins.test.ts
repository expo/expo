import * as babel from '@babel/core';
import type { JsTransformOptions } from '@expo/metro/metro-transform-worker';
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  defineNativePipeline,
  NativeTransformError,
  TransformSyntaxError,
  transform as transformWithNoxcturnal,
} from 'noxcturnal';
import type { PreflightPlan, PreflightTransforms } from 'noxcturnal';

import { importExportLiveBindingsPlugin } from '../../../transform-plugins/importExportLiveBindings';
import {
  createNoxcturnalSourceFacts,
  isPathInsideRoot,
  transformFileFullyWithNoxcturnal,
  transformFileFullyWithNoxcturnalSync,
  transformNodeModuleWithNoxcturnal,
  transformNodeModuleWithNoxcturnalSync,
} from '../../noxcturnal/noxcturnal-transformer';

function options(overrides: Partial<JsTransformOptions> = {}): JsTransformOptions {
  return {
    dev: false,
    experimentalImportSupport: true,
    hot: false,
    inlineRequires: false,
    minify: false,
    platform: 'ios',
    type: 'module',
    unstable_transformProfile: 'hermes-stable',
    customTransformOptions: { engine: 'hermes' },
    ...overrides,
  } as JsTransformOptions;
}

function fullConfig() {
  return {
    allowOptionalDependencies: false,
    asyncRequireModulePath: 'metro-runtime',
    globalPrefix: '',
    unstable_compactOutput: false,
  };
}

const filename = '/app/node_modules/example/index.js';
const workspaceFilename = '/app/packages/expo/build/value.js';
function canonicalModuleBody(code: string, unwrapMetroFactory = false): string {
  const file = babel.parseSync(code, { sourceType: 'script' });
  if (!file) throw new Error('Failed to parse transformed module');
  if (unwrapMetroFactory) {
    const statement = file.program.body[0];
    if (
      !babel.types.isExpressionStatement(statement) ||
      !babel.types.isCallExpression(statement.expression) ||
      !babel.types.isFunctionExpression(statement.expression.arguments[0])
    ) {
      throw new Error('Expected a Metro module factory');
    }
    const factoryBody = statement.expression.arguments[0].body;
    file.program.body = factoryBody.body;
    file.program.directives = factoryBody.directives;
    babel.traverse(file, {
      CallExpression(path) {
        if (
          babel.types.isIdentifier(path.node.callee) &&
          /REQUIRE$/.test(path.node.callee.name) &&
          babel.types.isStringLiteral(path.node.arguments[1])
        ) {
          path.replaceWith(
            babel.types.callExpression(babel.types.identifier('require'), [
              babel.types.cloneNode(path.node.arguments[1]),
            ])
          );
        }
      },
    });
  }
  babel.traverse(file, {
    StringLiteral(path) {
      path.node.extra = undefined;
    },
    VariableDeclaration(path) {
      // Block-scoping is owned by a different native phase. Normalize it here so
      // this comparison isolates only the import/export plugin's syntax.
      path.node.kind = 'var';
    },
  });
  return (
    babel.transformFromAstSync(file, undefined, {
      ast: false,
      babelrc: false,
      comments: false,
      compact: true,
      configFile: false,
    })?.code ?? ''
  );
}

const loadedBabelPresetExpo = require(
  path.join(__dirname, '../../../../../../babel-preset-expo/src')
);
const babelPresetExpo = loadedBabelPresetExpo.default ?? loadedBabelPresetExpo;
const { reactClientReferencesPlugin } = require(
  path.join(__dirname, '../../../../../../babel-preset-expo/src/plugins/client-module-proxy-plugin')
);
const requireFromBabelPresetExpo = createRequire(
  path.join(__dirname, '../../../../../../babel-preset-expo/package.json')
);
const requireFromMetroConfig = createRequire(path.join(__dirname, '../../../../package.json'));

function transformWithBabelPlugin(
  source: string,
  plugin: string,
  options?: Record<string, unknown>
): string {
  return transformWithBabelPlugins(source, [[plugin, options]]);
}

function transformWithBabelPlugins(
  source: string,
  plugins: readonly [string, Record<string, unknown> | undefined][],
  filename = '/app/node_modules/example/lowering.js'
): string {
  const result = babel.transformSync(source, {
    filename,
    babelrc: false,
    configFile: false,
    compact: false,
    comments: false,
    plugins: plugins.map(([plugin, options]) => {
      let loadedPlugin: any;
      try {
        loadedPlugin = requireFromBabelPresetExpo(plugin);
      } catch {
        loadedPlugin = requireFromMetroConfig(plugin);
      }
      return [loadedPlugin.default ?? loadedPlugin, options];
    }),
  });
  if (!result?.code) throw new Error('Babel plugins produced no output');
  return result.code;
}

function transformWithNativeToggle(source: string, transforms: PreflightTransforms): string {
  const result = transformWithNoxcturnal(
    source,
    '/app/node_modules/example/lowering.js',
    defineNativePipeline({
      phases: [
        {
          name: 'lowering',
          native: {
            transforms,
            helpers: {
              mode: 'runtime',
              moduleName: '@babel/runtime',
              version: '7.29.2',
            },
          },
        },
      ],
    })
  );
  if (result.status !== 'complete') throw new Error(result.reason);
  return result.code;
}

function transformWithNativePlan(source: string, filename: string, plan: PreflightPlan): string {
  const result = transformWithNoxcturnal(
    source,
    filename,
    defineNativePipeline({
      phases: [{ name: 'language', native: plan }],
    }),
    {
      parser: filename.endsWith('.tsx') ? 'tsx' : 'jsx',
    }
  );
  if (result.status !== 'complete') throw new Error(result.reason);
  return result.code;
}

function transformWithBabelPreset(
  source: string,
  candidate: string,
  dev = false,
  server = false
): babel.BabelFileResult {
  const result = babel.transformSync(source, {
    filename: candidate,
    babelrc: false,
    configFile: false,
    sourceMaps: true,
    compact: false,
    comments: false,
    presets: [
      [
        babelPresetExpo,
        {
          unstable_transformProfile: 'hermes-stable',
          enableBabelRuntime: '7.29.2',
        },
      ],
    ],
    caller: {
      name: 'metro',
      engine: 'hermes',
      platform: 'ios',
      isDev: dev,
      isServer: server,
      supportsStaticESM: true,
      babelRuntimeVersion: '7.29.2',
    } as babel.TransformCaller,
  });
  if (!result?.code || !result.map) throw new Error('Babel preset produced no output');
  return result;
}

function transformWithNonHermesBabelPreset(
  source: string,
  candidate: string
): babel.BabelFileResult {
  const result = babel.transformSync(source, {
    filename: candidate,
    babelrc: false,
    configFile: false,
    sourceMaps: true,
    compact: false,
    comments: false,
    presets: [
      [
        babelPresetExpo,
        {
          enableBabelRuntime: false,
          reanimated: false,
          expoUi: false,
          decorators: false,
        },
      ],
    ],
    caller: {
      name: 'metro',
      engine: undefined,
      platform: 'ios',
      isDev: false,
      isNodeModule: true,
      supportsStaticESM: true,
    } as babel.TransformCaller,
  });
  if (!result?.code || !result.map) throw new Error('Babel preset produced no output');
  return result;
}

function transformWithReactCompilerPreset(
  source: string,
  candidate: string
): babel.BabelFileResult {
  const result = babel.transformSync(source, {
    filename: candidate,
    babelrc: false,
    configFile: false,
    sourceMaps: true,
    presets: [[babelPresetExpo, { reanimated: false }]],
    caller: {
      name: 'metro',
      engine: 'hermes',
      platform: 'ios',
      isDev: true,
      isNodeModule: false,
      supportsReactCompiler: true,
      supportsStaticESM: true,
    } as babel.TransformCaller,
  });
  if (!result?.code || !result.map) throw new Error('Compiler preset produced no output');
  return result;
}

function generatedPositionOf(
  code: string,
  needle: string,
  last = false
): { line: number; column: number } {
  const offset = last ? code.lastIndexOf(needle) : code.indexOf(needle);
  if (offset < 0) throw new Error(`Missing generated marker: ${needle}`);
  const prefix = code.slice(0, offset);
  const lines = prefix.split('\n');
  return { line: lines.length, column: lines.at(-1)!.length };
}

function generatedPositionsOf(code: string, needle: string): { line: number; column: number }[] {
  const positions: { line: number; column: number }[] = [];
  for (
    let offset = code.indexOf(needle);
    offset !== -1;
    offset = code.indexOf(needle, offset + 1)
  ) {
    const lines = code.slice(0, offset).split('\n');
    positions.push({ line: lines.length, column: lines.at(-1)!.length });
  }
  if (positions.length === 0) throw new Error(`Missing generated marker: ${needle}`);
  return positions.reverse();
}

function staticModuleSpecifiers(code: string): string[] {
  return [...code.matchAll(/\b(?:from\s*|import\s*|require\s*\(\s*)["']([^"']+)["']/g)].map(
    (match) => match[1]!
  );
}

void [
  babel,
  originalPositionFor,
  TraceMap,
  createRequire,
  path,
  defineNativePipeline,
  NativeTransformError,
  TransformSyntaxError,
  transformWithNoxcturnal,
  importExportLiveBindingsPlugin,
  createNoxcturnalSourceFacts,
  isPathInsideRoot,
  transformFileFullyWithNoxcturnal,
  transformFileFullyWithNoxcturnalSync,
  transformNodeModuleWithNoxcturnal,
  transformNodeModuleWithNoxcturnalSync,
  options,
  fullConfig,
  filename,
  workspaceFilename,
  canonicalModuleBody,
  transformWithBabelPlugin,
  transformWithBabelPlugins,
  transformWithNativeToggle,
  transformWithNativePlan,
  transformWithBabelPreset,
  transformWithNonHermesBabelPreset,
  transformWithReactCompilerPreset,
  generatedPositionOf,
  generatedPositionsOf,
  staticModuleSpecifiers,
];

it.each([
  ['a comment', `// codegenNativeComponent("View")\nmodule.exports = "ordinary";`],
  ['a string', `module.exports = "codegenNativeCommands should not trigger Codegen";`],
  [
    'a shadowed call',
    `function codegenNativeComponent(value) { return value; }
module.exports = codegenNativeComponent("ordinary");`,
  ],
])('does not classify Codegen-like text in %s as React Native Codegen', async (_name, source) => {
  const result = await transformNodeModuleWithNoxcturnal({
    filename,
    projectRoot: '/app',
    source,
    options: options(),
    isDefaultExpoTransformer: true,
  });

  expect(result.status).toBe('complete');
});

it.each([
  [
    'Flow TurboModule',
    `// @flow
import type { TurboModule } from "react-native/Libraries/TurboModule/RCTExport";
export interface Spec extends TurboModule { getValue(): string; }`,
  ],
  [
    'TypeScript Native Component',
    `import codegenNativeComponent from "react-native/Libraries/Utilities/codegenNativeComponent";
export default codegenNativeComponent<{ value: string }>("NativeValue");`,
  ],
  [
    'TypeScript Native Commands',
    `import codegenNativeCommands from "react-native/Libraries/Utilities/codegenNativeCommands";
interface NativeCommands { focus(viewRef: unknown): void; }
export default codegenNativeCommands<NativeCommands>({ supportedCommands: ["focus"] });`,
  ],
  [
    'React Native named-export Native Component',
    `import { codegenNativeComponent } from "react-native";
export default codegenNativeComponent<{ value: string }>("NativeValue");`,
  ],
  [
    'React Native named-export Native Commands',
    `import { codegenNativeCommands } from "react-native";
interface NativeCommands { focus(viewRef: unknown): void; }
export default codegenNativeCommands<NativeCommands>({ supportedCommands: ["focus"] });`,
  ],
])('keeps a %s candidate on pristine Babel input', async (_name, source) => {
  await expect(
    transformNodeModuleWithNoxcturnal({
      filename,
      projectRoot: '/app',
      source,
      options: options(),
      isDefaultExpoTransformer: true,
    })
  ).resolves.toEqual({ status: 'fallback', reason: 'react-native-codegen' });
});

it('keeps React Native Codegen candidates out of the full native Metro path', async () => {
  await expect(
    transformFileFullyWithNoxcturnal({
      filename,
      projectRoot: '/app',
      source: `import codegenNativeComponent from "react-native/Libraries/Utilities/codegenNativeComponent";
export default codegenNativeComponent("NativeValue");`,
      options: options(),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    })
  ).resolves.toEqual({ status: 'fallback', reason: 'react-native-codegen' });
});

it('falls back when the default transformer is extended by a project Babel config', async () => {
  await expect(
    transformNodeModuleWithNoxcturnal({
      filename,
      projectRoot: '/app',
      source: 'module.exports = <View />;',
      options: options(),
      isDefaultExpoTransformer: true,
      hasNonDefaultBabelConfig: true,
    })
  ).resolves.toEqual({
    status: 'fallback',
    reason: 'non-default-babel-config',
  });
});

it.each([
  ['web', { platform: 'web' as const, unstable_transformProfile: 'default' as const }],
  ['Hermes v1', { platform: 'ios' as const, unstable_transformProfile: 'hermes-stable' as const }],
])('does not compile %s node_modules', async (_name, target) => {
  const result = await transformNodeModuleWithNoxcturnal({
    filename: '/app/node_modules/example/index.js',
    projectRoot: '/app',
    source: 'module.exports = function Component() { return null; };',
    options: options({
      ...target,
      customTransformOptions: { engine: 'hermes', reactCompiler: 'true' },
    }),
    isDefaultExpoTransformer: true,
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toContain('react/compiler-runtime');
});

it.each([
  [true, undefined, workspaceFilename],
  [false, undefined, workspaceFilename],
  [true, 'node', workspaceFilename],
  [false, 'node', workspaceFilename],
  [true, 'node', filename],
  [false, 'node', filename],
] as const)(
  'matches Babel for client directives (dev: %s, environment: %s, filename: %s)',
  async (dev, environment, filename) => {
    const source = `"use client"; module.exports = 1;`;
    const input = {
      filename,
      projectRoot: '/repo/apps/example',
      source,
      options: options({ dev, customTransformOptions: { engine: 'hermes', environment } }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    };
    const babelResult = babel.transformSync(source, {
      filename: input.filename,
      babelrc: false,
      configFile: false,
      plugins: [reactClientReferencesPlugin],
      caller: {
        name: 'metro',
        isServer: environment === 'node',
        isReactServer: false,
        projectRoot: input.projectRoot,
      } as babel.TransformCaller,
    });
    expect(canonicalModuleBody(babelResult!.code!)).toBe(canonicalModuleBody(source));

    const result = await transformNodeModuleWithNoxcturnal(input);
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(canonicalModuleBody(result.result.code)).toBe(canonicalModuleBody(source));

    const metroResult = await transformFileFullyWithNoxcturnal(input);
    expect(metroResult.status).toBe('complete');
    if (metroResult.status !== 'complete') return;
    expect(canonicalModuleBody(metroResult.result.code, true)).toBe(canonicalModuleBody(source));
    expect(metroResult.dependencies).toEqual([]);
    expect(metroResult.result.metadata.reactClientReference).toBeUndefined();
  }
);

describe.each([
  ['client', undefined],
  ['node', 'node'],
] as const)('mixed client directives in %s bundles', (_name, environment) => {
  const transform = (source: string) =>
    transformFileFullyWithNoxcturnal({
      filename: '/repo/packages/expo-router/build/value.js',
      projectRoot: '/repo/apps/example',
      source,
      options: options({ dev: true, customTransformOptions: { engine: 'hermes', environment } }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });

  it.each([
    `"use client"; "use server"; export async function save() { return 1; }`,
    `"use server"; "use client"; export async function save() { return 1; }`,
  ])('reports conflicting client and server directives: %s', async (source) => {
    await expect(transform(source)).rejects.toThrow(
      'both a "use client" and a "use server" directive'
    );
  });

  it('creates a DOM component proxy natively', async () => {
    const result = await transform(
      `"use client"; "use dom"; export default function Component() { return null; }`
    );

    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.result.code).toContain('_Expo_DOMProxyComponent');
    expect(result.result.code).toContain('WebView');
    expect(result.result.code).not.toContain('return null');
    expect(result.result.metadata.expoDomComponentReference).toBe(
      './../../packages/expo-router/build/value.js'
    );
  });

  it('compiles a client file that only mentions "use server" natively', async () => {
    const result = await transform(
      `"use client";\n// calls a "use server" action\nexport const value = 1;`
    );

    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.result.code).not.toContain('createServerReference');
  });
});

it('creates React Server client proxies natively', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/repo/packages/expo-router/build/value.js',
    projectRoot: '/repo/apps/example',
    source: `'use client';
      export const value = 1;
      export default function Component() { return null; }`,
    options: options({
      minify: true,
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('createClientModuleProxy');
  expect(result.result.code).toContain('registerClientReference');
  expect(result.result.code).toContain('m.exports = proxy');
  expect(result.result.code).not.toContain('module.exports = proxy');
  expect(result.result.code).not.toContain('require("react-server-dom-webpack/server")');
  expect(result.dependencies.map((dependency) => dependency.name)).toContain(
    'react-server-dom-webpack/server'
  );
  expect(result.result.code).not.toContain('function Component');
  expect(result.result.metadata.proxyExports).toEqual(['value', 'default']);
  expect(result.result.metadata.reactClientReference).toBe(
    'file:///repo/packages/expo-router/build/value.js'
  );
});

it('mocks the React Native console polyfill in unwrapped React Server bundles', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/node_modules/@react-native/js-polyfills/console.js',
    projectRoot: '/app',
    source: `'use client'; throw new Error('must not execute');`,
    options: options({
      minify: true,
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: { ...fullConfig(), unstable_disableModuleWrapping: true },
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toBe('');
  expect(result.dependencies).toEqual([]);
});

it.each(['use client', 'use dom'])(
  "matches Babel's React Server proxy metadata for %s",
  async (directive) => {
    const candidate = '/app/src/client.tsx';
    const source = `"${directive}";
      export const value: number = 1;
      export class View {}
      export { value as alias };
      export default function Component() { return null; }`;
    const native = await transformFileFullyWithNoxcturnal({
      filename: candidate,
      projectRoot: '/app',
      source,
      options: options({
        customTransformOptions: {
          engine: 'hermes',
          environment: 'react-server',
        },
      }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });
    const babelResult = babel.transformSync(source, {
      filename: candidate,
      babelrc: false,
      configFile: false,
      comments: false,
      presets: [[babelPresetExpo, { reanimated: false }]],
      caller: {
        name: 'metro',
        engine: 'hermes',
        platform: 'ios',
        projectRoot: '/app',
        isDev: false,
        isServer: true,
        isReactServer: true,
        supportsStaticESM: true,
      } as babel.TransformCaller,
    });

    expect(native.status).toBe('complete');
    if (native.status !== 'complete') return;
    const babelMetadata = babelResult?.metadata as
      | {
          proxyExports?: string[];
          reactClientReference?: string;
        }
      | undefined;
    expect(native.result.metadata.proxyExports).toEqual(babelMetadata?.proxyExports);
    expect(native.result.metadata.reactClientReference).toBe(babelMetadata?.reactClientReference);
    expect(native.result.code).toContain('createClientModuleProxy("./src/client.tsx")');
    expect(native.result.code).not.toContain('value: number');
  }
);

it('excludes type-only and export-all declarations from client proxy exports', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/client.ts',
    projectRoot: '/app',
    source: `'use client';
      export interface Props { value: string }
      export type Value = string;
      export type { External } from './types';
      const mixed = 2;
      export { type Value as MixedType, mixed };
      export * from './other';
      export const value = 1;`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.metadata.proxyExports).toEqual(['mixed', 'value']);
  expect(result.result.code).not.toContain('registerClientReference(proxy, "*"');
});

it('excludes Flow type declarations from client proxy exports', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/client.js',
    projectRoot: '/app',
    source: `// @flow
      'use client';
      export interface Props { value: string }
      export type Value = string;
      export const value = 1;`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.metadata.proxyExports).toEqual(['value']);
});

it.each([
  `"use client"; "use server"; export const value = 1;`,
  `"use server"; "use client"; export const value = 1;`,
])('reports conflicting React Server directives: %s', async (source) => {
  await expect(
    transformFileFullyWithNoxcturnal({
      filename: '/app/src/conflict.js',
      projectRoot: '/app',
      source,
      options: options({
        customTransformOptions: { engine: 'hermes', environment: 'react-server' },
      }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    })
  ).rejects.toThrow('both a "use client" and a "use server" directive');
});

it("matches Babel's client-side server reference proxy", async () => {
  const candidate = '/app/actions/save.ts';
  const source = `"use server";
    export type { Options } from './options';
    type Result = number;
    export type { Result };
    import type { Payload } from './payload';
    import * as helpers from './helpers';
    export { Payload, helpers };
    export async function save() { return 1; }
    export const remove = async () => 2;
    export default async function reset() { return 3; }`;
  const native = await transformFileFullyWithNoxcturnal({
    filename: candidate,
    projectRoot: '/app',
    source,
    options: options({
      experimentalImportSupport: false,
      customTransformOptions: { engine: 'hermes' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  const babelResult = babel.transformSync(source, {
    filename: candidate,
    babelrc: false,
    configFile: false,
    comments: false,
    presets: [[babelPresetExpo, { reanimated: false }]],
    caller: {
      name: 'metro',
      engine: 'hermes',
      platform: 'ios',
      projectRoot: '/app',
      isDev: false,
      isServer: false,
      isReactServer: false,
      supportsStaticESM: true,
    } as babel.TransformCaller,
  });
  const babelMetadata = babelResult?.metadata as
    | { reactServerExportNames?: string[]; reactServerReference?: string }
    | undefined;

  expect(native.status).toBe('complete');
  if (native.status !== 'complete') return;
  expect(native.result.metadata.reactServerExportNames).toEqual(['save', 'remove', 'default']);
  expect(native.result.metadata.reactServerExportNames).toEqual(
    babelMetadata?.reactServerExportNames
  );
  expect(native.result.metadata.reactServerReference).toBe(babelMetadata?.reactServerReference);
  expect(native.result.code).toContain('createServerReference');
  expect(native.result.code).toContain('./actions/save.ts#save');
  expect(native.result.code).not.toContain('return 1');
});

it('creates client-side server references for export names that are not identifiers', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/save.ts',
    projectRoot: '/app',
    source: `"use server"; const a = async () => {}; export { a as "a-b", a as if };`,
    options: options({ customTransformOptions: { engine: 'hermes' } }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.metadata.reactServerExportNames).toEqual(['a-b', 'if']);
  const moduleExports: Record<string, unknown> = {};
  new Function('__d', result.result.code)((factory: Function) => {
    factory(
      globalThis,
      () => ({ createServerReference: (id: string) => id, callServerRSC: null }),
      (value: unknown) => value,
      (value: unknown) => value,
      { exports: moduleExports },
      moduleExports,
      []
    );
  });
  expect(moduleExports).toEqual({ 'a-b': './actions/save.ts#a-b', if: './actions/save.ts#if' });
});

it('skips client-side server references for a default namespace export', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/save.ts',
    projectRoot: '/app',
    source: `"use server"; import * as ns from './b'; export default ns; export async function save() {}`,
    options: options({ customTransformOptions: { engine: 'hermes' } }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.metadata.reactServerExportNames).toEqual(['save']);
});

it('leaves inline client-bundle server actions unchanged, like Babel', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/inline.ts',
    projectRoot: '/app',
    source: `export const save = async () => { "use server"; return 1; };`,
    options: options({ customTransformOptions: { engine: 'hermes' } }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('"use server"');
  expect(result.result.code).not.toContain('createServerReference');
  expect(result.result.metadata.reactServerExportNames).toBeUndefined();
});

it.each([false, true])("matches Babel's native DOM component proxy in dev=%s", async (dev) => {
  const candidate = '/app/components/Card.tsx';
  const source = `"use dom";
      export type Props = { title: string };
      export default function Card(props: Props) { return <main>{props.title}</main>; }`;
  const native = await transformFileFullyWithNoxcturnal({
    filename: candidate,
    projectRoot: '/app',
    source,
    options: options({
      dev,
      experimentalImportSupport: false,
      customTransformOptions: { engine: 'hermes' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  const babelResult = babel.transformSync(source, {
    filename: candidate,
    babelrc: false,
    configFile: false,
    compact: false,
    comments: false,
    presets: [[babelPresetExpo, { reanimated: false }]],
    caller: {
      name: 'metro',
      engine: 'hermes',
      platform: 'ios',
      projectRoot: '/app',
      isDev: dev,
      isServer: false,
      isReactServer: false,
      supportsStaticESM: true,
    } as babel.TransformCaller,
  });
  const babelMetadata = babelResult?.metadata as { expoDomComponentReference?: string } | undefined;

  expect(native.status).toBe('complete');
  if (native.status !== 'complete') return;
  expect(native.result.metadata.expoDomComponentReference).toBe('./components/Card.tsx');
  expect(native.result.metadata.expoDomComponentReference).toBe(
    babelMetadata?.expoDomComponentReference
  );
  expect(native.dependencies.map(({ name }) => name)).toContain('expo/dom/internal');
  if (dev) expect(native.result.code).toContain('DOM(Card)');
  const expectedFilePath = dev
    ? '"Card.tsx?file=" + "./components/Card.tsx"'
    : JSON.stringify(createHash('md5').update('./components/Card.tsx').digest('hex') + '.html');
  expect(native.result.code).toContain(expectedFilePath);
  expect(babelResult?.code).toContain(expectedFilePath);
  expect(native.result.code).not.toContain('<main>');
});

it.each([
  ['named export', `"use dom"; export const value = 1; export default null;`, undefined],
  ['missing default', `"use dom"; const value = 1;`, undefined],
  [
    'layout route',
    `"use dom"; export default function Layout() { return null; }`,
    '/app/_layout.tsx',
  ],
])(
  "keeps invalid DOM component %s on Babel's diagnostic path",
  async (_name, source, filenameOverride) => {
    const result = await transformFileFullyWithNoxcturnal({
      filename: filenameOverride ?? '/app/components/Card.tsx',
      projectRoot: '/app',
      source,
      options: options({ customTransformOptions: { engine: 'hermes' } }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });

    expect(result.status).toBe('fallback');
    if (result.status !== 'fallback') return;
    expect(result.reason).toContain('dom-component-');
  }
);

it.each(['one', '"one"', '["one"]'])(
  'extracts an inline server action from an object method with key %s',
  async (key) => {
    const result = await transformFileFullyWithNoxcturnal({
      filename: '/app/actions.ts',
      projectRoot: '/app',
      source: `export function createActions(value) {
        return { async ${key}() { "use server"; return value; } };
      }`,
      options: options({
        platform: 'web',
        customTransformOptions: { environment: 'react-server' },
      }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });

    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(() => babel.parseSync(result.result.code, { sourceType: 'script' })).not.toThrow();
    expect(result.result.code).toContain('registerServerReference');
    expect(result.result.code).toContain('.bind(null,');
    expect(result.result.code).toContain('"./actions.ts"');
    expect(result.result.metadata.reactServerExportNames).toEqual([
      expect.stringContaining('$$INLINE_ACTION'),
    ]);
  }
);

describe('project-relative filenames', () => {
  const projectRoot = '/workspace/apps/mobile';

  function transform(
    filename: string,
    source: string,
    customTransformOptions: JsTransformOptions['customTransformOptions'] = {},
    dev = false
  ) {
    const result = transformFileFullyWithNoxcturnalSync({
      filename,
      source,
      projectRoot,
      isDefaultExpoTransformer: true,
      options: options({
        dev,
        inlinePlatform: false,
        customTransformOptions: { engine: 'hermes', ...customTransformOptions },
      }),
      config: fullConfig(),
    });
    if (result.status !== 'complete') throw new Error(result.reason);
    return result.result;
  }

  it.each([
    {
      name: 'client reference',
      filename: 'components/Card.tsx',
      source: '"use client"; export const value = 1;',
      environment: 'react-server',
      metadata: 'reactClientReference',
      moduleId: './components/Card.tsx',
    },
    {
      name: 'server reference',
      filename: 'actions/save.ts',
      source: '"use server"; export async function save() { return 1; }',
      environment: undefined,
      metadata: 'reactServerReference',
      moduleId: './actions/save.ts#save',
    },
    {
      name: 'server action registration',
      filename: '../shared/actions.ts',
      source: '"use server"; export async function save() { return 1; }',
      environment: 'react-server',
      metadata: 'reactServerReference',
      moduleId: './../shared/actions.ts',
    },
  ])('resolves the $name against the app root while keeping its module ID relative', (testCase) => {
    const result = transform(testCase.filename, testCase.source, {
      environment: testCase.environment,
    });
    const absoluteFilename = path.resolve(projectRoot, testCase.filename);
    expect(result.metadata[testCase.metadata]).toBe(pathToFileURL(absoluteFilename).href);
    expect(result.code).toContain(JSON.stringify(testCase.moduleId));
  });

  it.each([false, true])(
    'keeps DOM component references relative to the app root in dev=%s',
    (dev) => {
      const filename = 'components/Card.tsx';
      const result = transform(
        filename,
        '"use dom"; export default function Card() { return null; }',
        {},
        dev
      );
      const outputKey = './components/Card.tsx';
      expect(result.metadata.expoDomComponentReference).toBe(outputKey);
      expect(result.code).toContain(
        dev
          ? '"Card.tsx?file=" + "./components/Card.tsx"'
          : createHash('md5').update(outputKey).digest('hex') + '.html'
      );
      expect(result.code).not.toContain(projectRoot);
    }
  );

  it.each(['app/_layout.tsx', 'app/value+api.tsx'])(
    'retains the DOM component boundary for a relative app path: %s',
    (filename) => {
      expect(() =>
        transform(filename, '"use dom"; export default function Route() { return null; }')
      ).toThrow(/dom-component-(?:layout|api)-route/);
    }
  );

  it.each(['../mobile-other/_layout.tsx', '../mobile-other/value+api.tsx'])(
    "matches Babel's DOM validation for a relative sibling path sharing the app prefix: %s",
    (filename) => {
      expect(() =>
        transform(filename, '"use dom"; export default function Card() { return null; }')
      ).toThrow(/dom-component-(?:layout|api)-route/);
    }
  );
});
