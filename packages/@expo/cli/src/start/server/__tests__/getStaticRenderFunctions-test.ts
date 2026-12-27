import { evalModule } from '@expo/require-utils';
import path from 'node:path';

import { evalMetroNoHandling } from '../getStaticRenderFunctions';

jest.mock('@expo/require-utils', () => ({
  evalModule: jest.fn((src: string) => {
    const module = { exports: {} };
    new Function('module', 'exports', src)(module, module.exports);
    return module.exports;
  }),
}));
jest.mock('../serverLogLikeMetro', () => ({
  augmentLogs: jest.fn(),
}));

const flatMap = {
  version: 3,
  sources: ['/app/a.ts', '/app/b.ts'],
  names: [],
  mappings: 'AAAA;ACAA',
};

function evaluatedSourceMap(): unknown {
  const options = jest.mocked(evalModule).mock.calls.at(-1)?.[2];
  return options?.sourceMap == null ? options?.sourceMap : JSON.parse(options.sourceMap);
}

beforeEach(() => {
  jest.mocked(evalModule).mockClear();
});

test('flattens an index source map before evaluating the bundle', () => {
  const indexMap = {
    version: 3,
    sections: [
      {
        offset: { line: 0, column: 0 },
        map: { version: 3, sources: ['/app/a.ts'], names: [], mappings: 'AAAA' },
      },
      {
        offset: { line: 1, column: 0 },
        map: { version: 3, sources: ['/app/b.ts'], names: [], mappings: 'AAAA' },
      },
    ],
  };
  evalMetroNoHandling('/app', '1;\n2;', '/app/bundle.js', JSON.stringify(indexMap));
  expect(evaluatedSourceMap()).toMatchObject(flatMap);
});

test('passes a flat source map through unchanged', () => {
  evalMetroNoHandling('/app', '1;\n2;', '/app/flat.js', JSON.stringify(flatMap));
  expect(evaluatedSourceMap()).toEqual(flatMap);
});

test('evaluates without a source map', () => {
  evalMetroNoHandling('/app', '1;', '/app/no-map.js');
  expect(evaluatedSourceMap()).toBeUndefined();
});

test('resolves external modules from the project root before the bundle directory', () => {
  evalMetroNoHandling('/app', '1;', '/elsewhere/node_modules/pkg/bundle.js');
  const options = jest.mocked(evalModule).mock.calls.at(-1)?.[2];
  expect(options?.paths?.[0]).toBe(path.join('/app', 'node_modules'));
});

const counterBundle = 'let count = 0;\nmodule.exports = { next: () => ++count }; // end';

test('compiles an unchanged bundle once and runs it with fresh state for each call', () => {
  const first = evalMetroNoHandling('/app', counterBundle, '/app/counter.js');
  expect([first.next(), first.next()]).toEqual([1, 2]);
  const second = evalMetroNoHandling('/app', counterBundle, '/app/counter.js');
  expect(second.next()).toBe(1);
  expect(first.next()).toBe(3);
  expect(evalModule).toHaveBeenCalledTimes(1);
});

test('compiles a changed bundle again', () => {
  evalMetroNoHandling('/app', 'module.exports = { version: 1 };', '/app/version.js');
  expect(
    evalMetroNoHandling('/app', 'module.exports = { version: 2 };', '/app/version.js')
  ).toEqual({ version: 2 });
  expect(evalModule).toHaveBeenCalledTimes(2);
});

test('does not retain bundles while exporting', () => {
  for (let i = 0; i < 2; i++) {
    evalMetroNoHandling('/app', counterBundle, '/app/export.js', undefined, true);
  }
  expect(evalModule).toHaveBeenCalledTimes(2);
  expect(evalModule).toHaveBeenLastCalledWith(counterBundle, '/app/export.js', expect.anything());
});
