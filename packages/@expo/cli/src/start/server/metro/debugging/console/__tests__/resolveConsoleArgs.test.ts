import chalk from 'chalk';
import { formatWithOptions, stripVTControlCharacters, type InspectOptions } from 'node:util';

import type { ConsoleSession } from '../ConsoleSession';
import { resolveConsoleArgsAsync } from '../resolveConsoleArgs';
import type { RemoteObject } from '../types';

interface RuntimeParams {
  functionDeclaration: string;
  objectId: string;
  expression: string;
}

const SERIALIZER_GLOBAL = '__EXPO_CONSOLE_SERIALIZER__';
const detectedChalkLevel = chalk.level;

beforeAll(() => {
  chalk.level = 0;
});

afterAll(() => {
  chalk.level = detectedChalkLevel;
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, SERIALIZER_GLOBAL);
});

function createSession(objects: Record<string, unknown> = {}) {
  const send = jest.fn(async (method: string, params: RuntimeParams) => {
    if (method === 'Runtime.evaluate') {
      // oxlint-disable-next-line no-new-func
      new Function(params.expression)();
      return { result: {} };
    }
    if (method === 'Runtime.callFunctionOn') {
      // oxlint-disable-next-line no-new-func
      const serialize = new Function(`return (${params.functionDeclaration})`)();
      return { result: { value: serialize.call(objects[params.objectId]) } };
    }
    return {};
  });
  return { send } as unknown as ConsoleSession & { send: typeof send };
}

const object = (objectId: string): RemoteObject => ({ type: 'object', objectId });

async function resolvePlainAsync(...params: Parameters<typeof resolveConsoleArgsAsync>) {
  const lines = await resolveConsoleArgsAsync(...params);
  return lines.map((line) => stripVTControlCharacters(line));
}

function formatLikeNode(options: InspectOptions, ...values: unknown[]) {
  return stripVTControlCharacters(
    formatWithOptions({ ...options, colors: chalk.level > 0 }, ...values)
  );
}

test('prints primitives as Node does', async () => {
  const args: RemoteObject[] = [
    { type: 'string', value: 'count' },
    { type: 'number', value: 42 },
    { type: 'object', subtype: 'null', value: null },
    { type: 'undefined' },
    { type: 'bigint', unserializableValue: '10n' },
  ];

  expect(await resolvePlainAsync(createSession(), args)).toEqual(['count 42 null undefined 10n']);
});

test('serializes an object in the app and releases it', async () => {
  const circular: Record<string, unknown> = { name: 'circular' };
  circular.self = circular;
  const session = createSession({
    '1': {
      map: new Map([['key', { nested: [1, 2] }]]),
      set: new Set(['a']),
      date: new Date(0),
      fn: function named() {},
      circular,
    },
  });

  expect(await resolvePlainAsync(session, [object('1')])).toEqual([
    [
      '{',
      "  map: Map(1) { 'key' => { nested: [Array] } },",
      "  set: Set(1) { 'a' },",
      '  date: 1970-01-01T00:00:00.000Z,',
      '  fn: [Function: named],',
      "  circular: <ref *1> { name: 'circular', self: [Circular *1] }",
      '}',
    ].join('\n'),
  ]);
  expect(session.send).toHaveBeenCalledWith('Runtime.releaseObject', { objectId: '1' });
});

test('falls back to the preview when the app does not answer', async () => {
  const session = createSession();
  session.send.mockRejectedValue(new Error('closed'));

  const arg: RemoteObject = {
    ...object('1'),
    preview: {
      type: 'object',
      overflow: true,
      properties: [
        { name: 'a', type: 'number', value: '1' },
        { name: 'b', type: 'string', value: 'two' },
      ],
    },
  };

  expect(await resolvePlainAsync(session, [arg])).toEqual(["{ a: 1, b: 'two', … }"]);
});

test('prints an error as its headline, followed by its stack', async () => {
  const stack =
    'Error: boom\n    at render (http://localhost:8081/index.bundle//&platform=ios:1:2)';
  const error: RemoteObject = {
    type: 'object',
    subtype: 'error',
    objectId: '1',
    description: stack,
  };

  expect(
    await resolvePlainAsync(createSession(), [{ type: 'string', value: 'Failed' }, error])
  ).toEqual(['Failed [Error: boom]', stack]);
});

