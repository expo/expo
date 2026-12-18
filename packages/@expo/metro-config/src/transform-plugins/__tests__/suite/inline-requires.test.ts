import { inlineRequiresPlugin } from '@expo/metro/metro-transform-plugins';

import { importExportLiveBindingsPlugin } from '../../index';
import { makeEval } from './utils';

const options = {
  plugins: [importExportLiveBindingsPlugin, inlineRequiresPlugin],
  importAll: '_$$_IMPORT_ALL',
  inlineableCalls: ['_$$_IMPORT_ALL'],
};
const exec = makeEval(options);

it('defers evaluation of default imports until they are used', () => {
  const mod = exec({
    esm: 'export default "esm";',
    cjs: 'module.exports = "cjs";',
    entry: `
      import esm from "esm";
      import cjs from "cjs";
      export const read = () => [esm, cjs];
    `,
  });
  expect(mod.requests).toEqual([]);
  expect(mod.exports.read()).toEqual(['esm', 'cjs']);
});

it('defers evaluation of namespace imports until they are used', () => {
  const mod = exec({
    esm: 'export const value = "esm";',
    cjs: 'exports.value = "cjs";',
    entry: `
      import * as esm from "esm";
      import * as cjs from "cjs";
      export const read = () => [esm.value, cjs.value, cjs.default.value];
    `,
  });
  expect(mod.requests).toEqual([]);
  expect(mod.exports.read()).toEqual(['esm', 'cjs', 'cjs']);
});

it('defers evaluation of default and namespace re-exports until they are read', () => {
  const mod = exec({
    esm: 'export default "esm";',
    ns: 'export const value = "ns";',
    entry: `
      export { default } from "esm";
      export * as ns from "ns";
    `,
  });
  expect(mod.requests).toEqual([]);
  expect(mod.exports.default).toBe('esm');
  expect(mod.exports.ns.value).toBe('ns');
});
