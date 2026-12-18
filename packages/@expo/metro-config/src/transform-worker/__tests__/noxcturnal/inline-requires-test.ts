import * as babel from '@babel/core';
import { inlineRequiresPlugin, importExportPlugin } from '@expo/metro/metro-transform-plugins';
import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping';
import { runInNewContext } from 'node:vm';
import * as nox from 'noxcturnal';

import { importExportLiveBindingsPlugin } from '../../../transform-plugins/importExportLiveBindings';
import { transformFileFullyWithNoxcturnalSync } from '../../noxcturnal/noxcturnal-transformer';
import { createInlineRequiresPhases } from '../../noxcturnal/plugins/inline-requires';

const cases = [
  ['same declaration', "var r = require('./a'), x = r.x; use(x);"],
  [
    'another candidate declaration',
    "var r = require('a'); var s = require('b'), x = r.x; use(s, x);",
  ],
  ['all removed', "var a = require('a'), b = require('b'); use(a, b);"],
  ['unused', "var a = require('a');"],
  ['shorthand', "var a = require('a'); use({ a });"],
  ['shadowed require', "var a = require('a'); function f(require) { return a; }"],
  ['nested shadowed require', "var a = require('a'); function f(require) { return () => a; }"],
  ['member alias', "var a = require('a').x; use(a);"],
  ['computed member alias', "var a = require('a')['x']; use(a);"],
  ['dynamic member alias', "var a = require('a')[key]; use(a);"],
  ['destructuring', "var { x, y: z } = require('a'); use(x, z);"],
  ['string destructuring', "var { 'a-b': x } = require('a'); use(x);"],
  ['destructuring default boundary', "var { x = 2 } = require('a'); use(x);"],
  ['destructuring rest boundary', "var { x, ...rest } = require('a'); use(x, rest);"],
  ['reassignment', "var a = require('a'); a = 1; use(a);"],
  ['member assignment', "var a = require('a'); a.x = 1; use(a);"],
  ['mutated member alias', "var a = require('a'); a.x = 1; var x = require('a').x; use(x);"],
  ['mutated destructuring', "var a = require('a'); a.x = 1; var { x } = require('a'); use(x);"],
  ['resolve', "var a = require(require.resolve('a')); use(a);"],
  ['runtime helper boundary', "var a = require('@babel/runtime/helpers/a'); use(a);"],
  ['local require boundary', "function require() {} var a = require('a'); use(a);"],
  ['nested alias boundary', "function f() { var a = require('a'); return a; }"],
  ['export boundary', "var a = require('a'); export { a };"],
  ['repeated var boundary', "var a = require('a'); var a = require('b'); use(a);"],
  ['computed initializer reference', "var a = require('a'), b = require('b')[a]; use(b);"],
  ['receiver', "var fn = require('a').fn; fn();"],
  ['tag', "var fn = require('a').fn; fn`hello`;"],
  ['mixed export references', "var a = require('a'); use(a); export { a };"],
  ['chained member aliases', "var a = require('a'), b = a.x, c = b.y; use(c);"],
  ['plain chained aliases', "var a = require('a'), b = a, c = b; use(c);"],

  ['uninitialized redeclaration', "var a = require('a'); var a; use(a);"],
  ['block redeclaration', "var a = require('a'); { var a = 2; } use(a);"],
  ['reference before declaration', "use(a); var a = require('a');"],
  ['parenthesized call', "var a = (require('a')); use(a);"],
  ['parenthesized member', "var a = (require('a')).x; use(a);"],
  ['optional call boundary', "var a = require?.('a'); use(a);"],
  ['optional member boundary', "var a = require('a')?.x; use(a);"],
  ['member update', "var a = require('a'); a.x++; use(a);"],
  ['member delete', "var a = require('a'); delete a.x; use(a);"],
  ['destructuring assignment', "var a = require('a'); ({ x: a } = obj); use(a);"],
  ['for of assignment', "var a = require('a'); for (a of xs) use(a);"],
  ['unicode', "var café = require('a'); function f(require) { return { café }; }"],
  [
    'shadow rename collision',
    "var a = require('a'); function f(require, _require) { return [a, require, _require]; }",
  ],
  [
    'shadow in retained declaration',
    "var a = require('a'), f = function(require) { return a; }; use(f);",
  ],
  ['computed mutation', "var a = require('a'); a[key] = 1; var b = require('a')[key]; use(b);"],
  [
    'member assignment in closure',
    "var a = require('a'); function f() { a.x = 1; } var b = require('a').x; use(b);",
  ],
  ['numeric member boundary', "var a = require('a')[0]; use(a);"],
  ['ignored require', "var a = require('ignored'); use(a);"],
  ['jsx boundary', "var A = require('a'); use(<A />);"],
  ['computed string resolve boundary', "var a = require(require['resolve']('a')); use(a);"],
  ['computed identifier resolve', "var a = require(require[resolve]('a')); use(a);"],
  ['template require boundary', 'var a = require(`a`); use(a);'],
  ['parenthesized callee', "var a = (require)('a'); use(a);"],
  ['parenthesized dynamic member', "var a = require('a')[(key)]; use(a);"],
  ['two member aliases', "var a = require('a').x, b = a; use(b);"],
  ['self reference in member initializer', "var a = require('a')[a]; use(a);"],
  [
    'forward member reference in copied initializer',
    "var a = require('a')[b]; var b = require('b'); var c = a; use(c);",
  ],
  [
    'parenthesized member writes',
    "var a=require('a'); (a).x=1; var b=require('a').x; (a).x=2; use(b);",
  ],
  ['catch shadow', "var a=require('a'); try {} catch(a) {} function f(){return a;}"],
  ['destructured catch shadow', "var a=require('a'); try {} catch({a}) {} function f(){return a;}"],
] as const;