test('applies format specifiers of the first argument', async () => {
  const args: RemoteObject[] = [
    { type: 'string', value: '%s is %d years' },
    { type: 'string', value: 'Bob' },
    { type: 'number', value: 42 },
  ];

  expect(await resolvePlainAsync(createSession(), args)).toEqual(['Bob is 42 years']);
});

test('applies a numeric format specifier when colors are enabled', async () => {
  const args: RemoteObject[] = [
    { type: 'string', value: '%d years' },
    { type: 'number', value: 42 },
  ];
  const level = chalk.level;
  chalk.level = 1;

  try {
    expect(await resolveConsoleArgsAsync(createSession(), args)).toEqual(['42 years']);
  } finally {
    chalk.level = level;
  }
});

class Foo {
  x = 1;
}
class Bar extends Foo {}
const readToStringTag = jest.fn(() => 'never read');
class Tagged {
  get [Symbol.toStringTag]() {
    return readToStringTag();
  }
}

function args(..._items: unknown[]) {
  // oxlint-disable-next-line prefer-rest-params -- the value under test is an arguments object
  return arguments;
}

const NODE_PARITY_CASES: [string, () => unknown][] = [
  ['a RegExp', () => /abc/g],
  ['a RegExp with a property', () => Object.assign(/abc/g, { extra: 1 })],
  ['a boxed number', () => new Number(1)],
  ['a boxed string', () => new String('ab')],
  ['a boxed string with a property', () => Object.assign(new String('ab'), { extra: 1 })],
  ['a boxed symbol and bigint', () => [Object(Symbol('s')), Object(10n)]],
  ['a typed array', () => new Uint8Array([1, 2, 3])],
  ['a 150-item typed array', () => new Float64Array(150)],
  ['an ArrayBuffer', () => new ArrayBuffer(4)],
  ['a DataView', () => new DataView(new ArrayBuffer(4), 1, 2)],
  ['a WeakMap and WeakSet', () => [new WeakMap(), new WeakSet()]],
  [
    'a getter and a setter',
    () => ({
      get g() {
        return 1;
      },
      set g(_value: number) {},
      set s(_value: number) {},
    }),
  ],
  ['a sparse array', () => Object.assign(new Array(3), { 0: 1, 2: 3 })],
  ['negative zero and non-finite numbers', () => ({ z: -0, n: NaN, i: -Infinity })],
  ['undefined, a symbol and a bigint', () => ({ u: undefined, s: Symbol('s'), b: 10n })],
  ['an invalid date', () => ({ d: new Date(NaN) })],
  ['a date with a property', () => Object.assign(new Date(0), { extra: 1 })],
  ['a class instance', () => new Foo()],
  ['a subclass instance', () => new Bar()],
  ['a class', () => [Foo, Bar, class {}]],
  ['a null-prototype object', () => Object.assign(Object.create(null), { a: 1 })],
  ['a toStringTag', () => Object.defineProperty({ a: 1 }, Symbol.toStringTag, { value: 'Tag' })],
  ['a symbol key', () => ({ a: 1, [Symbol('s')]: 2 })],
  ['an array with an extra property', () => Object.assign([1, 2], { extra: true })],
  ['an own __proto__ key', () => JSON.parse('{"__proto__": 1, "a": 2}')],
  ['a 150-item array', () => Array.from({ length: 150 }, (_, index) => index)],
  ['a 150-entry Map', () => new Map(Array.from({ length: 150 }, (_, index) => [index, index]))],
  ['a 150-item Set', () => new Set(Array.from({ length: 150 }, (_, index) => index))],
  [
    'a 150-key object',
    () => Object.fromEntries(Array.from({ length: 150 }, (_, index) => [`k${index}`, index])),
  ],
  [
    'a subclass of Map, Set and Array',
    () => [
      new (class MyMap extends Map<number, number> {})([[1, 2]]),
      new (class MySet extends Set<number> {})([1]),
      class MyArray extends Array {}.from([1, 2]),
    ],
  ],
  [
    'functions',
    () => ({
      named: function named() {},
      anonymous: [function () {}],
      async: async function load() {},
      generator: function* walk() {},
      withProperty: Object.assign(function tagged() {}, { extra: 1 }),
    }),
  ],
  ['an arguments object', () => args(1, 'two')],
  [
    'objects past the depth limit',
    () => ({ a: { b: { c: { d: 1 }, e: [1], f: [], g: {}, h: new Foo(), i: new Map([[1, 2]]) } } }),
  ],
  [
    'a circular reference',
    () => {
      const circular: Record<string, unknown> = { a: 1 };
      circular.self = circular;
      circular.list = [circular];
      return circular;
    },
  ],
  [
    'pending, fulfilled and rejected promises',
    () => {
      const rejected = Promise.reject(new Error('no'));
      rejected.catch(() => {});
      return [new Promise(() => {}), Promise.resolve({ a: 1 }), rejected].map(asHermesPromise);
    },
  ],
];

