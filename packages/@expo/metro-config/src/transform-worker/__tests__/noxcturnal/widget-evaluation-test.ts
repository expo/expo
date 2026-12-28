import { runInNewContext } from 'node:vm';
import * as nox from 'noxcturnal';

import { transformFileFullyWithNoxcturnalSync } from '../../noxcturnal/noxcturnal-transformer';

const jsxRuntime = require('../../../../../../expo-widgets/bundle/jsx-runtime-stub');
const ReactNative = require('../../../../../../expo-widgets/bundle/react-native-stub');
const React = require('../../../../../../expo-widgets/bundle/react-stub');
import {
  createExpoWidgetsPlugin,
  createExpoWidgetPreparationPlugin,
} from '../../noxcturnal/plugins/expo-widgets';

function serialize(
  source: string,
  development = false,
  injection: 'import' | 'require' = 'import'
): string {
  const result = nox.transform(
    source,
    'widget.jsx',
    nox.defineNativePipeline({
      phases: [
        {
          name: 'jsx',
          native: {
            jsx: development ? 'automatic-development' : 'automatic',
            injectedDependencies: injection,
          },
        },
        { name: 'prepare', plugins: [createExpoWidgetPreparationPlugin(nox)] },
        { name: 'widget', plugins: [createExpoWidgetsPlugin(nox)] },
      ],
    }),
    { parser: 'jsx' }
  );
  if (result.status !== 'complete') throw new Error(result.reason);
  const template = /`((?:\\.|[^`])*)`/.exec(result.code)?.[0];
  if (!template) throw new Error('Missing serialized widget');
  return runInNewContext(template);
}

function evaluate(source: string, props: unknown = {}, development = false) {
  const globals = { ...ReactNative, ...React, ...jsxRuntime, React };
  return runInNewContext(`(${serialize(source, development)})`, globals)(props);
}

it.each([false, true])(
  'executes serialized JSX in widget runtime globals (development=%s)',
  (dev) => {
    const node = evaluate(
      'function Greeting({ name }) { "widget"; return <label>{name}</label>; }',
      { name: 'Ada' },
      dev
    );
    expect(node).toEqual({ type: 'label', key: null, props: { children: 'Ada' } });
  }
);

it('executes jsxs and fragment runtime references in a fresh widget context', () => {
  const node = evaluate('function Greeting() { "widget"; return <><label /><label /></>; }');
  expect(node.type).toBe(React.Fragment);
  expect(node.props.children).toHaveLength(2);
});

it('preserves authored references and parameter shadowing without JSX', () => {
  expect(
    evaluate(
      'function Greeting({ _jsx, _reactJsxRuntime }) { "widget"; return [_jsx, _reactJsxRuntime]; }',
      { _jsx: 'authored jsx', _reactJsxRuntime: 'authored runtime' }
    )
  ).toEqual(['authored jsx', 'authored runtime']);
});

it.each([
  'const _jsx = 1; function Greeting() { "widget"; return <label />; }',
  'function Greeting({ _jsx }) { "widget"; return <label>{_jsx}</label>; }',
])('executes serialized JSX when an authored binding reserves the helper name: %s', (source) => {
  const node = evaluate(source, { _jsx: 'authored' });
  expect(node.type).toBe('label');
});

it.each([false, true])(
  'normalizes require-injected runtime bindings (development=%s)',
  (development) => {
    const source = 'function Greeting() { "widget"; return <><label /><label /></>; }';
    const code = serialize(source, development, 'require');
    const node = runInNewContext(`(${code})`, { ...React, ...jsxRuntime, React })();
    expect(node.props.children).toHaveLength(2);
  }
);

it('normalizes authored runtime import aliases only inside widget callables', () => {
  const source = `import { jsx as render } from 'react/jsx-runtime';
    export const outside = () => render('outside', {});
    function Greeting() { 'widget'; return render('label', {children: 'Ada'}); }`;
  const node = evaluate(source);
  expect(node).toEqual({ type: 'label', key: null, props: { children: 'Ada' } });
});

it('preserves a shadowed authored runtime alias and globalThis parameter', () => {
  const source = `import { jsx as render } from 'react/jsx-runtime';
    function Greeting({ render, globalThis }) { 'widget'; return [render(), globalThis]; }`;
  expect(evaluate(source, { render: () => 'authored', globalThis: 'local' })).toEqual([
    'authored',
    'local',
  ]);
});

it('leaves unrelated runtime uses and authored namespace receivers intact', () => {
  const source = `import * as runtime from 'react/jsx-runtime';
    const outside = runtime.jsx('outside', {});
    function Greeting() { 'widget'; return runtime['jsx']('label', {}); }
    function unrelated(runtime) { return runtime.jsx('authored', {}); }`;
  const result = nox.transform(
    source,
    'widget.js',
    nox.defineNativePipeline({
      phases: [{ name: 'prepare', plugins: [createExpoWidgetPreparationPlugin(nox)] }],
    })
  );
  if (result.status !== 'complete') throw new Error(result.reason);
  expect(result.code).toContain("const outside = runtime.jsx('outside', {})");
  expect(result.code).toContain("return runtime.jsx('authored', {})");
  expect(result.code).toContain("return _jsx('label', {})");
});

it.each([
  [
    'get',
    `const holder = { get view() { 'widget'; return <label />; } };
    globalThis.read = () => holder.view;`,
  ],
  [
    'set',
    `const holder = { set view(value) { 'widget'; globalThis.result = <label>{value}</label>; } };
    globalThis.read = () => { holder.view = 'Ada'; return globalThis.result; };`,
  ],
])(
  'keeps ordinary %s accessors executable when they contain a widget directive',
  (_kind, source) => {
    const result = nox.transform(
      source,
      'accessor.jsx',
      nox.defineNativePipeline({
        phases: [
          { name: 'jsx', native: { jsx: 'automatic', injectedDependencies: 'require' } },
          { name: 'prepare', plugins: [createExpoWidgetPreparationPlugin(nox)] },
          { name: 'widget', plugins: [createExpoWidgetsPlugin(nox)] },
        ],
      }),
      { parser: 'jsx' }
    );
    if (result.status !== 'complete') throw new Error(result.reason);
    const context: Record<string, any> = { require: () => jsxRuntime };
    runInNewContext(result.code, context);
    expect(context.read().type).toBe('label');
  }
);

it.each(['h', '__proto__'])('preserves shorthand property keys for runtime alias %s', (alias) => {
  const result = evaluate(`import {jsx as ${alias}} from 'react/jsx-runtime';
    function Widget() { 'widget'; return {${alias}}; }`);
  expect(Object.keys(result)).toEqual([alias]);
  expect(Object.hasOwn(result, alias)).toBe(true);
  expect(result[alias]).toBe(jsxRuntime.jsx);
});

it.each([
  `import * as runtime from 'react/jsx-runtime'; function Widget() { 'widget'; return runtime.toString(); }`,
  `import {toString as helper} from 'react/jsx-runtime'; function Widget() { 'widget'; return helper(); }`,
])('leaves unsupported runtime property names unchanged: %s', (source) => {
  const result = nox.transform(
    source,
    'widget.js',
    nox.defineNativePipeline({
      phases: [{ name: 'prepare', plugins: [createExpoWidgetPreparationPlugin(nox)] }],
    })
  );
  if (result.status !== 'complete') throw new Error(result.reason);
  expect(result.code).toContain(source);
});

it.each([
  'runtime = {jsx: () => 99};',
  'runtime.jsx = () => 99;',
  'runtime["jsx"] = () => 99;',
  'delete runtime.jsx;',
])('rejects mutated runtime namespaces instead of normalizing them: %s', (mutation) => {
  expect(() =>
    serialize(`let runtime = require('react/jsx-runtime'); ${mutation}
    function Widget() { 'widget'; return runtime.jsx('label', {}); }`)
  ).toThrow('Widget runtime binding "runtime" is reassigned or mutated');
});

it('prepares compact widget JSX through the full Metro pipeline', () => {
  const result = transformFileFullyWithNoxcturnalSync({
    source: `const _jsx = 1; export function Greeting() { 'widget'; return <label />; }`,
    filename: '/app/src/widget.jsx',
    projectRoot: '/app',
    isDefaultExpoTransformer: true,
    options: {
      dev: false,
      experimentalImportSupport: true,
      inlineRequires: false,
      inlinePlatform: false,
      minify: false,
      platform: 'ios',
      type: 'module',
      unstable_transformProfile: 'hermes-stable',
      customTransformOptions: { engine: 'hermes' },
    },
    config: {
      allowOptionalDependencies: false,
      asyncRequireModulePath: 'metro-runtime',
      globalPrefix: '',
      unstable_compactOutput: false,
    },
  });
  if (result.status !== 'complete') throw new Error(result.reason);
  const module = { exports: {} as Record<string, unknown> };
  runInNewContext(result.result.code, {
    __d(factory: Function) {
      factory(
        globalThis,
        () => jsxRuntime,
        () => jsxRuntime,
        () => jsxRuntime,
        module,
        module.exports,
        result.dependencies.map(({ name }) => name)
      );
    },
  });
  expect(typeof module.exports.Greeting).toBe('string');
  const render = runInNewContext(`(${module.exports.Greeting})`, {
    ...React,
    ...jsxRuntime,
    React,
  });
  expect(render().type).toBe('label');
});