function canonical(code: string): string {
  return babel.transformSync(code, {
    parserOpts: { plugins: ['jsx'], attachComment: false },
    babelrc: false,
    configFile: false,
    compact: true,
    comments: false,
    plugins: [
      () => ({
        visitor: {
          EmptyStatement(path: babel.NodePath) {
            path.remove();
          },
          Directive(path: babel.NodePath) {
            path.remove();
          },
        },
      }),
    ],
  })!.code!;
}

it('matches Metro output across alias and boundary cases', () => {
  for (const [name, source] of cases) {
    const expected = babel.transformSync(source, {
      parserOpts: { plugins: ['jsx'] },
      babelrc: false,
      configFile: false,
      plugins: [[inlineRequiresPlugin, { ignoredRequires: ['ignored'] }]],
    })!.code!;
    const result = nox.transform(
      source,
      '/app/fixture.js',
      nox.defineNativePipeline({ phases: createInlineRequiresPhases(nox) }),
      { parser: 'jsx', pluginData: { input: { options: { nonInlinedRequires: ['ignored'] } } } }
    );
    if (result.status !== 'complete') throw new Error(result.reason);
    expect({ name, code: canonical(result.code) }).toEqual({ name, code: canonical(expected) });
  }
});

it('matches Babel load timing through ESM lowering in development and production', () => {
  for (const liveBindings of [true, false]) {
    for (const dev of [true, false]) {
      for (const [name, source, eagerLoads] of [
        ['named import', "import { value } from 'a'; export function read() { return value; }", 0],
        [
          'default import',
          "import value from 'a'; export function read() { return value.value; }",
          1,
        ],
        [
          'namespace import',
          "import * as ns from 'a'; export function read() { return ns.value; }",
          1,
        ],
        ['named re-export', "export { value } from 'a'; export function read() { return 7; }", 0],
        [
          'default re-export',
          "export { default as value } from 'a'; export function read() { return 7; }",
          1,
        ],
        ['namespace re-export', "export * as ns from 'a'; export function read() { return 7; }", 1],
        ['export all', "export * from 'a'; export function read() { return 7; }", 1],
        ['side-effect import', "import 'a'; export function read() { return 7; }", 1],
        [
          'CommonJS alias',
          "var a = require('a'); exports.read = function() { return a.value; };",
          0,
        ],
      ] as const) {
        const native = transformFileFullyWithNoxcturnalSync({
          source,
          filename: '/app/file.js',
          projectRoot: '/app',
          isDefaultExpoTransformer: true,
          options: {
            dev,
            inlinePlatform: false,
            customTransformOptions: { liveBindings: String(liveBindings) },
            experimentalImportSupport: true,
            inlineRequires: true,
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
        const reference = babel.transformSync(source, {
          babelrc: false,
          configFile: false,
          plugins: [
            liveBindings
              ? // TODO: Noxcturnal still wraps default and namespace imports with interop helpers, rather than `importAll`
                [importExportLiveBindingsPlugin, {}]
              : [importExportPlugin, { importDefault: '_importDefault', importAll: '_importAll' }],
            [inlineRequiresPlugin, { inlineableCalls: ['_importDefault', '_importAll'] }],
          ],
        })!.code!;
        const execute = (code: string, dependencies: string[] = []) => {
          let loads = 0;
          const module = { exports: {} as { read(): number } };
          const context = {
            module,
            exports: module.exports,
            _importDefault: () => {
              loads++;
              return { value: 7 };
            },
            _importAll: () => {
              loads++;
              return { value: 7 };
            },
            require: () => {
              loads++;
              return { value: 7 };
            },
            __d: (factory: (...args: unknown[]) => void) =>
              factory(
                context,
                context.require,
                context.require,
                context.require,
                module,
                module.exports,
                dependencies
              ),
          };
          runInNewContext(code, context);
          const before = loads;
          const value = module.exports.read();
          return { before, value, after: loads };
        };
        const expected = execute(reference);
        if (liveBindings) expect(expected.before).toBe(eagerLoads);
        expect(expected.value).toBe(7);
        const actual = execute(
          native.result.code,
          native.dependencies.map((dependency) => dependency.name)
        );
        expect({ name, dev, liveBindings, ...actual }).toEqual({
          name,
          dev,
          liveBindings,
          ...expected,
        });
      }
    }
  }
});

it('maps an inlined require back to its initializer after removing its declaration', () => {
  const source = 'var r = require("./a"), x = r.x;\nmodule.exports = function() { return x; };';
  const result = nox.transform(
    source,
    '/app/fixture.js',
    nox.defineNativePipeline({ phases: createInlineRequiresPhases(nox) }),
    { pluginData: { input: { options: {} } } }
  );
  if (result.status !== 'complete') throw new Error(result.reason);
  expect(result.code).not.toContain('expo-require-');
  const offset = result.code.indexOf('require(');
  expect(offset).toBeGreaterThanOrEqual(0);
  const prefix = result.code.slice(0, offset).split('\n');
  const map = new TraceMap({ version: 3, sources: ['/app/fixture.js'], ...result.map });
  expect(
    originalPositionFor(map, { line: prefix.length, column: prefix.at(-1)!.length })
  ).toMatchObject({ line: 1, column: 8 });
});

it('preserves copied and retained comments with native declarator ownership', () => {
  for (const [source, expected] of [
    ["var a = require('a') /* c1 */, /*#__PURE__*/ b = keep(); use(a, b);", ['#__PURE__']],
    ["var a = /* inner */ require('a'); use(a);", ['inner']],
    ["var a = /*#__PURE__*/require('a'); use(a, a);", ['#__PURE__', '#__PURE__']],
    ["var keep = 1, /* lead b */ a = require('a') /* after a */, c = 2; use(a);", []],
    [
      "var a = require('a'), /* before b */ b = /*#__PURE__*/keep(); use(a, b);",
      ['before b', '#__PURE__'],
    ],
  ] as const) {
    const result = nox.transform(
      source,
      '/app/fixture.js',
      nox.defineNativePipeline({ phases: createInlineRequiresPhases(nox) }),
      { pluginData: { input: { options: {} } } }
    );
    if (result.status !== 'complete') throw new Error(result.reason);
    const comments = babel
      .parseSync(result.code, { babelrc: false, configFile: false })!
      .comments!.map((comment) => comment.value.trim());
    expect(comments).toEqual(expected);
  }
});

it('keeps the runtime require reachable through multiple shadowing scopes', () => {
  const source =
    "var a = require('a'); function f(require) { function g(require) { return a.value + a.value + require; } return g(1) + require; } result = f(2);";
  const transformed = nox.transform(
    source,
    '/app/fixture.js',
    nox.defineNativePipeline({ phases: createInlineRequiresPhases(nox) }),
    { pluginData: { input: { options: {} } } }
  );
  if (transformed.status !== 'complete') throw new Error(transformed.reason);
  const context = { result: 0, require: () => ({ value: 7 }) };
  runInNewContext(transformed.code, context);
  expect(context.result).toBe(17);
});

it.each([
  ["var {x,y:z}=require('a');use(x,z);"],
  ["var {'1':x,'':empty,café}=require('a');use(x,empty,café);"],
  ["var {x:a,y:a}=require('a');use(a);"],
  ["var {x}=require('a').value;use(x);"],
  ["var {x}=require('a');var x;use(x);"],
  ["var {x}=require('a');try{}catch(x){}use(x);"],
  ["var a=require('a');(a).x=1;var {x,y}=require('a');use(x,y);"],
  ["var {'a-b':x,default:y,__proto__:p}=require('a');use(x,y,p);"],
  ["var {x,y}=require('a');use(y,x,y);"],
  ["var {x}=require(require.resolve('a'));use(x);"],
  ["var {x}=require('a'),y=x;use(y);"],
  ["var {x}=require('a');function f(require){return {x};}"],
  ["var {x}=require('a');"],
  ["var {x}=require('ignored');use(x);"],
  ["var {x}=require('@babel/runtime/helpers/a');use(x);"],
  ["function require(){}var {x}=require('a');use(x);"],
  ["function f(){var {x}=require('a');return x;}"],
  ["var {x,y}=require('a');x=2;use(y);"],
  ["var {x,y}=require('a');use(x);export {y};"],
  ["var {x,A}=require('a');use(x,<A/>);"],
  ["var a=require('a');a.x=1;var {x,y}=require('a');use(x,y);"],
  ["var {x=1}=require('a');use(x);"],
  ["var {x,...rest}=require('a');use(x,rest);"],
  ["var {[key]:x}=require('a');use(x);"],
  ["var {'x':{y}}=require('a');use(y);"],
  ["var {1:x}=require('a');use(x);"],
  ["var {}=require('a');"],
  ["var [x]=require('a');use(x);"],
])('matches Metro 0.88 destructuring eligibility and atomic inlining: %s', (source) => {
  const expected = babel.transformSync(source, {
    parserOpts: { plugins: ['jsx'] },
    babelrc: false,
    configFile: false,
    plugins: [[inlineRequiresPlugin, { ignoredRequires: ['ignored'] }]],
  })!.code!;
  const actual = nox.transform(
    source,
    '/app/destructuring.js',
    nox.defineNativePipeline({ phases: createInlineRequiresPhases(nox) }),
    { parser: 'jsx', pluginData: { input: { options: { nonInlinedRequires: ['ignored'] } } } }
  );
  if (actual.status !== 'complete') throw new Error(actual.reason);
  expect(canonical(actual.code)).toBe(canonical(expected));
});