// Hermes's Promise keeps its state in `_y` and its value in `_z`.
function asHermesPromise(promise: Promise<unknown>, index: number) {
  const hermes = [
    { _y: 0, _z: null },
    { _y: 1, _z: { a: 1 } },
    { _y: 2, _z: 'no' },
  ][index]!;
  return Object.assign(promise, hermes);
}

test.each(NODE_PARITY_CASES)('prints %s as Node does', async (_name, create) => {
  const session = createSession({ '1': create() });

  expect(await resolvePlainAsync(session, [object('1')], 80)).toEqual([
    formatLikeNode({ breakLength: 80 }, expected(create())),
  ]);
});

// What Node prints for the promises, without the properties that stand in for Hermes's.
function expected(value: unknown): unknown {
  if (Array.isArray(value) && value[0] instanceof Promise) {
    const rejected = Promise.reject('no');
    rejected.catch(() => {});
    return [new Promise(() => {}), Promise.resolve({ a: 1 }), rejected];
  }
  return value;
}

test('prints a nested error as its headline, with its cause', async () => {
  const error = new TypeError('bad', { cause: new Error('root') });
  const session = createSession({ '1': { error } });

  expect(await resolvePlainAsync(session, [object('1')], 80)).toEqual([
    '{ error: [TypeError: bad] { [cause]: [Error: root] } }',
  ]);
});

test('sends one key of an object past the depth limit', async () => {
  const store = Object.fromEntries(
    Array.from({ length: 5000 }, (_, index) => [`entry${index}`, 1])
  );
  const create = () => ({ a: { b: { store, list: Object.keys(store), empty: {} } } });
  const session = createSession({ '1': create() });

  expect(await resolvePlainAsync(session, [object('1')], 80)).toEqual([
    formatLikeNode({ breakLength: 80 }, create()),
  ]);
  const serialized = (await session.send.mock.results.at(-2)!.value) as {
    result: { value: string };
  };
  expect(serialized.result.value.length).toBeLessThan(1000);
});

test('installs the serializer once for each JavaScript context of the app', async () => {
  const session = createSession({ '1': { a: 1 } });
  const installs = () =>
    session.send.mock.calls.filter(([method]) => method === 'Runtime.evaluate').length;

  await resolveConsoleArgsAsync(session, [object('1')]);
  await resolveConsoleArgsAsync(session, [object('1')]);
  expect(installs()).toBe(1);

  Reflect.deleteProperty(globalThis, SERIALIZER_GLOBAL);
  expect(await resolvePlainAsync(session, [object('1')])).toEqual(['{ a: 1 }']);
  expect(installs()).toBe(2);
});

test('does not read a toStringTag getter', async () => {
  const session = createSession({ '1': new Tagged() });

  expect(await resolvePlainAsync(session, [object('1')])).toEqual(['Tagged {}']);
  expect(readToStringTag).not.toHaveBeenCalled();
});

test('prints a getter without running it', async () => {
  const getter = jest.fn(() => 'computed');
  const session = createSession({
    '1': Object.defineProperty({}, 'g', { get: getter, enumerable: true }),
  });

  expect(await resolvePlainAsync(session, [object('1')])).toEqual(['{ g: [Getter] }']);
  expect(getter).not.toHaveBeenCalled();
});

test('applies %c, %j and %s as Node does', async () => {
  const session = createSession({ '1': { a: 1 }, '2': { a: { b: { c: 1 } } } });

  expect(
    await resolvePlainAsync(session, [
      { type: 'string', value: '%c styled %j %s' },
      { type: 'string', value: 'color: red' },
      object('1'),
      object('2'),
    ])
  ).toEqual([
    formatLikeNode({}, '%c styled %j %s', 'color: red', { a: 1 }, { a: { b: { c: 1 } } }),
  ]);
});
