import Module, { findSourceMap } from 'node:module';
import { pathToFileURL } from 'node:url';
import * as path from 'path';

import { evalModule } from '../load';

jest.unmock('fs');
jest.unmock('os');

const basepath = path.join(__dirname, 'fixtures');

describe('evalModule', () => {
  const actualNodeVersion = process.versions.node;

  afterEach(() => {
    Object.defineProperty(process.versions, 'node', {
      value: actualNodeVersion,
    });
    jest.dontMock('node:module');
    jest.dontMock('typescript');
  });

  it('accepts .js code and turns it to CommonJS with default imports', () => {
    const mod = evalModule(
      `
      import mjs from './example.js';
      const cjs = require('./example.js');
      export default {
        mjs,
        cjs,
      }
    `,
      path.join(basepath, 'eval.js')
    );

    expect(mod).toEqual({
      __esModule: true,
      default: {
        mjs: { test: 'test' },
        cjs: { test: 'test' },
      },
    });
  });

  it('rejects uncached native ESM before it can enter the module registry', () => {
    expect(() =>
      evalModule('export default 1', path.join(basepath, 'native.mjs'), { cache: false })
    ).toThrow('CommonJS');
  });

  it.each(['none', 'separate', 'data', 'DATA'])(
    'keeps uncached source and map payloads out of native compilation (%s)',
    (kind) => {
      const filename = path.join(basepath, `uncached ${kind}.bundle`);
      const map = JSON.stringify({
        version: 3,
        sources: ['original.ts'],
        names: [],
        mappings: 'AAUA',
      });
      const data = Buffer.from(map).toString('base64');
      const code =
        'module.exports = module;' +
        (kind === 'data' || kind === 'DATA'
          ? `\n//# sourceMappingURL=${kind}:application/json;base64,${data}\n//# debugId=test`
          : '');
      const enabled = process.sourceMapsEnabled;
      const compile = jest.spyOn(Module.prototype, '_compile');
      try {
        process.setSourceMapsEnabled(true);
        const mod = evalModule(code, filename, {
          cache: false,
          sourceMap: kind === 'separate' ? map : undefined,
        });
        const input = compile.mock.calls[0]?.[0];
        expect(input).toBeDefined();
        expect(input).not.toContain('module.exports');
        expect(input).not.toContain(data);
        if (kind !== 'none') {
          expect(findSourceMap(mod.filename)?.findEntry(0, 0)).toMatchObject({ originalLine: 10 });
        }
      } finally {
        compile.mockRestore();
        process.setSourceMapsEnabled(enabled);
      }
    }
  );

  it.each([
    ['after code', ' //# sourceMappingURL=MAP', true],
    ['before a comment', '\n//# sourceMappingURL=MAP\n// footer', true],
    ['before code', '\n//# sourceMappingURL=MAP\nvoid 0;', false],
    ['after whitespace', '\n//@ sourceMappingURL= \tMAP  ', true],
    ['inside a template', '\nconst text = `\n//# sourceMappingURL=MAP`;', false],
    ['with extra whitespace', '\n//#  sourceMappingURL=MAP', false],
  ] as const)('handles a map directive %s', (name, suffix, expected) => {
    const filename = path.join(basepath, `${name}.bundle`);
    const map = Buffer.from('{"version":3,"sources":["a.ts"],"names":[],"mappings":"AAAA"}');
    const enabled = process.sourceMapsEnabled;
    try {
      process.setSourceMapsEnabled(true);
      const code =
        'module.exports = module;' +
        suffix.replace('MAP', `data:application/json;base64,${map.toString('base64')}`);
      const mod = evalModule(code, filename, { cache: false });
      expect(!!findSourceMap(mod.filename)).toBe(expected);
    } finally {
      process.setSourceMapsEnabled(enabled);
    }
  });

  it('preserves template text when overriding a cached module source map', () => {
    const filename = path.join(basepath, 'cached.bundle');
    const text = '\n//# sourceMappingURL=example.map\n';
    const mod = evalModule(
      `module.exports = { module, text: \`${text}\` };\n//# sourceMappingURL=old.map`,
      filename,
      {
        sourceMap: '{"version":3,"sources":["a.ts"],"names":[],"mappings":"AAAA"}',
      }
    );
    try {
      expect(mod.text).toBe(text);
      expect(findSourceMap(filename)).toBeDefined();
    } finally {
      delete require.cache[filename];
    }
  });

  it('registers a supplied map under the sourceURL alias', () => {
    const alias = pathToFileURL(path.join(basepath, 'alias.js')).href;
    const mod = evalModule(
      `module.exports = module;\n//# sourceURL=${alias}`,
      path.join(basepath, 'alias.bundle'),
      {
        cache: false,
        sourceMap: '{"version":3,"sources":["a.ts"],"names":[],"mappings":"AAAA"}',
      }
    );
    const map = findSourceMap(mod.filename);
    expect(map).toBeDefined();
    expect(findSourceMap(alias)).toBe(map);
  });

  it('releases the source line after annotating an uncached syntax error', () => {
    const code = '/* bundle source */ let = ;';
    try {
      evalModule(code, path.join(basepath, 'invalid.bundle'), { cache: false });
    } catch (error) {
      const input = RegExp.input;
      expect(error).toMatchObject({ name: 'SyntaxError' });
      expect(input).not.toContain(code);
      return;
    }
    throw new Error('Expected a syntax error');
  });

  it('keeps a cached dependency from retaining the uncached module that loaded it', () => {
    const filename = path.join(basepath, 'loader.bundle');
    const load = evalModule(
      `module.exports = () => {
        const id = require.resolve('./example.js');
        const previous = require.cache[id];
        delete require.cache[id];
        try {
          require(id);
          return { mod: module, child: require.cache[id] };
        } finally {
          if (previous) require.cache[id] = previous;
          else delete require.cache[id];
        }
      };`,
      filename,
      { cache: false }
    );
    const { mod, child } = load();
    expect(mod.children).toContain(child);
    expect(child.parent?.filename).toBe(filename);
    expect(child.parent?.loaded).toBe(true);
    expect(child.parent).not.toBe(mod);
  });

  it('accepts .js code and turns it to CommonJS with named imports', () => {
    const mod = evalModule(
      `
      import { test } from './example.js';
      export default test
    `,
      path.join(basepath, 'eval.js')
    );

    expect(mod).toEqual({
      __esModule: true,
      default: 'test',
    });
  });

  it('preserves JavaScript default imports of marked CommonJS exports objects', () => {
    const mod = evalModule(
      `
      import plugin from './esmodule-plugin.js';
      const helpers = require('./example.js');
      module.exports = plugin.default({ name: plugin.pluginName, value: helpers.test });
      `,
      path.join(basepath, 'eval.js')
    );

    expect(mod).toEqual({ name: 'test', value: 'test', pluginRan: true });
  });

  it.each(['available', 'missing', 'without transpilation'])(
    'supports mixed imports and require when TypeScript is %s',
    (typescript) => {
      jest.isolateModules(() => {
        const actualNodeModule = jest.requireActual('node:module');
        const stripTypeScriptTypes = jest.fn((code: string) => code.replace(': Config', ''));
        jest.doMock('node:module', () => ({ ...actualNodeModule, stripTypeScriptTypes }));
        if (typescript === 'missing') {
          jest.doMock('typescript', () => {
            throw Object.assign(new Error("Cannot find module 'typescript'"), {
              code: 'MODULE_NOT_FOUND',
            });
          });
        } else if (typescript === 'without transpilation') {
          jest.doMock('typescript', () => ({ version: '7.0.0' }));
        }

        const { evalModule } = require('../load') as typeof import('../load');
        const mod = evalModule(
          `
          import withPlugin from './esmodule-plugin.js';
          import plain from './example.js';
          const { basename } = require('node:path');
          const config: Config = { name: basename('/test'), value: plain.test };
          module.exports = withPlugin(config);
          `,
          path.join(basepath, 'eval.ts')
        );

        expect(mod).toEqual({ name: 'test', value: 'test', pluginRan: true });
        expect(stripTypeScriptTypes).toHaveBeenCalledTimes(typescript === 'available' ? 0 : 1);
      });
    }
  );

  it('accepts .ts code and turns it to CommonJS with default imports', () => {
    const mod = evalModule(
      `
      import mjs from './example.js';
      const cjs = require('./example.js');
      export default {
        mjs,
        cjs,
      } as any
    `,
      path.join(basepath, 'eval.ts')
    );

    expect(mod.__esModule).toBe(true);
    expect(mod).toMatchObject({
      default: {
        mjs: { test: 'test' },
        cjs: { test: 'test' },
      },
    });
  });

  it('accepts .ts code and turns it to CommonJS with named imports', () => {
    const mod = evalModule(
      `
      import { test } from './example.js';
      export default (test as any)
    `,
      path.join(basepath, 'eval.ts')
    );

    expect(mod.__esModule).toBe(true);
    expect(mod).toMatchObject({ default: 'test' });
  });

  it('evaluates .js using import.meta as ESM instead of CommonJS', () => {
    const mod = evalModule(
      `
      export const dir = import.meta.dirname;
      export default dir;
    `,
      path.join(basepath, 'eval.js')
    );

    expect(mod.dir).toBe(basepath);
    expect(mod.default).toBe(basepath);
  });

  it('evaluates .ts using import.meta as ESM instead of CommonJS', () => {
    const mod = evalModule(
      `
      const dir: string = import.meta.dirname;
      export default dir;
    `,
      path.join(basepath, 'eval.ts')
    );

    expect(mod.default).toBe(basepath);
  });

  it('does not treat import.meta inside a string literal as ESM', () => {
    const mod = evalModule(
      `module.exports = 'import.meta.dirname';`,
      path.join(basepath, 'eval.js')
    );

    expect(mod).toBe('import.meta.dirname');
  });

  it('rethrows a non-Error thrown value without crashing the annotator', () => {
    let caught: any;
    try {
      evalModule(`throw { code: 'CUSTOM_THROW' };`, path.join(basepath, 'eval.js'));
    } catch (error) {
      caught = error;
    }

    expect(caught).toEqual({ code: 'CUSTOM_THROW' });
  });

  it('uses Node TypeScript stripping defaults on Node 26', () => {
    jest.isolateModules(() => {
      Object.defineProperty(process.versions, 'node', {
        value: '26.0.0',
      });
      const actualNodeModule = jest.requireActual('node:module');
      const stripTypeScriptTypes = jest.fn((code: string) => code.replace(' as string', ''));
      const moduleNotFoundError = new Error(
        "Cannot find module 'typescript'"
      ) as NodeJS.ErrnoException;
      moduleNotFoundError.code = 'MODULE_NOT_FOUND';

      jest.doMock('node:module', () => ({
        ...actualNodeModule,
        stripTypeScriptTypes,
      }));
      jest.doMock('typescript', () => {
        throw moduleNotFoundError;
      });

      const { evalModule } = require('../load') as typeof import('../load');
      const mod = evalModule(
        `module.exports = { value: 'test' as string };`,
        path.join(basepath, 'eval.ts')
      );

      expect(mod).toEqual({ value: 'test' });
      expect(stripTypeScriptTypes).toHaveBeenCalledTimes(1);
      expect(stripTypeScriptTypes).toHaveBeenCalledWith(expect.any(String));
    });
  });
});
