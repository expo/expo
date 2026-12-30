import * as babel from '@babel/core';
import type { JsTransformOptions } from '@expo/metro/metro-transform-worker';
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';
import { createRequire } from 'node:module';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import {
  defineNativePlugin,
  defineNativePipeline,
  defineVisitor,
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
import { createExpoRouterServerExportsPlugin } from '../../noxcturnal/plugins/expo-router-server-exports';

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
      // Match the `projectRoot` the Noxcturnal half of these parity tests receives.
      projectRoot: '/app',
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
  ['an import', `import value from "value"; global.value = value;`],
  ['an export', `export const value = 1;`],
])('falls back from the full native script path for %s', async (_name, source) => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '\0polyfill:test',
    projectRoot: '/repo/apps/example',
    source,
    options: options({ type: 'script' }),
    enableBabelRuntime: false,
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result).toEqual({
    status: 'fallback',
    reason: expect.stringMatching(/script-(?:import|export)$/),
  });
});

it('completes eligible production application source through the full native Metro path', async () => {
  const appFilename = '/app/src/App.tsx';
  const source = `
type Props = { name: string };
const React = require('react');
function App({ name }: Props) {
  return <View accessibilityLabel={name}>{name}</View>;
}
module.exports = App;`;
  const result = await transformFileFullyWithNoxcturnal({
    filename: appFilename,
    projectRoot: '/app',
    source,
    options: options(),
    enableBabelRuntime: false,
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.dependencies.map((dependency) => dependency.name)).toEqual(
    expect.arrayContaining(['react', 'react/jsx-runtime'])
  );
  expect(result.result.code).not.toMatch(/\btype Props\b|<View/);
  const mappedExport = originalPositionFor(
    new TraceMap({
      version: 3,
      sources: [appFilename],
      ...result.result.map,
    } as any),
    generatedPositionOf(result.result.code, 'module.exports')
  );
  expect(mappedExport.line).toBe(7);
});

describe('EXPO_ROUTER_IMPORT_MODE', () => {
  async function transformImportMode(overrides: Partial<JsTransformOptions>) {
    const result = await transformFileFullyWithNoxcturnal({
      filename: '/app/node_modules/expo-router/_ctx.ios.js',
      projectRoot: '/app',
      source: `module.exports = process.env.EXPO_ROUTER_IMPORT_MODE;`,
      options: options(overrides),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') throw new Error('Expected a complete transform');
    return result.result.code;
  }

  const asyncRoutes = { engine: 'hermes', asyncRoutes: 'true' } as const;

  it('is synchronous when async routes are not requested', async () => {
    expect(await transformImportMode({ platform: 'web', dev: false })).toMatch(/["']sync["']/);
  });

  it.each(['node', 'react-server'])(
    'stays synchronous for %s server bundles with async routes enabled',
    async (environment) => {
      expect(
        await transformImportMode({
          platform: 'web',
          dev: false,
          customTransformOptions: { ...asyncRoutes, environment },
        })
      ).toMatch(/["']sync["']/);
    }
  );

  it('is lazy for web production bundles with async routes', async () => {
    expect(
      await transformImportMode({
        platform: 'web',
        dev: false,
        customTransformOptions: asyncRoutes,
      })
    ).toMatch(/["']lazy["']/);
  });

  it.each(['ios', 'android'])(
    'is lazy for %s development bundles with async routes',
    async (platform) => {
      expect(
        await transformImportMode({
          platform,
          dev: true,
          customTransformOptions: asyncRoutes,
        })
      ).toMatch(/["']lazy["']/);
    }
  );

  // Matches `getAsyncRoutes` in `babel-preset-expo`: production async routes are web-only.
  it.each(['ios', 'android'])(
    'stays synchronous for %s production bundles even with async routes',
    async (platform) => {
      expect(
        await transformImportMode({
          platform,
          dev: false,
          customTransformOptions: asyncRoutes,
        })
      ).toMatch(/["']sync["']/);
    }
  );
});

it('completes plain production application JavaScript through the native path', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/config.js',
    projectRoot: '/app',
    source: `export { value } from './value';`,
    options: options({ dev: false }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.dependencies.map(({ name }) => name)).toEqual(['./value']);
  expect(result.result.code).toContain('__d(function');
});

it('removes loader and metadata exports from a native client route', async () => {
  const route = '/app/app/route.js';
  const result = await transformFileFullyWithNoxcturnal({
    filename: route,
    projectRoot: '/app',
    source: `export async function loader() { return null; }
      export const generateMetadata = () => ({}), keep = 1;`,
    options: options({ dev: false }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toMatch(/\bloader\b|generateMetadata/);
  expect(result.result.code).toContain('keep');
  expect(result.result.metadata).toMatchObject({
    loaderReference: route,
    performConstantFolding: true,
  });
});

it.each([
  ['sibling source', '/app/src/route.js', 'app'],
  ['dot-dot-prefixed sibling', '/app/app-other/route.js', 'app'],
  ['relative parent escape', '/app/route.js', 'app/nested'],
  ['absolute custom root', '/app/custom/route.js', '/app/other'],
] as const)(
  'keeps Router server exports outside the configured root for %s',
  (_name, candidate, routerRoot) => {
    const source = `export default function Route() {}
    export async function loader() { return null; }
    export const generateMetadata = () => ({}), keep = 1;`;
    const input = {
      filename: candidate,
      projectRoot: '/app',
      source,
      options: options({
        customTransformOptions: { engine: 'hermes', routerRoot, isLoaderBundle: 'true' },
      }),
      isDefaultExpoTransformer: true,
    };
    const result = transformWithNoxcturnal(
      source,
      candidate,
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

    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.code).toBe(`"use strict";\n${source}`);
    expect(result.metadata.loaderReference).toBeUndefined();
    expect(result.metadata.performConstantFolding).toBeUndefined();
  }
);

it.each([
  ['relative custom root', '/app/routes/route.js', 'routes'],
  ['decoded absolute custom root', '/app/custom root/route.js', '/app/custom%20root'],
] as const)(
  'applies Router server exports inside the configured root for %s',
  (_name, candidate, routerRoot) => {
    const source = `export default function Route() {}
    export async function loader() { return null; }
    export function helper() {}`;
    const input = {
      filename: candidate,
      projectRoot: '/app',
      source,
      options: options({
        customTransformOptions: { engine: 'hermes', routerRoot, isLoaderBundle: 'true' },
      }),
      isDefaultExpoTransformer: true,
    };
    const result = transformWithNoxcturnal(
      source,
      candidate,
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

    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.code).toContain('loader');
    expect(result.code).not.toMatch(/\bRoute\b|\bhelper\b/);
    expect(result.metadata.loaderReference).toBe(candidate);
  }
);

it.each(['/app/app/..admin.tsx', '/app/app/..internal/route.ts'])(
  'treats the dot-dot-prefixed descendant %s as a native client route',
  async (route) => {
    const source = `export async function loader() { return null; }
      export const generateMetadata = () => ({}), keep = 1;`;
    const result = await transformFileFullyWithNoxcturnal({
      filename: route,
      projectRoot: '/app',
      source,
      options: options({ dev: false }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });

    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.result.code).not.toMatch(/\bloader\b|generateMetadata/);
    expect(result.result.code).toContain('keep');
    expect(result.result.metadata.loaderReference).toBe(route);

    const babelResult = transformWithBabelPreset(source, route);
    expect(babelResult.code).not.toMatch(/\bloader\b|generateMetadata/);
    expect(babelResult.code).toContain('keep');
    expect(babelResult.metadata).toMatchObject({
      loaderReference: route,
      performConstantFolding: true,
    });
  }
);

it.each([
  ['node_modules', '/app/node_modules/example/index.js', undefined],
  ['Node server source', '/app/src/server.js', 'node'],
  ['React Server source', '/app/src/server.js', 'react-server'],
] as const)(
  'matches Babel preset Expo by keeping React Compiler off %s',
  async (_name, candidate, environment) => {
    const result = await transformFileFullyWithNoxcturnal({
      filename: candidate,
      projectRoot: '/app',
      source: 'module.exports = function Component() { return null; };',
      options: options({
        unstable_transformProfile: 'default',
        customTransformOptions: { engine: 'hermes', reactCompiler: 'true', environment },
      }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.result.code).not.toContain('react/compiler-runtime');
  }
);

it('keeps only loader exports in a native loader bundle', async () => {
  const route = '/app/app/route.js';
  const result = await transformFileFullyWithNoxcturnal({
    filename: route,
    projectRoot: '/app',
    source: `export default function Route() {}
      export async function loader() { return null; }
      export function helper() {}`,
    options: options({
      dev: false,
      customTransformOptions: { engine: 'hermes', isLoaderBundle: 'true' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  if (result.status === 'fallback') throw new Error(result.reason);
  expect(result).toMatchObject({ status: 'complete' });
  expect(result.result.code).toContain('loader');
  expect(result.result.code).not.toMatch(/\bRoute\b|\bother\b|\bhelper\b/);
  expect(result.result.metadata.loaderReference).toBe(route);
});

it('excludes screen-only dependencies and preserves import order in a production loader bundle', () => {
  const result = transformFileFullyWithNoxcturnalSync({
    filename: '/app/app/route.tsx',
    projectRoot: '/app',
    source: `
      import { theme } from './setup';
      import { ui } from './ui';
      import { read } from './data';
      import './setup';

      export function loader() { return read(); }
      export default function Route() { return Screen(); }
      function Screen() { return ui(theme); }
    `,
    options: options({
      platform: 'web',
      customTransformOptions: { environment: 'node', isLoaderBundle: 'true' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  if (result.status === 'fallback') throw new Error(result.reason);

  const dependencyMap = result.dependencies.map(({ name }) => name);
  expect([...dependencyMap].sort()).toEqual(['./data', './setup']);

  const loaded: string[] = [];
  const modules = { './setup': {}, './data': { read: () => 42 } };
  function load(name: keyof typeof modules) {
    loaded.push(name);
    return modules[name];
  }
  const exports: { loader?: () => number } = {};
  runInNewContext(result.result.code, {
    __d(factory: (...args: unknown[]) => void) {
      factory(globalThis, load, undefined, undefined, { exports }, exports, dependencyMap);
    },
  });
  expect(exports.loader?.()).toBe(42);
  expect(loaded).toEqual(['./setup', './data']);
});

describe('Router loader export specifiers', () => {
  const route = '/app/app/route.tsx';

  async function transformRoute(source: string, customTransformOptions = {}, filename = route) {
    const result = await transformFileFullyWithNoxcturnal({
      filename,
      projectRoot: '/app',
      source,
      options: options({
        dev: true,
        customTransformOptions: { engine: 'hermes', ...customTransformOptions },
      }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });
    if (result.status === 'fallback') throw new Error(result.reason);
    return {
      code: result.result.code,
      dependencies: result.dependencies.map(({ name }) => name),
      metadata: result.result.metadata,
    };
  }

  it('removes `export { getData as loader }` and its server-only imports from a client route', async () => {
    const result = await transformRoute(`import { useLoaderData } from 'expo-router';
      import { readSecret } from './server-only';
      const getData = async () => ({ secret: readSecret() });
      export { getData as loader };
      export default function Route() {
        const data = useLoaderData<typeof getData>();
        return data.secret;
      }`);

    expect(result.code).not.toMatch(/\bgetData\b|\bloader\b|readSecret/);
    expect(result.dependencies).not.toContain('./server-only');
    expect(result.metadata).toMatchObject({ loaderReference: route, performConstantFolding: true });
  });

  it('removes a `export { getData as loader }` local with a call initializer from a client route', async () => {
    const result = await transformRoute(`import { readSecret } from './server-only';
      const withLogging = (fn) => fn;
      const getData = withLogging(async () => readSecret());
      export { getData as loader };
      export default function Route() { return null; }`);

    expect(result.code).not.toMatch(/\bgetData\b|readSecret/);
    expect(result.dependencies).not.toContain('./server-only');
  });

  it('removes a destructuring declaration that only `export { getData as loader }` uses from a client route', async () => {
    const result = await transformRoute(`import { readSecret } from './server-only';
      const { getData } = readSecret();
      export { getData as loader };
      export default function Route() { return null; }`);

    expect(result.code).not.toMatch(/\bgetData\b|readSecret/);
    expect(result.dependencies).not.toContain('./server-only');
  });

  it('removes only `loader` from `export { loader, other }` in a client route', async () => {
    const result = await transformRoute(`function loader() { return null; }
      const other = 1;
      export { loader, other };`);

    expect(result.code).not.toMatch(/\bloader\b/);
    expect(result.code).toContain('other = 1');
    expect(result.metadata.loaderReference).toBe(route);
  });

  it('keeps the local declaration of `export { getData as loader }` when other code uses it', async () => {
    const result = await transformRoute(`function getData() { return 'data'; }
      export { getData as loader };
      export default function Route() { return getData(); }`);

    expect(result.code).not.toMatch(/\bloader\b/);
    expect(result.code).toContain('function getData()');
    expect(result.metadata.loaderReference).toBe(route);
  });

  it('keeps a destructuring declaration of `export { getData as loader }` that declares other used names', async () => {
    const result = await transformRoute(`import { make } from './server-only';
      const { getData, other } = make();
      export { getData as loader };
      export default function Route() { return other; }`);

    expect(result.code).not.toMatch(/\bloader\b/);
    expect(result.code).toMatch(/\{ getData, other \} = /);
  });

  it('removes several unused specifier locals from one declaration in a loader bundle', async () => {
    const result = await transformRoute(
      `const a = 1, b = 2, keep = 3;
      function loader() { return keep; }
      export { a, b, loader };`,
      { isLoaderBundle: 'true' }
    );

    expect(result.code).toContain('keep = 3');
    expect(result.code).not.toMatch(/\ba = 1|\bb = 2/);
  });

  it('removes unused specifier locals of one declaration across export statements in a loader bundle', async () => {
    const result = await transformRoute(
      `const a = 1, b = 2, keep = 3;
      function loader() { return keep; }
      export { a };
      export { b };
      export { loader };`,
      { isLoaderBundle: 'true' }
    );

    expect(result.code).toContain('keep = 3');
    expect(result.code).not.toMatch(/\ba = 1|\bb = 2/);
  });

  it.each([
    ['function', 'export function getData() { return 1; }', 'function getData()'],
    ['const', 'export const getData = () => 1;', 'getData = () => 1'],
    ['destructuring', 'export const { getData } = { getData: () => 1 };', '{ getData } = '],
  ])(
    'keeps an exported %s that `export { getData as loader }` names in a loader bundle',
    async (_kind, declaration, kept) => {
      const result = await transformRoute(
        `${declaration}
        export { getData as loader };`,
        { isLoaderBundle: 'true' }
      );

      expect(result.code).toContain(kept);
      expect(result.code).toMatch(/"loader".*return getData;/);
      expect(result.code).not.toMatch(/"getData"/);
    }
  );

  it('keeps a specifier local that an exported variable named by `export { getData as loader }` uses in a loader bundle', async () => {
    const result = await transformRoute(
      `const fetchPosts = async () => db.query();
      export const getData = async () => ({ posts: await fetchPosts() });
      export { fetchPosts, getData as loader };`,
      { isLoaderBundle: 'true' }
    );

    expect(result.code).toContain('fetchPosts = async () => db.query()');
    expect(result.code).toContain('getData = async () =>');
    expect(result.code).not.toMatch(/"fetchPosts"/);
  });

  it('keeps an exported variable that `export { getData as loader }` calls, without its export, in a loader bundle', async () => {
    const result = await transformRoute(
      `export const fetchPosts = async () => db.query();
      export const getData = async () => ({ posts: await fetchPosts() });
      export { getData as loader };`,
      { isLoaderBundle: 'true' }
    );

    expect(result.code).toContain('fetchPosts = async () => db.query()');
    expect(result.code).toContain('getData = async () =>');
    expect(result.code).not.toMatch(/"fetchPosts"/);
  });

  it('keeps an exported function that the loader calls, without its export, in a loader bundle', async () => {
    const result = await transformRoute(
      `export function fetchPosts() { return db.query(); }
      export async function loader() { return { posts: await fetchPosts() }; }`,
      { isLoaderBundle: 'true' }
    );

    expect(result.code).toContain('function fetchPosts()');
    expect(result.code).not.toMatch(/exports\.fetchPosts|"fetchPosts"/);
    expect(result.code).toContain('exports.loader = loader');
  });

  it('keeps an exported destructuring that the loader uses, without its export, in a loader bundle', async () => {
    const result = await transformRoute(
      `export const { db } = makeClients();
      export async function loader() { return db.query(); }`,
      { isLoaderBundle: 'true' }
    );

    expect(result.code).toContain('{ db } = makeClients()');
    expect(result.code).not.toMatch(/exports\.db|"db"/);
  });

  it('keeps the source order of the declarators in a split `export const` in a loader bundle', async () => {
    const result = await transformRoute(
      `export const loader = () => meta, meta = { id: loader.length };`,
      {
        isLoaderBundle: 'true',
      }
    );

    expect(result.code).toMatch(/loader = \(\) => meta;\s*var meta = /);
  });

  it('removes an exported declaration that only `export type { getData as loader }` names in a loader bundle', async () => {
    const result = await transformRoute(
      `export const getData = 1;
      export type { getData as loader };`,
      { isLoaderBundle: 'true' }
    );

    expect(result.code).not.toMatch(/\bgetData\b/);
  });

  it('removes `export { loader } from` re-exports from a client route', async () => {
    const result = await transformRoute(`export { loader } from './loader';
      export { other } from './other';`);

    expect(result.dependencies).toEqual(['./other']);
    expect(result.metadata).toMatchObject({ loaderReference: route, performConstantFolding: true });
  });

  it('keeps only `loader` specifiers in a loader bundle', async () => {
    const result = await transformRoute(
      `function loader() { return null; }
      function other() {}
      export { loader, other };
      export { getData as loader2, helper } from './data';`,
      { isLoaderBundle: 'true' }
    );

    expect(result.code).toContain('function loader()');
    expect(result.code).not.toMatch(/\bother\b|\bloader2\b/);
    expect(result.dependencies).toEqual([]);
    expect(result.metadata.loaderReference).toBe(route);
  });

  it('removes `export { loader }` from a client JavaScript route', async () => {
    const result = await transformRoute(
      `function loader() { return null; }
      export { loader };
      export default function Route() { return null; }`,
      {},
      '/app/app/route.js'
    );

    expect(result.code).not.toMatch(/\bloader\b/);
    expect(result.metadata.loaderReference).toBe('/app/app/route.js');
  });

  it('keeps an exported function that `export { getData as loader }` names in a JavaScript loader bundle', async () => {
    const result = await transformRoute(
      `export function getData() { return 1; }
      export { getData as loader };`,
      { isLoaderBundle: 'true' },
      '/app/app/route.js'
    );

    expect(result.code).toContain('function getData()');
    expect(result.metadata.loaderReference).toBe('/app/app/route.js');
  });

  it('keeps `export { getData as loader } from` in a loader bundle', async () => {
    const result = await transformRoute(`export { getData as loader, helper } from './data';`, {
      isLoaderBundle: 'true',
    });

    expect(result.dependencies).toEqual(['./data']);
    expect(result.code).not.toMatch(/\bhelper\b/);
    expect(result.metadata.loaderReference).toBe(route);
  });
});

it('does not classify identifiers nested in exported destructuring as Router server exports', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/app/route.js',
    projectRoot: '/app',
    source: `const source = { loader: 1 };
      export const { /* binding */ loader: nestedLoader } = source;`,
    options: options({ dev: false }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('nestedLoader');
  expect(result.result.metadata.loaderReference).toBeUndefined();
});

it('retains generateMetadata in a native Node route', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/app/route.js',
    projectRoot: '/app',
    source: `export function generateMetadata() { return {}; }
      export const value = 1;`,
    options: options({
      dev: false,
      customTransformOptions: { engine: 'hermes', environment: 'node' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('generateMetadata');
  expect(result.result.code).toContain('value');
});

it.each(['ios', 'web'] as const)(
  'inlines the Expo manifest on the native %s path',
  async (platform) => {
    const previousManifest = process.env.APP_MANIFEST;
    process.env.APP_MANIFEST = '{"name":"native"}';
    try {
      const result = await transformFileFullyWithNoxcturnal({
        filename: '/app/src/constants.js',
        projectRoot: '/app',
        source: `export const manifest = process.env.APP_MANIFEST;
        process.env.APP_MANIFEST = "preserved";
        process.env.APP_MANIFEST++;
        delete (process.env.APP_MANIFEST);
        ({ value: process.env.APP_MANIFEST } = input);
        for (process.env.APP_MANIFEST in input) {}
        for (process.env.APP_MANIFEST of input) {}`,
        options: options({ dev: false, platform }),
        isDefaultExpoTransformer: true,
        config: fullConfig(),
      });

      expect(result.status).toBe('complete');
      if (result.status !== 'complete') return;
      expect(result.result.code).toContain(String.raw`{\"name\":\"native\"}`);
      expect(result.result.metadata.cacheVary).toEqual([
        { scheme: 'env', name: 'APP_MANIFEST' },
        { scheme: 'env', name: '__EXPO_APP_CONFIG_FINGERPRINT' },
      ]);
      expect(result.result.code).toContain('process.env.APP_MANIFEST = "preserved"');
      expect(result.result.code).toContain('process.env.APP_MANIFEST++');
      expect(result.result.code).toMatch(/delete\s+\(?process\.env\.APP_MANIFEST\)?/);
      expect(result.result.code).toMatch(/value:\s*process\.env\.APP_MANIFEST/);
      expect(result.result.code).toContain('for (process.env.APP_MANIFEST in input)');
      expect(result.result.code).toContain('for (process.env.APP_MANIFEST of input)');
    } finally {
      if (previousManifest === undefined) delete process.env.APP_MANIFEST;
      else process.env.APP_MANIFEST = previousManifest;
    }
  }
);

it('uses the Babel WebView preflight for DOM components', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/dom-component.js',
    projectRoot: '/app',
    source: `function decorate(value) { return value; }
      @decorate class Example {
        field = 1;
        static { this.ready = true; }
        method(value = this?.field ?? 0) {
          let output;
          output ||= value;
          for (const item of [value]) output += item;
          return output;
        }
      }
      module.exports = Example;`,
    options: options({
      unstable_transformProfile: 'hermes-stable',
      customTransformOptions: { engine: 'hermes', dom: 'true' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toMatch(/@decorate|\?\.|\?\?|\|\|=|\bclass Example\b/);
  expect(result.result.code).toContain('decorate');
});

describe('object rest/spread transform profiles', () => {
  it.each([
    ['Hermes v0', options({ unstable_transformProfile: 'default' })],
    [
      'WebView',
      options({
        unstable_transformProfile: 'hermes-stable',
        customTransformOptions: { engine: 'hermes', dom: 'true' },
      }),
    ],
  ])('lowers object spread for %s', async (_profile, transformOptions) => {
    const result = await transformFileFullyWithNoxcturnal({
      filename: '/app/src/native.js',
      projectRoot: '/app',
      source: 'module.exports = { ...source, value: 1 };',
      options: transformOptions,
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });

    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.result.code).not.toContain('...source');
  });

  it.each([
    ['Hermes v1', options({ unstable_transformProfile: 'hermes-stable' })],
    [
      'web',
      options({
        platform: 'web',
        customTransformOptions: { engine: undefined },
      }),
    ],
    [
      'server',
      options({
        customTransformOptions: { engine: 'hermes', environment: 'node' },
      }),
    ],
  ])('preserves object spread for %s', async (_profile, transformOptions) => {
    const result = await transformFileFullyWithNoxcturnal({
      filename: '/app/src/modern.js',
      projectRoot: '/app',
      source: 'module.exports = { ...source, value: 1 };',
      options: transformOptions,
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });

    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.result.code).toContain('...source');
  });

  it.each([
    ['Hermes v0', options({ unstable_transformProfile: 'default' })],
    [
      'WebView',
      options({
        unstable_transformProfile: 'hermes-stable',
        customTransformOptions: { engine: 'hermes', dom: 'true' },
      }),
    ],
  ])('preserves computed-key exclusion semantics for %s', async (_profile, transformOptions) => {
    const result = await transformFileFullyWithNoxcturnal({
      filename: '/app/src/native.js',
      projectRoot: '/app',
      source: `function omit(obj, spec) {
        const { [spec.key]: unused, ...rest } = obj;
        return rest;
      }
      module.exports = omit({ a: 1, b: 2 }, { key: 'a' });`,
      options: transformOptions,
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });

    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.result.code).not.toContain('...rest');

    let factory: Function | undefined;
    new Function('__d', result.result.code)((value: Function) => {
      factory = value;
    });
    const module = { exports: {} as unknown };
    factory?.(
      globalThis,
      (name: string) => requireFromBabelPresetExpo(name),
      (name: string) => requireFromBabelPresetExpo(name),
      (name: string) => requireFromBabelPresetExpo(name),
      module,
      module.exports,
      result.dependencies.map(({ name }) => name)
    );
    expect(module.exports).toEqual({ b: 2 });
  });
});

it('matches Babel by preserving async generators on modern web targets', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/web.js',
    projectRoot: '/app',
    source: 'module.exports = async function* values() { yield 1; };',
    options: options({ platform: 'web' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('async function*');
});

it('matches Babel by preserving for-of outside the WebView profile', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/native.js',
    projectRoot: '/app',
    source: 'for (const value of values) consume(value);',
    options: options({ unstable_transformProfile: 'default' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain(' of ');
});

it('preserves comments while applying Hermes v1 block scoping', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/native.js',
    projectRoot: '/app',
    source: '/* keep */ const value = 1; module.exports = value;',
    options: options({ minify: false, unstable_transformProfile: 'hermes-stable' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('/* keep */');
});

it('matches Babel by leaving legacy React display names off modern web targets', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/web.js',
    projectRoot: '/app',
    source: 'const Component = createReactClass({ render() {} }); module.exports = Component;',
    options: options({ platform: 'web' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toContain('displayName');
});

it('matches Babel by skipping React Native Codegen on modern web targets', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/NativeValue.tsx',
    projectRoot: '/app',
    source: `import codegenNativeComponent from "react-native/Libraries/Utilities/codegenNativeComponent";
      export default codegenNativeComponent<{ value: string }>("NativeValue");`,
    options: options({ platform: 'web' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
});

it('selects the native iOS @expo/ui icon without collecting the Android asset', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/icon.js',
    projectRoot: '/app',
    source: `import { Icon as ExpoIcon } from '@expo/ui';
      export const icon = ExpoIcon.select({
        ios: 'heart.fill',
        android: import('./heart.xml'),
      });`,
    options: options({ dev: false, platform: 'ios' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('heart.fill');
  expect(result.result.code).not.toMatch(/Icon\.select|heart\.xml/);
  expect(result.dependencies.map(({ name }) => name)).toEqual(['@expo/ui']);
});

it('selects and statically collects the native Android @expo/ui icon asset', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/icon.js',
    projectRoot: '/app',
    source: `import * as ExpoUI from '@expo/ui';
      export const icon = ExpoUI.Icon.select({
        ios: 'heart.fill',
        android: import('./heart.xml'),
      });`,
    options: options({ dev: false, platform: 'android' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toMatch(/Icon\.select|heart\.fill|import\(/);
  expect(result.dependencies.map(({ name }) => name)).toEqual(['@expo/ui', './heart.xml']);
});

it('preserves unsupported @expo/ui Icon.select object shapes', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/icon.js',
    projectRoot: '/app',
    source: `import { Icon } from '@expo/ui';
      const shared = { android: 1 };
      export const icon = Icon.select({ ios: 'heart.fill', ...shared });`,
    options: options({ dev: false, platform: 'ios' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('select');
  expect(result.result.code).toContain('heart.fill');
});

it('does not impose a blanket Babel boundary on compiled @expo/ui modules', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/node_modules/@expo/ui/build/runtime.js',
    projectRoot: '/app',
    source: `export const value = require('./value');`,
    options: options({ dev: false, platform: 'ios' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.dependencies.map(({ name }) => name)).toEqual(['./value']);
});

it('stringifies widget functions after native JSX lowering', async () => {
  const source = `export function Greeting({ name }: { name: string }) {
    'widget';
    return <Text>{name + \` hello\`}</Text>;
  }`;
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/widget.tsx',
    projectRoot: '/app',
    source,
    options: options({ dev: false, platform: 'ios' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  if (result.status === 'fallback') throw new Error(result.reason);
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toContain("'widget'");
  expect(result.result.code).toContain('var Greeting = `function');
  expect(result.result.code).toContain('jsx');
  const babelResult = transformWithBabelPreset(source, '/app/src/widget.tsx');
  const nativeTemplate = /`((?:\\.|[^`])*)`/.exec(result.result.code)?.[1];
  const babelTemplate = /`((?:\\.|[^`])*)`/.exec(babelResult.code!)?.[1];
  expect(nativeTemplate).toBe(babelTemplate);
});

it('stringifies widget arrows, object methods, and default exports', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/widgets.js',
    projectRoot: '/app',
    source: `export const Arrow = (value) => {
      'widget';
      return value;
    };
    export const registry = {
      Method(value) {
        'widget';
        return value;
      }
    };
    export default function DefaultWidget(value) {
      'widget';
      return value;
    }`,
    options: options({ dev: false, platform: 'ios' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  if (result.status === 'fallback') throw new Error(result.reason);
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toContain("'widget'");
  expect(result.result.code.match(/`function/g)).toHaveLength(3);
});

const RESTRICTED_IMPORTS = [
  ['import', `import value from "{}";`],
  ['re-export', `export { value } from "{}";`],
  ['export all', `export * from "{}";`],
  ['require', `require("{}");`],
  ['resolve weak', `require.resolveWeak("{}");`],
  ['dynamic import', `import("{}");`],
] as const;

it.each(RESTRICTED_IMPORTS)(
  'rejects a restricted client %s with the Babel diagnostic',
  async (_name, source) => {
    await expect(
      transformFileFullyWithNoxcturnal({
        filename: '/app/src/client.js',
        projectRoot: '/app',
        source: `const before = 1;\n${source.replace('{}', 'server-only')}`,
        options: options({ dev: false, platform: 'ios' }),
        isDefaultExpoTransformer: true,
        config: fullConfig(),
      })
    ).rejects.toThrow(
      /Importing 'server-only' module is not allowed in a client component\. \(2:0\)/
    );
  }
);

it.each(RESTRICTED_IMPORTS)(
  'rejects a restricted React server %s with the Babel diagnostic',
  async (_name, source) => {
    await expect(
      transformFileFullyWithNoxcturnal({
        filename: '/app/src/server.js',
        projectRoot: '/app',
        source: `const before = 1;\n${source.replace('{}', 'client-only')}`,
        options: options({
          customTransformOptions: { engine: 'hermes', environment: 'react-server' },
        }),
        isDefaultExpoTransformer: true,
        config: fullConfig(),
      })
    ).rejects.toThrow(
      /Importing 'client-only' module is not allowed in a React server bundle\. Add the "use client" directive to this file or one of the parent modules to allow importing this module\. \(2:0\)/
    );
  }
);

it.each([
  ['a server-only string in a client bundle', 'client', `module.exports = "server-only";`],
  ['client-only in a client bundle', 'client', `import value from "client-only";`],
  ['server-only in a React server bundle', 'react-server', `import value from "server-only";`],
  [
    'client-only in a "use client" React server file',
    'react-server',
    `"use client"; import value from "client-only"; export const Component = value;`,
  ],
] as const)('allows %s', async (_name, environment, source) => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/file.js',
    projectRoot: '/app',
    source,
    options: options({
      dev: false,
      platform: 'ios',
      customTransformOptions: { engine: 'hermes', environment },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
});

it.each([
  [
    'named class import',
    `import { Component } from "react"; export class App extends Component {}`,
    'react-server-client-api-import:react:Component',
  ],
  [
    'named hook use',
    `import { useState } from "react"; const state = useState(0);`,
    'react-server-client-api-use:useState',
  ],
  [
    'namespace hook use',
    `import * as React from "react"; const state = React.useState(0);`,
    'react-server-client-api-use:react:useState',
  ],
  [
    'default react-dom API use',
    `import ReactDOM from "react-dom"; ReactDOM.flushSync(() => {});`,
    'react-server-client-api-use:react-dom:flushSync',
  ],
])("matches Babel's restricted React API boundary for %s", async (_name, source, reason) => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/server.js',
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

  expect(result.status).toBe('fallback');
  if (result.status !== 'fallback') return;
  expect(result.reason).toContain(reason);
});

it('completes an ordinary React server module and permits unused hook imports', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/server.tsx',
    projectRoot: '/app',
    source: `import { useState } from "react";
      import "server-only";
      export default function Page(): JSX.Element { return <main>server</main>; }`,
    options: options({
      experimentalImportSupport: false,
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toContain('<main>');
  expect(result.result.code).toContain('Object.defineProperty(exports, "default"');
});

it('extracts no-capture inline arrow server actions natively', async () => {
  const candidate = '/app/src/server.js';
  const source = `export const action = async () => { "use server"; return 1; };`;
  const result = await transformFileFullyWithNoxcturnal({
    filename: candidate,
    projectRoot: '/app',
    source,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  const babelResult = babel.transformSync(source, {
    filename: candidate,
    babelrc: false,
    configFile: false,
    comments: true,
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
  const babelMetadata = babelResult?.metadata as { reactServerExportNames?: string[] } | undefined;

  if (result.status === 'fallback') throw new Error(result.reason);
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('registerServerReference');
  expect(result.result.code).toMatch(/_\$\$INLINE_ACTION/);
  expect(result.result.code).not.toContain('"use server"');
  expect(result.result.metadata.reactServerExportNames).toEqual([
    expect.stringContaining('$$INLINE_ACTION'),
  ]);
  expect(result.result.metadata.reactServerExportNames).toEqual(
    babelMetadata?.reactServerExportNames
  );
});

it('extracts no-capture inline function-expression server actions natively', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/server.js',
    projectRoot: '/app',
    source: `export const action = async function named(value) { "use server"; return value; };`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('async function named(value)');
  expect(result.result.code).toMatch(/_\$\$INLINE_ACTION/);
  expect(result.result.code).not.toContain('"use server"');
});

it('extracts top-level inline function-declaration server actions natively', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/server.js',
    projectRoot: '/app',
    source: `export async function action(value) { "use server"; return value; }`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('async function action(value)');
  expect(result.result.code).toMatch(/_\$\$INLINE_ACTION/);
  expect(result.result.code).not.toContain('"use server"');
});

it('extracts captured inline server actions with lazy bound arguments', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/server.js',
    projectRoot: '/app',
    source: `export function factory(value) {
      return async () => { "use server"; return value; };
    }`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('.bind(null,');
  expect(result.result.code).toContain('get value()');
  expect(result.result.code).toMatch(/const \[value\] = .+\.value/);
  expect(result.result.code).not.toContain('"use server"');
});

it.each([
  {
    name: 'arrow',
    action: 'async () => { "use server"; return block + local + local + program; }',
  },
  {
    name: 'function expression',
    action: 'async function action() { "use server"; return block + local + local + program; }',
  },
])('captures non-Program bindings once for inline $name server actions', async ({ action }) => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/server.js',
    projectRoot: '/app',
    source: `const program = 1;
      { const block = 2;
        module.exports = function factory(local) { return ${action}; };
      }`,
    options: options({
      customTransformOptions: {
        engine: 'hermes',
        environment: 'react-server',
      },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toMatch(/const \[block, local\] = .+\.value/);
  expect(result.result.code).toMatch(/\(\) => \[block, local\]/);
  expect(result.result.code).not.toMatch(/var \[[^\]]*program[^\]]*\] =/);
});

it('captures a lexical binding that shadows a same-named Program binding', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/server.js',
    projectRoot: '/app',
    source: `const value = 'program';
      module.exports = function factory() {
        const value = 'lexical';
        return async () => { "use server"; return value + value; };
      };`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toMatch(/const \[value\] = .+\.value/);
  expect(result.result.code).toMatch(/\(\) => \[_?value\]/);
});

it('composes a nested server action hoist without overlapping its declaration replacement', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/app/index.tsx',
    projectRoot: '/app',
    source: `export default function Screen() {
      const prefix = 'hello';
      const action = renderNativeViews;
      return <View action={action} />;
      async function renderNativeViews(name: string) {
        "use server";
        return <Text>{prefix + name}</Text>;
      }
    }`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toContain('"use server"');
  expect(result.result.code).toMatch(/const \[prefix\] = .+\.value/);
  expect(result.result.code).toMatch(
    /var renderNativeViews = _?\$\$INLINE_ACTION\.bind\(null, _?wrapBoundArgs/
  );
  expect(result.result.code.indexOf('var renderNativeViews')).toBeLessThan(
    result.result.code.indexOf('const action = renderNativeViews')
  );
});

it('hoists a nested server action declaration without captures', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/app/index.tsx',
    projectRoot: '/app',
    source: `export default function Screen() {
      "use strict";
      const action = submit;
      return action;
      async function submit(value: string) {
        "use server";
        return value;
      }
    }`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toMatch(/var submit = _?\$\$INLINE_ACTION;/);
  expect(result.result.code).not.toContain('.bind(null');
  expect(result.result.code.indexOf('"use strict"')).toBeLessThan(
    result.result.code.indexOf('var submit')
  );
  expect(result.result.code.indexOf('var submit')).toBeLessThan(
    result.result.code.indexOf('const action = submit')
  );
});

it("matches Babel's module-level React Server action registrations", async () => {
  const candidate = '/app/actions/server.ts';
  const source = `"use server";
    export async function save() { return 1; }
    export const remove = async () => 2;
    export default async function reset() { return 3; }`;
  const native = await transformFileFullyWithNoxcturnal({
    filename: candidate,
    projectRoot: '/app',
    source,
    options: options({
      experimentalImportSupport: false,
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  const babelResult = babel.transformSync(source, {
    filename: candidate,
    babelrc: false,
    configFile: false,
    comments: true,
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
  const babelMetadata = babelResult?.metadata as
    | {
        reactServerExportNames?: string[];
        reactServerReference?: string;
      }
    | undefined;

  expect(native.status).toBe('complete');
  if (native.status !== 'complete') return;
  expect(native.result.metadata.reactServerExportNames).toEqual(['save', 'remove', 'default']);
  expect(native.result.metadata.reactServerExportNames).toEqual(
    babelMetadata?.reactServerExportNames
  );
  expect(native.result.metadata.reactServerReference).toBe(babelMetadata?.reactServerReference);
  expect(native.result.code).toContain('registerServerReference');
  expect(native.result.code).toContain('./actions/server.ts');
  expect(native.result.code).not.toContain('"use server"');
});

it.each([
  ['named function', `"use server"; export function syncAction() { return 1; }`, ['syncAction']],
  [
    'default function',
    `"use server"; export default function syncAction() { return 1; }`,
    ['default'],
  ],
  ['default arrow', `"use server"; export default () => 1;`, ['default']],
  ['default expression', `"use server"; export default make();`, ['default']],
  ['default class', `"use server"; export default class Action {} Action.x = 1;`, ['default']],
  ['named class', `"use server"; export class Action {}`, ['Action']],
  ['export all', `"use server"; export * from './b';`, []],
  ['namespace re-export', `"use server"; export * as ns from './b';`, []],
  ['namespace export', `"use server"; import * as ns from './b'; export { ns };`, []],
  ['type-only import export', `"use server"; import type { A } from './b'; export { A };`, []],
])('compiles a module-level React Server %s like Babel', async (_name, source, names) => {
  const filename = '/app/actions/server.ts';
  const result = await transformFileFullyWithNoxcturnal({
    filename,
    projectRoot: '/app',
    source,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  const babelResult = babel.transformSync(source, {
    filename,
    babelrc: false,
    configFile: false,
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

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.metadata.reactServerExportNames ?? []).toEqual(names);
  if (!names.length) expect(result.result.code).not.toContain('registerServerReference');
  expect(result.result.metadata.reactServerExportNames).toEqual(
    (babelResult?.metadata as { reactServerExportNames?: string[] }).reactServerExportNames
  );
});

it.each([
  ['anonymous function', `"use server"; export default async function(value) { return value; }`],
  [
    'anonymous function with whitespace',
    `"use server"; export default async function (value) { return value; }`,
  ],
  [
    'anonymous function with an anchor comment',
    `"use server"; export default async function/* anchor */(value) { return value; }`,
  ],
  [
    'anonymous function with a multiline anchor comment',
    `"use server"; export default async function\n/* anchor */\n(value) { return value; }`,
  ],
  ['anonymous arrow', `"use server"; export default async (value) => value;`],
  ['bound identifier', `"use server"; const action = async () => 1; export default action;`],
  ['global identifier', `"use server"; export default fetch;`],
])('supports module-level React Server %s defaults', async (_name, source) => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/default.ts',
    projectRoot: '/app',
    source,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('registerServerReference');
  expect(result.result.code).toContain('"./actions/default.ts"');
  expect(result.result.metadata.reactServerExportNames).toEqual(['default']);
});

it('registers the same anonymous server action that it exports by default', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/default.ts',
    projectRoot: '/app',
    source: `"use server"; export default async function(value) { return value; }`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;

  let factory: Function | undefined;
  new Function('__d', result.result.code)((value: Function) => {
    factory = value;
  });
  let registered: Function | undefined;
  const registerServerReference = (value: Function) => {
    registered = value;
    return value;
  };
  const moduleExports: { default?: Function } = {};
  factory?.(
    globalThis,
    () => ({ registerServerReference }),
    (value: unknown) => value,
    (value: unknown) => value,
    { exports: moduleExports },
    moduleExports,
    []
  );
  expect(registered).toBe(moduleExports.default);
  await expect(moduleExports.default?.('value')).resolves.toBe('value');
});

it.each([
  ['exports before their declaration', `export { action }; const action = async () => 1;`],
  ['reassigned exports', `export let action = 1; action = async () => 2;`],
])(
  'registers React Server module %s after the module body runs, like React',
  async (_name, source) => {
    const result = await transformFileFullyWithNoxcturnal({
      filename: '/app/actions/server.ts',
      projectRoot: '/app',
      source: `"use server"; ${source}`,
      options: options({
        customTransformOptions: { engine: 'hermes', environment: 'react-server' },
      }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;

    let factory: Function | undefined;
    new Function('__d', result.result.code)((value: Function) => {
      factory = value;
    });
    const registered: Record<string, unknown> = {};
    const registerServerReference = (value: unknown, _id: string, name: string) => {
      registered[name] = value;
    };
    const moduleExports: Record<string, unknown> = {};
    factory?.(
      globalThis,
      () => ({ registerServerReference }),
      (value: unknown) => value,
      (value: unknown) => value,
      { exports: moduleExports },
      moduleExports,
      []
    );
    expect(Object.keys(registered)).toEqual(Object.keys(moduleExports));
    for (const name of Object.keys(registered)) {
      expect(typeof registered[name]).toBe('function');
      expect(registered[name]).toBe(moduleExports[name]);
    }
  }
);

async function compileReactServerFunctions(source: string, environment: 'react-server' | 'client') {
  const filename = '/app/actions/server.ts';
  const native = await transformFileFullyWithNoxcturnal({
    filename,
    projectRoot: '/app',
    source,
    options: options({ customTransformOptions: { engine: 'hermes', environment } }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  const isReactServer = environment === 'react-server';
  const babelResult = babel.transformSync(source, {
    filename,
    babelrc: false,
    configFile: false,
    presets: [[babelPresetExpo, { reanimated: false }]],
    caller: {
      name: 'metro',
      engine: 'hermes',
      platform: 'ios',
      projectRoot: '/app',
      isDev: false,
      isServer: isReactServer,
      isReactServer,
      supportsStaticESM: true,
    } as babel.TransformCaller,
  });
  return {
    native,
    babelNames: (babelResult?.metadata as { reactServerExportNames?: string[] })
      .reactServerExportNames,
  };
}

describe.each(['react-server', 'client'] as const)(
  'React Server Functions in %s bundles',
  (environment) => {
    it.each([
      [
        'local types, enums, and ambient declarations',
        `type A = 1; interface B {} enum C { D } declare const E: number; declare function F(): void; export { A, B, C, E, F };`,
        ['C'],
      ],
      ['a parenthesized namespace default', `import * as ns from './b'; export default (ns);`, []],
      ['destructured exports', `export const { a, b: [c, ...d] } = obj;`, ['a', 'c', 'd']],
      ['re-exports', `export { a, default as b, type T } from './b';`, ['a', 'b']],
      ['namespace re-exports', `export * as ns from './b';`, []],
      [
        'enums and namespaces',
        `export enum A { B } export namespace C { export const x = 1; }`,
        ['A', 'C'],
      ],
      [
        'ambient declarations',
        `export declare const a: number; export declare function b(): void;`,
        [],
      ],
      ['an anonymous default function', `export default async function () {}`, ['default']],
      ['a default interface', `export default interface A {}`, []],
      ['a default assignment', `let f; export default f = async () => 1;`, ['default']],
    ])('compiles %s natively, like Babel', async (_name, declarations, names) => {
      const { native, babelNames } = await compileReactServerFunctions(
        `"use server"; ${declarations} export async function save() {}`,
        environment
      );
      expect(native.status).toBe('complete');
      if (native.status !== 'complete') return;
      expect(native.result.metadata.reactServerExportNames).toEqual([...names, 'save']);
      // Babel visits rewritten exports later, so it may list the same names in another order.
      expect([...(native.result.metadata.reactServerExportNames as string[])].sort()).toEqual(
        [...(babelNames ?? [])].sort()
      );
    });
  }
);

it.each([
  [
    'react-server',
    `export const action = () => { "use server"; };`,
    'functions marked with "use server" must be async',
  ],
  [
    'react-server',
    `export default async function () { "use server"; }`,
    'not supported in an "export default function" declaration',
  ],
  ['client', `"use server"; export * from './b';`, '"export * from" is not supported'],
  ['client', `"use server"; module.exports = {};`, 'assigns to "module.exports" or "exports"'],
] as const)(
  'reports an invalid React Server Function in %s bundles',
  async (environment, source, message) => {
    await expect(
      transformFileFullyWithNoxcturnal({
        filename: '/app/actions/server.ts',
        projectRoot: '/app',
        source,
        options: options({ customTransformOptions: { engine: 'hermes', environment } }),
        isDefaultExpoTransformer: true,
        config: fullConfig(),
      })
    ).rejects.toThrow(message);
  }
);

// Like React's registerServerReference: a registered `$$id` can be redefined, a bound one cannot.
const SERVER_REFERENCE = Symbol.for('react.server.reference');
function createServerReferenceRegistry() {
  const registered: [unknown, string][] = [];
  function bind(this: any, ...args: unknown[]) {
    const bound = Function.prototype.bind.apply(this, args as [unknown, ...unknown[]]);
    return Object.defineProperties(bound, {
      $$typeof: { value: SERVER_REFERENCE },
      $$id: { value: this.$$id },
      $$bound: { value: [...(this.$$bound ?? []), ...args.slice(1)] },
      bind: { value: bind, configurable: true },
    });
  }
  const registerServerReference = (reference: Function, id: string, name: string) => {
    registered.push([reference, name]);
    return Object.defineProperties(reference, {
      $$typeof: { value: SERVER_REFERENCE },
      $$id: { value: `${id}#${name}`, configurable: true },
      $$bound: { value: null, configurable: true },
      bind: { value: bind, configurable: true },
    });
  };
  return { registered, registerServerReference };
}

async function runReactServerModule(source: string) {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/server.ts',
    projectRoot: '/app',
    source,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') throw new Error(result.reason);
  let factory: Function | undefined;
  new Function('__d', result.result.code)((value: Function) => {
    factory = value;
  });
  const { registered, registerServerReference } = createServerReferenceRegistry();
  const moduleExports: Record<string, any> = {};
  factory?.(
    globalThis,
    () => ({ registerServerReference }),
    (value: unknown) => value,
    (value: unknown) => value,
    { exports: moduleExports },
    moduleExports,
    [0]
  );
  return { result, registered, moduleExports };
}

it.each([
  [
    'writes to a capture',
    `export function action(count) { return async () => { "use server"; count++; return count; }; }`,
    [1],
    [2, 2],
  ],
  [
    'a default that reads a capture',
    `export function action(base) { return async (value = base) => { "use server"; return value; }; }`,
    [3],
    [3, 3],
  ],
])(
  'extracts an inline server action with %s from its bound arguments',
  async (_name, source, args, results) => {
    const { registered, moduleExports } = await runReactServerModule(source);
    expect(registered.map(([, name]) => name)).toEqual([
      expect.stringContaining('$$INLINE_ACTION'),
    ]);
    const reference = moduleExports.action(...args);
    // Each call starts from the bound arguments, as a request to the server does.
    expect([await reference(), await reference()]).toEqual(results);
  }
);

it('extracts a capture-free self-recursive inline server action as a snapshot', async () => {
  const { result, registered, moduleExports } = await runReactServerModule(
    `export function make() { return async function countdown(n) { "use server"; return n ? countdown(n - 1) : 'done'; }; }`
  );
  expect(result.result.code).not.toContain('$$INLINE_ACTION_FACTORY');
  expect(registered).toHaveLength(1);
  await expect(moduleExports.make()(2)).resolves.toBe('done');
});

it.each([
  [
    'an unrelated nested inline action with the same name',
    `export async function save() { return 1; } function outer() { async function save() { "use server"; return 2; } return save; }`,
    [expect.stringContaining('$$INLINE_ACTION'), 'save'],
    1,
  ],
  [
    'a parenthesized inline action',
    `export const save = (async () => { "use server"; return 2; });`,
    [expect.stringContaining('$$INLINE_ACTION')],
    2,
  ],
  [
    'an inline action as a destructuring default',
    `export const { save = async () => { "use server"; return 2; } } = {};`,
    [expect.stringContaining('$$INLINE_ACTION')],
    2,
  ],
  [
    'a bound inline action',
    `export const save = (() => { const value = 2; return async () => { "use server"; return value; }; })();`,
    [expect.stringContaining('$$INLINE_ACTION')],
    2,
  ],
])('registers %s once', async (_name, source, names, result) => {
  const { registered, moduleExports } = await runReactServerModule(`"use server"; ${source}`);
  expect(registered.map(([, name]) => name)).toEqual(names);
  await expect(moduleExports.save()).resolves.toBe(result);
});

it.each([
  [
    'an exported',
    `globalThis.before = typeof action; export async function action() { "use server"; return 42; }`,
    (moduleExports: any) => moduleExports.action,
  ],
  [
    'a top-level',
    `globalThis.before = typeof action; async function action() { "use server"; return 42; } export const get = () => action;`,
    (moduleExports: any) => moduleExports.get(),
  ],
  [
    'a nested, capturing',
    `export function outer(value) { globalThis.before = typeof action; return action; async function action() { "use server"; return value; } }`,
    (moduleExports: any) => moduleExports.outer(42),
  ],
])(
  'initializes %s inline server action declaration before it runs',
  async (_name, source, getAction) => {
    const global = globalThis as { before?: string };
    delete global.before;
    const { registered, moduleExports } = await runReactServerModule(source);
    const action = getAction(moduleExports);
    expect(global.before).toBe('function');
    expect(registered).toEqual([
      [expect.any(Function), expect.stringContaining('$$INLINE_ACTION')],
    ]);
    await expect(action()).resolves.toBe(42);
    delete global.before;
  }
);

it('extracts inline server actions in a module-level "use server" file', async () => {
  const { result, registered, moduleExports } = await runReactServerModule(
    `"use server"; export const action = async () => { "use server"; return 1; };`
  );
  expect(result.result.metadata.reactServerExportNames).toEqual([
    'action',
    expect.stringContaining('$$INLINE_ACTION'),
  ]);
  expect(registered).toEqual([[moduleExports.action, expect.stringContaining('$$INLINE_ACTION')]]);
  await expect(moduleExports.action()).resolves.toBe(1);
});

it('keeps an inline server action method named __proto__ an own property', async () => {
  const { moduleExports } = await runReactServerModule(
    `export const actions = { async __proto__() { "use server"; return 1; } };`
  );
  expect(Object.hasOwn(moduleExports.actions, '__proto__')).toBe(true);
  await expect(moduleExports.actions.__proto__()).resolves.toBe(1);
});

it('reports an inline server action in a class method', async () => {
  await expect(
    runReactServerModule(`export class A { async action() { "use server"; return 1; } }`)
  ).rejects.toThrow('not supported in a class method');
});

it('registers re-exported React Server Functions natively', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/server.ts',
    projectRoot: '/app',
    source: `"use server"; export { action, default as other } from './b';`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;

  let factory: Function | undefined;
  new Function('__d', result.result.code)((value: Function) => {
    factory = value;
  });
  const registered: Record<string, unknown> = {};
  const b = {
    __esModule: true,
    action: async () => 1,
    default: async () => 2,
    registerServerReference: (value: unknown, _id: string, name: string) => {
      registered[name] = value;
    },
  };
  const moduleExports: Record<string, unknown> = {};
  factory?.(
    globalThis,
    () => b,
    (value: any) => value.default,
    (value: unknown) => value,
    { exports: moduleExports },
    moduleExports,
    [0]
  );
  expect(registered).toEqual({ action: b.action, other: b.default });
  expect(moduleExports.action).toBe(b.action);
  expect(moduleExports.other).toBe(b.default);
});

it.each([
  [
    'a local exported by name',
    `const action = async () => 1; export { action }; export default action;`,
  ],
  [
    'a function exported before its declaration',
    `export { action as alias }; export async function action() {}`,
  ],
])('registers %s once, like React', async (_name, source) => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/server.ts',
    projectRoot: '/app',
    source: `"use server"; ${source}`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;

  let factory: Function | undefined;
  new Function('__d', result.result.code)((value: Function) => {
    factory = value;
  });
  const registerServerReference = jest.fn();
  const moduleExports = {};
  factory?.(
    globalThis,
    () => ({ registerServerReference }),
    (value: unknown) => value,
    (value: unknown) => value,
    { exports: moduleExports },
    moduleExports,
    []
  );
  expect(registerServerReference).toHaveBeenCalledTimes(1);
});

it('exports and registers the value of an imported React Server default export at its declaration', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/server.ts',
    projectRoot: '/app',
    source: `"use server"; import { action, change } from './b'; export default action; change();`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;

  let factory: Function | undefined;
  new Function('__d', result.result.code)((value: Function) => {
    factory = value;
  });
  const registerServerReference = jest.fn();
  const original = async () => 1;
  const b = {
    registerServerReference,
    action: original,
    change() {
      b.action = async () => 2;
    },
  };
  const moduleExports: { default?: unknown } = {};
  factory?.(
    globalThis,
    () => b,
    (value: unknown) => value,
    (value: unknown) => value,
    { exports: moduleExports },
    moduleExports,
    []
  );
  expect(moduleExports.default).toBe(original);
  expect(registerServerReference).toHaveBeenCalledWith(original, './actions/server.ts', 'default');
});

it('exports and registers the value of a React Server default export at its declaration', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/server.ts',
    projectRoot: '/app',
    source: `"use server"; let action = 1; export default action; action = async () => 2;`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;

  let factory: Function | undefined;
  new Function('__d', result.result.code)((value: Function) => {
    factory = value;
  });
  const registerServerReference = jest.fn();
  const moduleExports: { default?: unknown } = {};
  factory?.(
    globalThis,
    () => ({ registerServerReference }),
    (value: unknown) => value,
    (value: unknown) => value,
    { exports: moduleExports },
    moduleExports,
    []
  );
  expect(moduleExports.default).toBe(1);
  expect(registerServerReference).not.toHaveBeenCalled();
});

it('registers only the React Server module exports that are functions, like React', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/actions/default.ts',
    projectRoot: '/app',
    source: `"use server"; const value = 1; export default value;`,
    options: options({
      customTransformOptions: { engine: 'hermes', environment: 'react-server' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;

  let factory: Function | undefined;
  new Function('__d', result.result.code)((value: Function) => {
    factory = value;
  });
  const registerServerReference = jest.fn();
  const moduleExports: { default?: unknown } = {};
  factory?.(
    globalThis,
    () => ({ registerServerReference }),
    (value: unknown) => value,
    (value: unknown) => value,
    { exports: moduleExports },
    moduleExports,
    []
  );
  expect(moduleExports.default).toBe(1);
  expect(registerServerReference).not.toHaveBeenCalled();
});

it('completes eligible production Node application source through the native Metro path', async () => {
  const candidate = '/app/routes/render.tsx';
  const source = `import value from './value';
    export default function Render(): JSX.Element {
      return <main>{typeof window}:{value}</main>;
    }`;
  const result = await transformFileFullyWithNoxcturnal({
    filename: candidate,
    projectRoot: '/app',
    source,
    options: options({
      dev: false,
      customTransformOptions: { engine: 'hermes', environment: 'node' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.dependencies.map(({ name, data }) => [name, data.isESMImport])).toEqual(
    expect.arrayContaining([
      ['react/jsx-runtime', false],
      ['./value', true],
    ])
  );
  expect(result.dependencies).toHaveLength(2);
  expect(result.result.code).toContain(`"undefined"`);
  expect(result.result.code).not.toContain('JSX.Element');

  const babelResult = transformWithBabelPreset(source, candidate, false, true);
  expect(babelResult.code).toContain(`"undefined"`);
  expect(babelResult.code).not.toContain('JSX.Element');
  expect(babelResult.code).toContain('react/jsx-runtime');

  let factory: Function | undefined;
  Function(
    '__d',
    result.result.code
  )((value: Function) => {
    factory = value;
  });
  const modules: Record<string, unknown> = {
    './value': 7,
    'react/jsx-runtime': {
      jsx(type: string, props: Record<string, unknown>) {
        return { type, props };
      },
      jsxs(type: string, props: Record<string, unknown>) {
        return { type, props };
      },
    },
  };
  const module = { exports: {} as Record<string, unknown> };
  const dependencyMap = result.dependencies.map(({ name }) => name);
  factory!(
    globalThis,
    (_id: string, name?: string) => modules[name ?? _id],
    (id: string, name?: string) => {
      const value = modules[name ?? id] as {
        __esModule?: boolean;
        default?: unknown;
      };
      return value?.__esModule ? value.default : value;
    },
    (id: string, name?: string) => modules[name ?? id],
    module,
    module.exports,
    dependencyMap
  );
  const rendered = (module.exports.default as () => unknown)();
  expect(rendered).toEqual({
    type: 'main',
    props: { children: ['undefined', ':', 7] },
  });
});

it('completes ordinary production web TSX without invoking React Native Web', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/web/route.tsx',
    projectRoot: '/app',
    source: `import value from './value';
      export default function Route(): JSX.Element {
        return <main>{value}</main>;
      }`,
    options: options({
      dev: false,
      platform: 'web',
      unstable_transformProfile: 'default',
      customTransformOptions: { environment: undefined },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).not.toMatch(/JSX\.Element|<main>/);
  expect(result.dependencies.map(({ name }) => name)).toEqual(
    expect.arrayContaining(['./value', 'react/jsx-runtime'])
  );
});

it('lowers modern-web private features without lowering unrelated classes', async () => {
  const source = `class Unrelated { field = 1 }
    export default class Secret {
      #value = 2;
      #read(input) { return this.#value + input; }
      read(input) { return [this.#read(3), #value in input]; }
    }`;
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/Secret.js',
    projectRoot: '/app',
    source,
    options: options({
      dev: false,
      platform: 'web',
      unstable_transformProfile: 'default',
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  if (result.status === 'fallback') throw new Error(result.reason);
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('class Unrelated');
  expect(result.result.code).not.toMatch(/#(?:value|read)/);
  expect(result.result.code).toContain('Object.defineProperty');
});

it('rewrites React Native named imports on the native web path', async () => {
  const source = `import ReactNative, {
    View as WebView,
    unstable_createElement as createElement,
    Unknown as UnknownExport
  } from 'react-native';
  import * as ReactNativeWeb from 'react-native-web';
  export { Text as Label, Unknown as Other } from 'react-native';
  export default [ReactNative, WebView, createElement, UnknownExport, ReactNativeWeb];`;
  const result = await transformFileFullyWithNoxcturnal({
    filename,
    projectRoot: '/app',
    source,
    options: options({ platform: 'web' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.dependencies.map(({ name }) => name)).toEqual([
    'react-native-web/dist/index.js',
    'react-native-web/dist/exports/View',
    'react-native-web/dist/exports/createElement',
    'react-native-web/dist/exports/Text',
  ]);
  const babel = transformWithBabelPlugin(source, 'babel-plugin-react-native-web');
  for (const moduleName of result.dependencies.map(({ name }) => name)) {
    expect(babel).toContain(moduleName);
  }
});

it('rewrites React Native CommonJS bindings on the native web path', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename,
    projectRoot: '/app',
    source: `const { View: WebView, Unknown: UnknownAlias, Text } = require('react-native');
      let { AnotherUnknown } = require('react-native-web');
      const ReactNative = require('react-native-web');
      module.exports = [WebView, UnknownAlias, Text, AnotherUnknown, ReactNative];`,
    options: options({ platform: 'web' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toMatch(/const WebView = [^;]+\.default;/);
  expect(result.result.code).toMatch(/const Text = [^;]+\.default;/);
  expect(result.result.code).toMatch(/const \{ Unknown: UnknownAlias \} = [^;]+;/);
  expect(result.result.code).toMatch(/let \{ AnotherUnknown \} = [^;]+;/);
  expect(result.dependencies.map(({ name }) => name)).toEqual([
    'react-native-web/dist/exports/View',
    'react-native-web/dist/exports/Text',
    'react-native-web/dist/index.js',
  ]);
});

it('leaves unsupported React Native CommonJS destructuring unchanged', async () => {
  const source = `
    const { View = fallback } = require('react-native');
    const { ...rest } = require('react-native-web');
    const { ['View']: computed } = require('react-native');
    const { View: { nested } } = require('react-native-web');
  `;
  const result = await transformFileFullyWithNoxcturnal({
    filename,
    projectRoot: '/app',
    source,
    options: options({ platform: 'web' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.dependencies.map(({ name }) => name)).toEqual(['react-native', 'react-native-web']);
  expect(result.result.code).toContain('{ View = fallback }');
  expect(result.result.code).toContain('{ ...rest }');
  expect(result.result.code).toContain('{ ["View"]: computed }');
  expect(result.result.code).toContain('{ View: { nested } }');
});

it('preserves React Native subpaths that the RNW Babel plugin does not rewrite', async () => {
  const source = 'react-native/Libraries/Utilities/Platform';
  const result = await transformFileFullyWithNoxcturnal({
    filename,
    projectRoot: '/app',
    source: `module.exports = require(${JSON.stringify(source)});`,
    options: options({ platform: 'web' }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.dependencies.map(({ name }) => name)).toEqual([source]);
});

it('instruments development application source with native React Refresh', async () => {
  const result = await transformFileFullyWithNoxcturnal({
    filename: '/app/src/App.js',
    projectRoot: '/app',
    source: `export default function App() { return null; }`,
    options: options({ dev: true }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });
  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(result.result.code).toContain('$RefreshReg$');
  expect(result.result.code).toContain('"App"');
});

it('preserves development deep React Native import warnings', async () => {
  const candidate = '/app/src/deep-imports.js';
  const source = `import View from "react-native/Libraries/Components/View/View";
    export { default as Text } from "react-native/Libraries/Text/Text";
    const Image = require("react-native/Libraries/Image/Image");
    require("react-native/Libraries/Core/InitializeCore");
    require("react-native/setup-env");
    import { NativeSourceCode } from "react-native/unstable-internals-do-not-use";
    export default [View, Text, Image, NativeSourceCode];`;
  const result = await transformFileFullyWithNoxcturnal({
    filename: candidate,
    projectRoot: '/app',
    source,
    options: options({
      dev: true,
      customTransformOptions: { engine: 'hermes' },
    }),
    isDefaultExpoTransformer: true,
    config: fullConfig(),
  });

  expect(result.status).toBe('complete');
  if (result.status !== 'complete') return;
  expect(
    result.result.code.match(/Deep imports from the 'react-native' package are deprecated/g)
  ).toHaveLength(4);
  for (const [request, location] of [
    ['react-native/Libraries/Components/View/View', '1:0'],
    ['react-native/Libraries/Text/Text', '2:4'],
    ['react-native/Libraries/Image/Image', '3:18'],
    ['react-native/unstable-internals-do-not-use', '6:4'],
  ]) {
    expect(result.result.code).toContain(
      `deprecated ('${request}'). Source: ${candidate} ${location}`
    );
  }
  expect(result.result.code).not.toContain(
    "deprecated ('react-native/Libraries/Core/InitializeCore')"
  );
  expect(result.result.code).not.toContain("deprecated ('react-native/setup-env')");
  expect(result.result.code).toContain("deprecated ('react-native/unstable-internals-do-not-use')");
});

it.each([
  ['Hermes stable', 'ios', 'hermes', 'hermes-stable'],
  ['Hermes canary', 'ios', 'hermes', 'hermes-canary'],
  ['Hermes legacy', 'ios', 'hermes', 'default'],
  ['web', 'web', 'hermes', 'default'],
  ['non-Hermes', 'ios', undefined, 'default'],
] as const)(
  'completes React Compiler application source through the native Metro path for %s',
  async (_name, platform, engine, unstable_transformProfile) => {
    const result = await transformFileFullyWithNoxcturnal({
      filename: '/app/src/App.tsx',
      projectRoot: '/app',
      source: `type Props = { value: string };
      export function App({ value }: Props) { return <View>{value}</View>; }`,
      options: options({
        experimentalImportSupport: false,
        platform,
        unstable_transformProfile,
        customTransformOptions: { engine, reactCompiler: 'true' },
      }),
      isDefaultExpoTransformer: true,
      config: fullConfig(),
    });
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') return;
    expect(result.dependencies.map(({ name }) => name)).toContain('react/compiler-runtime');
    expect(result.result.code).toContain('exports.App = App');
    expect(result.result.code).not.toContain('type Props');
    expect(result.result.code).not.toContain('<View');

    const requireFromApp = createRequire(
      path.join(__dirname, '../../../../../../../apps/minimal-tester/package.json')
    );
    const React = requireFromApp('react');
    const { renderToStaticMarkup } = requireFromApp('react-dom/server');
    const dependencyMap = result.dependencies.map(({ name }) => name);
    const loaded: string[] = [];
    const load = (name: string) => {
      expect(dependencyMap).toContain(name);
      loaded.push(name);
      return name.startsWith('@babel/runtime/')
        ? requireFromBabelPresetExpo(name)
        : requireFromApp(name);
    };
    const module = { exports: {} as Record<string, any> };
    runInNewContext(result.result.code, {
      View: 'span',
      __d(factory: Function) {
        factory(
          globalThis,
          load,
          (name: string) => {
            const value = load(name);
            return value?.__esModule ? value.default : value;
          },
          load,
          module,
          module.exports,
          dependencyMap
        );
      },
    });
    expect(loaded).toContain('react/compiler-runtime');
    expect(renderToStaticMarkup(React.createElement(module.exports.App, { value: 'Ada' }))).toBe(
      '<span>Ada</span>'
    );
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
    { filename: 'app/index.tsx', routerRoot: 'app' },
    { filename: '../shared/app/index.tsx', routerRoot: '../shared/app' },
  ])('recognizes the router directory for $filename', ({ filename, routerRoot }) => {
    const result = transform(
      filename,
      'export async function loader() { return null; } export default function Route() { return null; }',
      { routerRoot }
    );
    expect(result.metadata.loaderReference).toBe(path.resolve(projectRoot, filename));
    expect(result.code).not.toMatch(/\bloader\b/);
  });

  it('computes EXPO_ROUTER_APP_ROOT relative to the app file, independently of cwd', () => {
    const result = transform(
      'src/entry.js',
      'export const root = process.env.EXPO_ROUTER_APP_ROOT;'
    );
    expect(result.code).toContain('"../app"');
  });
});
