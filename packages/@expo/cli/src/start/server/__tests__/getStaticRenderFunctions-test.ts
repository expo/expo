import { evalModule } from '@expo/require-utils';
import path from 'node:path';

import { evalMetroNoHandling } from '../getStaticRenderFunctions';

jest.mock('@expo/require-utils', () => ({
  evalModule: jest.fn(() => ({})),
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
  evalMetroNoHandling('/app', 'a;\nb;', '/app/bundle.js', JSON.stringify(indexMap));
  expect(evaluatedSourceMap()).toMatchObject(flatMap);
});

test('passes a flat source map through unchanged', () => {
  evalMetroNoHandling('/app', 'a;\nb;', '/app/bundle.js', JSON.stringify(flatMap));
  expect(evaluatedSourceMap()).toEqual(flatMap);
});

test('evaluates without a source map', () => {
  evalMetroNoHandling('/app', 'a;', '/app/bundle.js');
  expect(evaluatedSourceMap()).toBeUndefined();
});

test('resolves external modules from the project root before the bundle directory', () => {
  evalMetroNoHandling('/app', 'a;', '/elsewhere/node_modules/pkg/bundle.js');
  const options = jest.mocked(evalModule).mock.calls.at(-1)?.[2];
  expect(options?.paths?.[0]).toBe(path.join('/app', 'node_modules'));
});

test.each([false, true])('restores Metro globals after evaluation (throws: %s)', (throws) => {
  const globals = globalThis as Record<string, unknown>;
  const shared = jest.fn();
  const clear = jest.fn();
  globals.test__c = shared;
  jest.mocked(evalModule).mockImplementationOnce(() => {
    globals.test__c = clear;
    globals.test__registerSegment = () => {};
    if (throws) throw new Error('bundle failed');
    return {};
  });
  try {
    const evaluate = () => evalMetroNoHandling('/app', '', '/app/bundle.js', undefined, 'test');
    if (throws) expect(evaluate).toThrow('bundle failed');
    else evaluate();
    expect(globals.test__c).toBe(shared);
    expect(globals.test__registerSegment).toBeUndefined();
    expect(clear).not.toHaveBeenCalled();
  } finally {
    delete globals.test__c;
    delete globals.test__registerSegment;
  }
});
