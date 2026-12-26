import type {
  ExportedAvailability,
  ExportedEvent,
  ExportedFunction,
  ExportedJSClass,
  ExportedProperty,
  ExportedSurface,
  TypeNode,
} from 'expo-modules-macros';

import { renderSurface, type PackageManifest, type RenderSurfaceOptions } from '../renderSurface';

/** A type with the `platforms` of every declaration and member left out. */
type WithoutPlatforms<T> = T extends (infer Element)[]
  ? WithoutPlatforms<Element>[]
  : T extends object
    ? { [K in keyof T as K extends 'platforms' ? never : K]: WithoutPlatforms<T[K]> }
    : T;

/** A surface as the tests write it: the renderer doesn't read platforms, so they are left out. */
type SurfaceFixture = WithoutPlatforms<ExportedSurface>;

const IOS: ExportedAvailability = { platforms: [{ name: 'iOS' }] };

/** The `package.json` of the package that the fixtures come from. */
const MANIFEST: PackageManifest = {
  path: '/repo/packages/expo-video/package.json',
  name: 'expo-video',
};

/** Renders the fixture with every declaration and member built for iOS. */
function render(fixture: SurfaceFixture, manifest = MANIFEST, options?: RenderSurfaceOptions) {
  const fn = (f: WithoutPlatforms<ExportedFunction>): ExportedFunction => ({ ...f, ...IOS });
  const property = (p: WithoutPlatforms<ExportedProperty>): ExportedProperty => ({ ...p, ...IOS });
  const event = (e: WithoutPlatforms<ExportedEvent>): ExportedEvent => ({ ...e, ...IOS });
  const jsClass = (c: WithoutPlatforms<ExportedJSClass>): ExportedJSClass => ({
    ...c,
    ...IOS,
    initializer: c.initializer && { ...c.initializer, ...IOS },
    functions: c.functions.map(fn),
    properties: c.properties.map(property),
    events: c.events.map(event),
  });
  return renderSurface(
    {
      enums: fixture.enums.map((e) => ({
        ...e,
        ...IOS,
        cases: e.cases.map((c) => ({ ...c, ...IOS })),
      })),
      records: fixture.records.map((r) => ({
        ...r,
        ...IOS,
        properties: r.properties.map((p) => ({ ...p, ...IOS })),
      })),
      unions: fixture.unions.map((u) => ({
        ...u,
        ...IOS,
        members: u.members.map((m) => ({ ...m, ...IOS })),
      })),
      sharedObjects: fixture.sharedObjects.map(jsClass),
      classes: fixture.classes.map(jsClass),
      modules: fixture.modules.map((m) => ({
        ...m,
        ...IOS,
        functions: m.functions.map(fn),
        properties: m.properties.map(property),
        events: m.events.map(event),
      })),
      views: fixture.views.map((v) => ({
        ...v,
        ...IOS,
        props: v.props?.map((p) => ({ ...p, ...IOS })),
        events: v.events?.map((e) => ({ ...e, ...IOS })),
        functions: v.functions.map(fn),
        properties: v.properties.map(property),
      })),
    },
    manifest,
    options
  );
}

const Bool: TypeNode = { kind: 'primitive', name: 'Bool', typeof: 'boolean' };
const Int: TypeNode = { kind: 'primitive', name: 'Int', typeof: 'number' };
const Double: TypeNode = { kind: 'primitive', name: 'Double', typeof: 'number' };
const Str: TypeNode = { kind: 'primitive', name: 'String', typeof: 'string' };

const FILE = '/repo/packages/expo-video/ios/Demo.swift';

/** The surface `scan-exports` reports for the sample in the scanner's own docs. */
const sampleSurface: SurfaceFixture = {
  enums: [],
  unions: [],
  views: [],
  classes: [],
  records: [
    {
      name: 'Options',
      file: FILE,
      properties: [
        { name: 'quality', type: Double, optional: false, required: false },
        {
          name: 'name',
          type: { kind: 'optional', typeof: 'object', wrapped: Str },
          optional: true,
          required: false,
        },
        {
          name: 'tags',
          type: { kind: 'array', typeof: 'object', element: Str },
          optional: false,
          required: true,
        },
      ],
    },
  ],
  sharedObjects: [
    {
      name: 'VideoPlayer',
      jsName: 'Player',
      file: FILE,
      events: [],
      initializer: {
        parameters: [
          { label: 'url', name: 'url', type: Str, optional: false },
          {
            label: 'options',
            name: 'options',
            type: {
              kind: 'optional',
              typeof: 'object',
              wrapped: { kind: 'ref', typeof: 'object', name: 'Options' },
            },
            optional: true,
          },
        ],
      },
      properties: [
        { name: 'isPlaying', jsName: 'isPlaying', type: Bool, readonly: false, static: false },
        { name: 'duration', jsName: 'duration', type: Double, readonly: true, static: false },
      ],
      functions: [
        {
          name: 'seekTo',
          jsName: 'seek',
          parameters: [{ label: '_', name: 'time', type: Double, optional: false }],
          async: false,
          throws: true,
          static: false,
        },
        {
          name: 'load',
          jsName: 'load',
          parameters: [
            { label: 'from', name: 'url', type: Str, optional: false },
            {
              label: 'onProgress',
              name: 'onProgress',
              type: {
                kind: 'function',
                typeof: 'function',
                parameters: [Double],
                async: false,
                throws: false,
              },
              optional: false,
            },
          ],
          returns: { kind: 'dictionary', typeof: 'object', key: Str, value: Int },
          async: true,
          throws: true,
          static: false,
        },
        {
          name: 'create',
          jsName: 'create',
          parameters: [],
          returns: { kind: 'ref', typeof: 'object', name: 'VideoPlayer' },
          async: false,
          throws: false,
          static: true,
        },
      ],
    },
  ],
  modules: [
    {
      name: 'MyModule',
      jsName: 'MyModule',
      file: FILE,
      classes: [],
      events: [],
      functions: [
        {
          name: 'greet',
          jsName: 'greet',
          parameters: [
            { label: '_', name: 'name', type: Str, optional: false },
            { label: 'loudly', name: 'loudly', type: Bool, optional: true },
          ],
          returns: Str,
          async: false,
          throws: false,
          static: false,
        },
      ],
      properties: [
        { name: 'version', jsName: 'version', type: Str, readonly: true, static: false },
      ],
    },
  ],
};

const emptySurface: SurfaceFixture = {
  modules: [],
  sharedObjects: [],
  classes: [],
  records: [],
  enums: [],
  unions: [],
  views: [],
};

describe(renderSurface, () => {
  it('renders records, shared objects extending SharedObject, and modules extending NativeModule, in dependency order', () => {
    const result = render(sampleSurface);
    expect(result.warnings).toEqual([]);
    expect(result.source).toBe(
      `// @generated by expo-modules-cli. Edit only the doc comments by hand.
// Regenerate with \`expo-modules typegen\`.

import type { NativeModule, SharedObject } from 'expo';

export type Options = {
  quality?: number;
  name?: string | null;
  tags: string[];
};

export declare class Player extends SharedObject {
  constructor(url: string, options?: Options | null);
  isPlaying: boolean;
  readonly duration: number;
  seek(time: number): void;
  load(url: string, onProgress: (arg0: number) => void): Promise<Record<string, number>>;
  static create(): Player;
}

export declare class MyModule extends NativeModule {
  readonly version: string;
  greet(name: string, loudly?: boolean): string;
}
`
    );
  });

  it('returns null source for an empty surface', () => {
    expect(render(emptySurface).source).toBeNull();
  });

  it('renders a @JSClass class without a base class and resolves references to it', () => {
    const point: TypeNode = {
      kind: 'ref',
      typeof: 'object',
      name: 'Shapes.Point',
      refKind: 'class',
    };
    const result = render({
      ...emptySurface,
      classes: [
        {
          name: 'Shapes.Point',
          jsName: 'Point',
          file: FILE,
          initializer: {
            parameters: [
              { label: 'x', name: 'x', type: Double, optional: false },
              { label: 'y', name: 'y', type: Double, optional: false },
            ],
          },
          events: [],
          properties: [{ name: 'x', jsName: 'x', type: Double, readonly: true, static: false }],
          functions: [
            {
              name: 'distance',
              jsName: 'distance',
              parameters: [{ label: 'to', name: 'other', type: point, optional: false }],
              returns: Double,
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
        {
          name: 'MathUtils',
          jsName: 'MathUtils',
          file: FILE,
          events: [],
          properties: [],
          functions: [
            {
              name: 'double',
              jsName: 'double',
              parameters: [{ label: '_', name: 'value', type: Double, optional: false }],
              returns: Double,
              async: false,
              throws: false,
              static: true,
            },
          ],
        },
      ],
      modules: [
        {
          name: 'ShapesModule',
          jsName: 'Shapes',
          file: FILE,
          classes: [{ name: 'Shapes.Point', jsName: 'Point' }],
          events: [],
          properties: [],
          functions: [
            {
              name: 'length',
              jsName: 'length',
              parameters: [{ label: 'of', name: 'point', type: point, optional: false }],
              returns: Double,
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toBe(
      `// @generated by expo-modules-cli. Edit only the doc comments by hand.
// Regenerate with \`expo-modules typegen\`.

import type { NativeModule } from 'expo';

export declare class Point {
  constructor(x: number, y: number);
  readonly x: number;
  distance(other: Point): number;
}

export declare class MathUtils {
  private constructor();
  static double(value: number): number;
}

export declare class Shapes extends NativeModule {
  length(point: Point): number;
}
`
    );
    expect(result.declarations.map(({ kind, name }) => [kind, name])).toEqual([
      ['class', 'Point'],
      ['class', 'MathUtils'],
      ['module', 'Shapes'],
    ]);
    expect(result.counts.classes).toBe(2);
  });

  it('keeps an omittable parameter required when a required one follows it', () => {
    const result = render({
      ...emptySurface,
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [],
          functions: [
            {
              name: 'f',
              jsName: 'f',
              parameters: [
                { label: 'a', name: 'a', type: Int, optional: true },
                { label: 'b', name: 'b', type: Int, optional: false },
              ],
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.source).toContain('f(a: number | undefined, b: number): void;');
  });

  it('does not double-wrap a promise returned from an async function', () => {
    const result = render({
      ...emptySurface,
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [],
          functions: [
            {
              name: 'f',
              jsName: 'f',
              parameters: [],
              returns: { kind: 'promise', typeof: 'object', value: Int },
              async: true,
              throws: false,
              static: false,
            },
            {
              name: 'g',
              jsName: 'g',
              parameters: [],
              async: true,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.source).toContain('f(): Promise<number>;');
    expect(result.source).toContain('g(): Promise<void>;');
  });

  it('maps well-known expo-modules-core types and imports the ones core exports', () => {
    const result = render({
      ...emptySurface,
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [],
          functions: [
            {
              name: 'fill',
              jsName: 'fill',
              parameters: [
                {
                  label: 'array',
                  name: 'array',
                  type: { kind: 'ref', typeof: 'object', name: 'TypedArray' },
                  optional: false,
                },
                {
                  label: 'buffer',
                  name: 'buffer',
                  type: { kind: 'ref', typeof: 'object', name: 'ArrayBuffer' },
                  optional: false,
                },
              ],
              returns: { kind: 'ref', typeof: 'object', name: 'TypedArray' },
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toBe(
      `// @generated by expo-modules-cli. Edit only the doc comments by hand.
// Regenerate with \`expo-modules typegen\`.

import type { NativeModule, TypedArray } from 'expo';

export declare class M extends NativeModule {
  fill(array: TypedArray, buffer: ArrayBuffer): TypedArray;
}
`
    );
  });

  it('lets a scanned type shadow a well-known core type of the same name', () => {
    const result = render({
      ...emptySurface,
      records: [{ name: 'TypedArray', file: FILE, properties: [] }],
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [
            {
              name: 'a',
              jsName: 'a',
              type: { kind: 'ref', typeof: 'object', name: 'TypedArray' },
              readonly: true,
              static: false,
            },
          ],
          functions: [],
        },
      ],
    });
    expect(result.source).toContain("import type { NativeModule } from 'expo';");
    expect(result.source).not.toContain('TypedArray }');
    expect(result.source).toContain('readonly a: TypedArray;');
  });

  it('skips a declaration whose TypeScript name is already taken and warns', () => {
    const result = render({
      ...emptySurface,
      records: [{ name: 'Options', file: FILE, properties: [] }],
      sharedObjects: [
        {
          name: 'PlayerOptions',
          jsName: 'Options',
          file: FILE,
          events: [],
          functions: [],
          properties: [],
        },
      ],
    });
    expect(result.source).toContain('export type Options = {};');
    expect(result.source).not.toContain('class Options');
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'PlayerOptions',
        message:
          "another declaration already uses the TypeScript name 'Options', so this one was skipped",
      },
    ]);
  });

  it('quotes member names that are not identifiers and renames reserved-word parameters', () => {
    const result = render({
      ...emptySurface,
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [
            { name: 'someName', jsName: 'some-name', type: Int, readonly: true, static: false },
          ],
          functions: [
            {
              name: 'doIt',
              jsName: 'do-it',
              parameters: [{ label: 'default', name: 'default', type: Int, optional: false }],
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain('readonly "some-name": number;');
    expect(result.source).toContain('"do-it"(default_: number): void;');
  });

  it('escapes line terminators in quoted member names', () => {
    const result = render({
      ...emptySurface,
      records: [
        {
          name: 'R',
          file: FILE,
          properties: [{ name: 'with\nnewline', type: Int, optional: false, required: true }],
        },
      ],
    });
    expect(result.source).toContain('"with\\nnewline": number;');
  });

  it('declares a member bound under a well-known symbol with a computed name', () => {
    const result = render({
      ...emptySurface,
      sharedObjects: [
        {
          name: 'Cache',
          jsName: 'Cache',
          file: FILE,
          events: [],
          properties: [
            {
              name: 'tag',
              symbol: { kind: 'wellKnown', name: 'toStringTag' },
              type: Str,
              readonly: true,
              static: false,
            },
          ],
          functions: [
            {
              name: 'makeIterator',
              symbol: { kind: 'wellKnown', name: 'iterator' },
              parameters: [],
              returns: Int,
              async: false,
              throws: false,
              static: false,
            },
            {
              name: 'isCache',
              symbol: { kind: 'wellKnown', name: 'hasInstance' },
              parameters: [{ label: '_', name: 'value', type: Int, optional: false }],
              returns: Bool,
              async: false,
              throws: false,
              static: true,
            },
            // A symbol never takes the name of a member with the same text.
            {
              name: 'iterator',
              jsName: 'iterator',
              parameters: [],
              returns: Int,
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain('readonly [Symbol.toStringTag]: string;');
    expect(result.source).toContain('[Symbol.iterator](): number;');
    expect(result.source).toContain('static [Symbol.hasInstance](value: number): boolean;');
    expect(result.source).toContain('  iterator(): number;');
  });

  it('types a symbol iterator that returns a JavaScript value as an iterator', () => {
    const JSValue: TypeNode = { kind: 'ref', name: 'JavaScriptValue', typeof: 'object' };
    const JSObject: TypeNode = { kind: 'ref', name: 'JavaScriptObject', typeof: 'object' };
    const iterator = (name: string, symbol: string, returns: TypeNode, isStatic = false) => ({
      name,
      symbol: { kind: 'wellKnown' as const, name: symbol },
      parameters: [],
      returns,
      async: false,
      throws: false,
      static: isStatic,
    });
    const result = render({
      ...emptySurface,
      sharedObjects: [
        {
          name: 'List',
          jsName: 'List',
          file: FILE,
          events: [],
          properties: [],
          functions: [
            iterator('makeIterator', 'iterator', JSValue),
            iterator('makeAsyncIterator', 'asyncIterator', JSObject),
            // Another symbol keeps its rendered return type.
            iterator('primitive', 'toPrimitive', JSValue),
          ],
        },
      ],
    });
    expect(result.source).toContain('[Symbol.iterator](): Iterator<unknown>;');
    expect(result.source).toContain('[Symbol.asyncIterator](): AsyncIterator<unknown>;');
    expect(result.source).toContain('[Symbol.toPrimitive](): unknown;');
    expect(result.warnings).toEqual([
      {
        kind: 'unknown',
        file: FILE,
        location: 'List.primitive()',
        message: "unresolved type 'JavaScriptValue' rendered as unknown",
      },
    ]);
  });

  it('skips a member under a symbol that a member before it already uses and warns', () => {
    const fn = (name: string) => ({
      name,
      symbol: { kind: 'wellKnown' as const, name: 'iterator' },
      parameters: [],
      returns: Int,
      async: false,
      throws: false,
      static: false,
    });
    const result = render({
      ...emptySurface,
      sharedObjects: [
        {
          name: 'List',
          jsName: 'List',
          file: FILE,
          events: [],
          properties: [
            {
              name: 'iterator',
              symbol: { kind: 'wellKnown', name: 'iterator' },
              type: Int,
              readonly: true,
              static: false,
            },
          ],
          functions: [fn('makeIterator')],
        },
      ],
    });
    expect(result.source).toContain('readonly [Symbol.iterator]: number;');
    expect(result.source).not.toContain('[Symbol.iterator](): number;');
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'List.makeIterator',
        message:
          "another member already uses the symbol 'Symbol.iterator', so this one was skipped",
      },
    ]);
  });

  it('skips a member bound under a registered symbol and warns', () => {
    const result = render({
      ...emptySurface,
      sharedObjects: [
        {
          name: 'Cache',
          jsName: 'Cache',
          file: FILE,
          events: [],
          properties: [],
          functions: [
            {
              name: 'id',
              symbol: { kind: 'registered', name: 'app.id' },
              parameters: [],
              returns: Str,
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.source).not.toContain('app.id');
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'Cache.id',
        message:
          "TypeScript can't declare a class member under 'Symbol.for(\"app.id\")', so this one was skipped",
      },
    ]);
  });

  it('skips a member whose JS name is already taken by another member and warns', () => {
    const result = render({
      ...emptySurface,
      sharedObjects: [
        {
          name: 'Counter',
          jsName: 'Counter',
          file: FILE,
          events: [],
          properties: [
            { name: 'value', jsName: 'value', type: Int, readonly: true, static: false },
            { name: 'valueAgain', jsName: 'value', type: Str, readonly: false, static: false },
          ],
          functions: [
            {
              name: 'getValue',
              jsName: 'value',
              parameters: [],
              returns: Int,
              async: false,
              throws: false,
              static: false,
            },
            // A static member lives in a different namespace, so it does not collide.
            {
              name: 'staticValue',
              jsName: 'value',
              parameters: [],
              returns: Int,
              async: false,
              throws: false,
              static: true,
            },
          ],
        },
      ],
    });
    expect(result.source).toContain('readonly value: number;');
    expect(result.source).not.toContain('value: string;');
    expect(result.source).not.toContain('  value(): number;');
    expect(result.source).toContain('static value(): number;');
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'Counter.valueAgain',
        message: "another member already uses the JS name 'value', so this one was skipped",
      },
      {
        kind: 'skipped',
        file: FILE,
        location: 'Counter.getValue',
        message: "another member already uses the JS name 'value', so this one was skipped",
      },
    ]);
  });

  it('keeps functions sharing a JS name, which TypeScript reads as overloads', () => {
    const fn = (name: string, type: TypeNode) => ({
      name,
      jsName: 'load',
      parameters: [{ label: 'x', name: 'x', type, optional: false }],
      async: false,
      throws: false,
      static: false,
    });
    const result = render({
      ...emptySurface,
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [],
          functions: [fn('loadString', Str), fn('loadInt', Int)],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain('load(x: string): void;');
    expect(result.source).toContain('load(x: number): void;');
  });

  it('skips a record property whose name repeats an earlier one and warns', () => {
    const result = render({
      ...emptySurface,
      records: [
        {
          name: 'R',
          file: FILE,
          properties: [
            { name: 'a', type: Int, optional: false, required: true },
            { name: 'a', type: Str, optional: false, required: true },
          ],
        },
      ],
    });
    expect(result.source).toContain('a: number;');
    expect(result.source).not.toContain('a: string;');
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'R.a',
        message: "another member already uses the JS name 'a', so this one was skipped",
      },
    ]);
  });

  it('skips a shared object or record whose name is not an identifier and warns', () => {
    const result = render({
      ...emptySurface,
      records: [{ name: 'Bad-Name', file: FILE, properties: [] }],
      sharedObjects: [
        {
          name: 'Player',
          jsName: 'my player',
          file: FILE,
          events: [],
          functions: [],
          properties: [],
        },
      ],
    });
    expect(result.source).toBeNull();
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'Bad-Name',
        message: "'Bad-Name' is not a valid TypeScript identifier, so its declaration was skipped",
      },
      {
        kind: 'skipped',
        file: FILE,
        location: 'Player',
        message: "'my player' is not a valid TypeScript identifier, so its declaration was skipped",
      },
    ]);
  });

  it('renders a string enum as a TS enum of its cases, declared before the records that use it', () => {
    const result = render({
      ...emptySurface,
      enums: [
        {
          name: 'DigestAlgorithm',
          file: FILE,
          rawType: Str,
          cases: [
            { name: 'sha1', rawValue: 'SHA-1' },
            { name: 'sha256', rawValue: 'SHA-256' },
            { name: 'quoted', rawValue: "it's" },
            { name: 'plain' },
          ],
        },
      ],
      records: [
        {
          name: 'Options',
          file: FILE,
          properties: [
            {
              name: 'algorithm',
              type: { kind: 'ref', typeof: 'string', refKind: 'enum', name: 'DigestAlgorithm' },
              optional: false,
              required: true,
            },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain(
      [
        'export enum DigestAlgorithm {',
        "  sha1 = 'SHA-1',",
        "  sha256 = 'SHA-256',",
        "  quoted = 'it\\'s',",
        "  plain = 'plain',",
        '}',
      ].join('\n')
    );
    expect(result.source).toContain('algorithm: DigestAlgorithm;');
    expect(result.source!.indexOf('export enum DigestAlgorithm')).toBeLessThan(
      result.source!.indexOf('export type Options')
    );
  });

  it('renders an integer enum with the written raw values and leaves the carried ones to TS', () => {
    const result = render({
      ...emptySurface,
      enums: [
        {
          name: 'KeySize',
          file: FILE,
          rawType: Int,
          cases: [{ name: 'a' }, { name: 'b' }, { name: 'c', rawValue: '5' }, { name: 'd' }],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain(
      ['export enum KeySize {', '  a,', '  b,', '  c = 5,', '  d,', '}'].join('\n')
    );
  });

  it('normalizes integer literals in any base to decimal, as Swift reads them', () => {
    const result = render({
      ...emptySurface,
      enums: [
        {
          name: 'Bases',
          file: FILE,
          rawType: Int,
          cases: [
            { name: 'octalLooking', rawValue: '0123' },
            { name: 'hex', rawValue: '0xFF' },
            { name: 'binary', rawValue: '0b101' },
            { name: 'octal', rawValue: '0o17' },
            { name: 'separated', rawValue: '1_000' },
            { name: 'negative', rawValue: '-1' },
            { name: 'decimal', rawValue: '1.5' },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain(
      [
        'export enum Bases {',
        '  octalLooking = 123,',
        '  hex = 255,',
        '  binary = 5,',
        '  octal = 15,',
        '  separated = 1000,',
        '  negative = -1,',
        '  decimal = 1.5,',
        '}',
      ].join('\n')
    );
  });

  it('renders an integer enum with a raw value TS would evaluate differently as number and warns', () => {
    const result = render({
      ...emptySurface,
      enums: [
        {
          name: 'Flags',
          file: FILE,
          rawType: Int,
          cases: [
            { name: 'a', rawValue: '1' },
            { name: 'b', rawValue: '1 << 40' },
          ],
        },
      ],
    });
    expect(result.source).toContain('export type Flags = number;');
    expect(result.warnings).toEqual([
      {
        kind: 'loosened',
        file: FILE,
        location: 'Flags.b',
        message:
          "raw value '1 << 40' cannot be evaluated without compiling, so the enum was rendered as number",
      },
    ]);
  });

  it('quotes an enum case name that is not an identifier', () => {
    const result = render({
      ...emptySurface,
      enums: [
        {
          name: 'Odd',
          file: FILE,
          rawType: Str,
          cases: [{ name: 'kebab-case', rawValue: 'kebab-case' }, { name: 'default' }],
        },
      ],
    });
    expect(result.source).toContain(
      ['export enum Odd {', '  "kebab-case" = \'kebab-case\',', "  default = 'default',", '}'].join(
        '\n'
      )
    );
  });

  it('drops the backticks Swift needs around reserved words from every name', () => {
    const result = render({
      ...emptySurface,
      enums: [
        {
          name: 'Kind',
          file: FILE,
          rawType: Str,
          cases: [{ name: '`default`', rawValue: 'd' }],
        },
      ],
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [
            { name: '`class`', jsName: '`class`', type: Int, readonly: true, static: false },
          ],
          functions: [
            {
              name: '`default`',
              jsName: '`default`',
              parameters: [{ label: '`in`', name: '`in`', type: Int, optional: false }],
              returns: Int,
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain("  default = 'd',");
    expect(result.source).toContain('  readonly class: number;');
    expect(result.source).toContain('  default(in_: number): number;');
  });

  it('renders an empty enum as an empty TS enum', () => {
    const result = render({
      ...emptySurface,
      enums: [{ name: 'Empty', file: FILE, rawType: Int, cases: [] }],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain('export enum Empty {}\n');
  });

  it('renders an enum without a raw type as unknown and warns', () => {
    const result = render({
      ...emptySurface,
      enums: [{ name: 'Bare', file: FILE, cases: [{ name: 'a' }, { name: 'b' }] }],
    });
    expect(result.source).toContain('export type Bare = unknown;');
    expect(result.warnings).toEqual([
      {
        kind: 'unknown',
        file: FILE,
        location: 'Bare',
        message:
          'the enum has no raw type, so its JS representation is not known and it was rendered as unknown',
      },
    ]);
  });

  it('renders a union as the union of its member payload types, after the types it refers to', () => {
    const result = render({
      ...emptySurface,
      records: [{ name: 'Options', file: FILE, properties: [] }],
      unions: [
        {
          name: 'Source',
          file: FILE,
          members: [
            { name: 'url', type: Str },
            {
              name: 'options',
              type: { kind: 'ref', typeof: 'object', refKind: 'record', name: 'Options' },
            },
            { name: 'ids', type: { kind: 'array', typeof: 'object', element: Int } },
          ],
        },
      ],
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [],
          functions: [
            {
              name: 'load',
              jsName: 'load',
              parameters: [
                {
                  label: 'source',
                  name: 'source',
                  type: { kind: 'ref', typeof: 'object', refKind: 'union', name: 'Source' },
                  optional: false,
                },
              ],
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain('export type Source = string | Options | number[];');
    expect(result.source).toContain('load(source: Source): void;');
    expect(result.source!.indexOf('export type Options')).toBeLessThan(
      result.source!.indexOf('export type Source')
    );
  });

  it('renders a union without members as never and warns', () => {
    const result = render({
      ...emptySurface,
      unions: [{ name: 'Empty', file: FILE, members: [] }],
    });
    expect(result.source).toContain('export type Empty = never;');
    expect(result.warnings).toEqual([
      {
        kind: 'loosened',
        file: FILE,
        location: 'Empty',
        message: 'the union has no members, so it was rendered as never',
      },
    ]);
  });

  it('reports warnings with the Swift location of the offending member', () => {
    const result = render({
      ...emptySurface,
      sharedObjects: [
        {
          name: 'VideoPlayer',
          jsName: 'Player',
          file: FILE,
          events: [],
          properties: [
            {
              name: 'status',
              jsName: 'status',
              type: { kind: 'ref', typeof: 'object', name: 'PlaybackStatus' },
              readonly: true,
              static: false,
            },
            { name: 'untyped', jsName: 'untyped', readonly: true, static: false },
          ],
          functions: [
            {
              name: 'move',
              jsName: 'move',
              parameters: [
                {
                  label: 'to',
                  name: 'point',
                  type: { kind: 'unknown', text: '(Int, Int)' },
                  optional: false,
                },
              ],
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.source).toContain('readonly status: unknown;');
    expect(result.source).toContain('readonly untyped: unknown;');
    expect(result.source).toContain('move(point: unknown): void;');
    expect(result.warnings).toEqual([
      {
        kind: 'unknown',
        file: FILE,
        location: 'VideoPlayer.status',
        message: "unresolved type 'PlaybackStatus' rendered as unknown",
      },
      {
        kind: 'unknown',
        file: FILE,
        location: 'VideoPlayer.untyped',
        message: 'type could not be determined from the declaration, rendered as unknown',
      },
      {
        kind: 'unknown',
        file: FILE,
        location: 'VideoPlayer.move(point)',
        message: "unmodeled Swift type '(Int, Int)' rendered as unknown",
      },
    ]);
  });

  it('renders the events of a module and a shared object as the events map of their base class', () => {
    const result = render({
      ...emptySurface,
      records: [
        {
          name: 'PlaybackStatus',
          file: FILE,
          properties: [{ name: 'isPlaying', type: Bool, optional: false, required: true }],
        },
      ],
      sharedObjects: [
        {
          name: 'VideoPlayer',
          jsName: 'Player',
          file: FILE,
          initializer: { parameters: [] },
          events: [
            {
              name: 'onStatusChange',
              jsName: 'statusChange',
              payload: { kind: 'ref', typeof: 'object', name: 'PlaybackStatus' },
              dispatch: 'scheduled',
            },
            { name: 'onEnded', jsName: 'ended', dispatch: 'inline' },
          ],
          properties: [],
          functions: [],
        },
      ],
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [
            {
              name: 'onChange',
              jsName: 'change',
              payload: { kind: 'array', typeof: 'object', element: Str },
              dispatch: 'scheduled',
            },
          ],
          properties: [
            { name: 'version', jsName: 'version', type: Str, readonly: true, static: false },
          ],
          functions: [],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toBe(
      `// @generated by expo-modules-cli. Edit only the doc comments by hand.
// Regenerate with \`expo-modules typegen\`.

import type { NativeModule, SharedObject } from 'expo';

export type PlaybackStatus = {
  isPlaying: boolean;
};

export type PlayerEvents = {
  statusChange(payload: PlaybackStatus): void;
  ended(): void;
};

export declare class Player extends SharedObject<PlayerEvents> {
  constructor();
}

export type MEvents = {
  change(payload: string[]): void;
};

export declare class M extends NativeModule<MEvents> {
  readonly version: string;
}
`
    );
  });

  it('quotes an event name that is not an identifier, and skips a repeated one with a warning', () => {
    const result = render({
      ...emptySurface,
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [
            { name: 'onSomeEvent', jsName: 'some-event', payload: Int, dispatch: 'scheduled' },
            { name: 'onFirst', jsName: 'shared', dispatch: 'scheduled' },
            { name: 'onSecond', jsName: 'shared', payload: Int, dispatch: 'scheduled' },
            {
              name: 'onOdd',
              jsName: 'odd',
              payload: { kind: 'unknown', text: '(Int, Int)' },
              dispatch: 'scheduled',
            },
          ],
          properties: [],
          functions: [],
        },
      ],
    });
    expect(result.source).toContain(`export type MEvents = {
  "some-event"(payload: number): void;
  shared(): void;
  odd(payload: unknown): void;
};

export declare class M extends NativeModule<MEvents> {}
`);
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'M.onSecond',
        message: "another event already uses the JS name 'shared', so this one was skipped",
      },
      {
        kind: 'unknown',
        file: FILE,
        location: 'M.onOdd',
        message: "unmodeled Swift type '(Int, Int)' rendered as unknown",
      },
    ]);
  });

  it('inlines the events map and warns when a scanned type already uses the events type name', () => {
    const result = render({
      ...emptySurface,
      records: [{ name: 'MEvents', file: FILE, properties: [] }],
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [{ name: 'onChange', jsName: 'change', payload: Int, dispatch: 'scheduled' }],
          properties: [],
          functions: [],
        },
      ],
    });
    expect(result.source).toContain('export type MEvents = {};');
    expect(result.source).toContain(`export declare class M extends NativeModule<{
  change(payload: number): void;
}> {}
`);
    expect(result.warnings).toEqual([
      {
        kind: 'inlined',
        file: FILE,
        location: 'M',
        message:
          "another declaration already uses the TypeScript name 'MEvents', so the events map was inlined",
      },
    ]);
  });

  it('names a nested enum, record, or union without the types it is nested in', () => {
    const result = render({
      ...emptySurface,
      enums: [{ name: 'DigestOptions.Encoding', file: FILE, rawType: Str, cases: [] }],
      records: [
        {
          name: 'DigestOptions',
          file: FILE,
          properties: [
            {
              name: 'encoding',
              type: {
                kind: 'ref',
                typeof: 'string',
                refKind: 'enum',
                name: 'DigestOptions.Encoding',
              },
              optional: false,
              required: true,
            },
          ],
        },
        { name: 'Outer.Inner', file: FILE, properties: [] },
      ],
      unions: [
        {
          name: 'Outer.Value',
          file: FILE,
          members: [
            {
              name: 'inner',
              type: { kind: 'ref', typeof: 'object', refKind: 'record', name: 'Outer.Inner' },
            },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain('export enum Encoding {}');
    expect(result.source).toContain('encoding: Encoding;');
    expect(result.source).toContain('export type Inner = {};');
    expect(result.source).toContain('export type Value = Inner;');
    expect(
      result.declarations.map(({ kind, name, nativeName }) => [kind, name, nativeName])
    ).toEqual([
      ['enum', 'Encoding', 'DigestOptions.Encoding'],
      ['record', 'DigestOptions', 'DigestOptions'],
      ['record', 'Inner', 'Outer.Inner'],
      ['union', 'Value', 'Outer.Value'],
    ]);
  });

  it('skips a nested type whose TypeScript name another declaration already uses and warns', () => {
    const result = render({
      ...emptySurface,
      enums: [
        { name: 'Encoding', file: FILE, rawType: Str, cases: [] },
        { name: 'DigestOptions.Encoding', file: FILE, rawType: Str, cases: [] },
      ],
    });
    expect(result.declarations.map((declaration) => declaration.nativeName)).toEqual(['Encoding']);
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'DigestOptions.Encoding',
        message:
          "another declaration already uses the TypeScript name 'Encoding', so this one was skipped",
      },
    ]);
  });

  it('lists the declarations it rendered with their kind, names, and file, in output order', () => {
    const result = render({
      ...emptySurface,
      enums: [{ name: 'Kind', file: '/pkg/ios/Kind.swift', rawType: Str, cases: [] }],
      records: [{ name: 'not-a-name', file: FILE, properties: [] }],
      sharedObjects: [
        {
          name: 'VideoPlayer',
          jsName: 'Player',
          file: '/pkg/ios/Player.swift',
          events: [{ name: 'onEnded', jsName: 'ended', dispatch: 'scheduled' }],
          properties: [],
          functions: [],
        },
      ],
      modules: [
        {
          name: 'CryptoModule',
          jsName: 'ExpoCrypto',
          file: '/pkg/ios/CryptoModule.swift',
          classes: [],
          events: [],
          properties: [],
          functions: [],
        },
      ],
    });
    expect(result.declarations).toEqual([
      { kind: 'enum', name: 'Kind', nativeName: 'Kind', file: '/pkg/ios/Kind.swift' },
      {
        kind: 'shared object',
        name: 'Player',
        nativeName: 'VideoPlayer',
        file: '/pkg/ios/Player.swift',
      },
      {
        kind: 'module',
        name: 'ExpoCrypto',
        nativeName: 'CryptoModule',
        file: '/pkg/ios/CryptoModule.swift',
      },
    ]);
  });

  it('counts only the declarations it rendered', () => {
    const result = render({
      ...emptySurface,
      enums: [
        { name: 'Kind', file: FILE, rawType: Str, cases: [] },
        { name: 'Kind', file: FILE, rawType: Str, cases: [] },
      ],
      records: [{ name: 'not-a-name', file: FILE, properties: [] }],
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [],
          functions: [],
        },
      ],
    });
    expect(result.counts).toEqual({
      modules: 1,
      sharedObjects: 0,
      classes: 0,
      records: 0,
      enums: 1,
      unions: 0,
      views: 0,
    });
  });

  it('skips a module or shared object whose JS name is a base class imported from expo', () => {
    const result = render({
      ...emptySurface,
      sharedObjects: [
        {
          name: 'A',
          jsName: 'SharedObject',
          file: FILE,
          events: [],
          properties: [],
          functions: [],
        },
        { name: 'B', jsName: 'B', file: FILE, events: [], properties: [], functions: [] },
      ],
      modules: [
        {
          name: 'C',
          jsName: 'NativeModule',
          file: FILE,
          classes: [],
          events: [],
          properties: [],
          functions: [],
        },
      ],
    });
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'A',
        message:
          "the TypeScript name 'SharedObject' belongs to the base class imported from 'expo', so this declaration was skipped",
      },
      {
        kind: 'skipped',
        file: FILE,
        location: 'C',
        message:
          "the TypeScript name 'NativeModule' belongs to the base class imported from 'expo', so this declaration was skipped",
      },
    ]);
    expect(result.source).toContain("import type { SharedObject } from 'expo';");
    expect(result.source).toContain('export declare class B extends SharedObject {');
    expect(result.source).not.toContain('NativeModule');
  });

  it('maps the concrete typed array classes to the JS globals of the same name', () => {
    const result = render({
      ...emptySurface,
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [],
          functions: [
            {
              name: 'digest',
              jsName: 'digest',
              parameters: [
                {
                  label: 'data',
                  name: 'data',
                  type: { kind: 'ref', typeof: 'object', name: 'Uint8Array' },
                  optional: false,
                },
                {
                  label: 'weights',
                  name: 'weights',
                  type: { kind: 'ref', typeof: 'object', name: 'Float32Array' },
                  optional: false,
                },
              ],
              returns: { kind: 'ref', typeof: 'object', name: 'BigUint64Array' },
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain("import type { NativeModule } from 'expo';");
    expect(result.source).toContain(
      'digest(data: Uint8Array, weights: Float32Array): BigUint64Array;'
    );
  });

  it('gives a shared object without a JS constructor a private one', () => {
    const result = render({
      ...emptySurface,
      sharedObjects: [
        {
          name: 'Counter',
          jsName: 'Counter',
          file: FILE,
          events: [],
          properties: [
            { name: 'count', jsName: 'count', type: Int, readonly: true, static: false },
          ],
          functions: [],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain(`export declare class Counter extends SharedObject {
  private constructor();
  readonly count: number;
}
`);
  });

  it('reports a parameter warning under its Swift name, not the renamed TypeScript one', () => {
    const result = render({
      ...emptySurface,
      modules: [
        {
          name: 'M',
          jsName: 'M',
          file: FILE,
          classes: [],
          events: [],
          properties: [],
          functions: [
            {
              name: 'doIt',
              jsName: 'doIt',
              parameters: [
                {
                  label: 'default',
                  name: 'default',
                  type: { kind: 'unknown', text: '(Int, Int)' },
                  optional: false,
                },
              ],
              async: false,
              throws: false,
              static: false,
            },
          ],
        },
      ],
    });
    expect(result.source).toContain('doIt(default_: unknown): void;');
    expect(result.warnings).toEqual([
      {
        kind: 'unknown',
        file: FILE,
        location: 'M.doIt(default)',
        message: "unmodeled Swift type '(Int, Int)' rendered as unknown",
      },
    ]);
  });

  it('renders the props of a view with its events, its ref with its @JS functions and properties, and its component', () => {
    const result = render({
      ...emptySurface,
      enums: [
        {
          name: 'Quality',
          file: FILE,
          rawType: Str,
          cases: [
            { name: 'low', rawValue: 'low' },
            { name: 'high', rawValue: 'high' },
          ],
        },
      ],
      records: [
        {
          name: 'LoadError',
          file: FILE,
          properties: [{ name: 'message', type: Str, optional: false, required: false }],
        },
      ],
      views: [
        {
          name: 'PlayerView',
          jsName: 'Player',
          propsType: 'PlayerProps',
          file: '/pkg/ios/PlayerView.swift',
          props: [
            {
              name: 'source',
              type: { kind: 'optional', typeof: 'string', wrapped: Str },
              optional: true,
            },
            { name: 'volume', type: Double, optional: false, defaultValue: '1' },
            {
              name: 'quality',
              type: { kind: 'ref', typeof: 'string', name: 'Quality', refKind: 'enum' },
              optional: false,
              defaultValue: '.high',
            },
          ],
          events: [
            { name: 'onLoad' },
            {
              name: 'onError',
              payload: { kind: 'ref', typeof: 'object', name: 'LoadError', refKind: 'record' },
            },
          ],
          functions: [
            {
              name: 'play',
              jsName: 'play',
              parameters: [],
              async: true,
              throws: false,
              static: false,
            },
            {
              name: 'seek',
              jsName: 'seek',
              parameters: [{ label: 'to', name: 'time', type: Double, optional: false }],
              returns: Bool,
              async: true,
              throws: true,
              static: false,
            },
            {
              name: 'currentTime',
              jsName: 'currentTime',
              parameters: [],
              returns: Double,
              async: false,
              throws: false,
              static: false,
            },
          ],
          properties: [
            { name: 'isMuted', jsName: 'isMuted', type: Bool, readonly: false, static: false },
            { name: 'duration', jsName: 'duration', type: Double, readonly: true, static: false },
          ],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toBe(
      `// @generated by expo-modules-cli. Edit only the doc comments by hand.
// Regenerate with \`expo-modules typegen\`.

import type { HostInstance, NativeSyntheticEvent, ViewProps } from 'react-native';

export enum Quality {
  low = 'low',
  high = 'high',
}

export type LoadError = {
  message?: string;
};

export type PlayerRef = HostInstance & {
  isMuted: boolean;
  readonly duration: number;
  play(): Promise<void>;
  seek(time: number): Promise<boolean>;
  currentTime(): number;
};

export type PlayerProps = ViewProps & {
  source?: string | null;
  volume?: number;
  quality?: Quality;
  onLoad?: (event: NativeSyntheticEvent<Record<string, never>>) => void;
  onError?: (event: NativeSyntheticEvent<LoadError>) => void;
  ref?: React.Ref<PlayerRef>;
};

export type Player = React.ComponentType<PlayerProps>;
`
    );
    expect(result.declarations).toContainEqual({
      kind: 'view',
      name: 'Player',
      nativeName: 'PlayerView',
      file: '/pkg/ios/PlayerView.swift',
    });
    expect(result.counts.views).toBe(1);
  });

  it('renders the ref of a view without @JS members as the host instance', () => {
    const result = render({
      ...emptySurface,
      views: [
        {
          name: 'CardView',
          jsName: 'CardView',
          propsType: 'CardProps',
          file: FILE,
          props: [{ name: 'title', type: Str, optional: false, defaultValue: '""' }],
          events: [],
          functions: [],
          properties: [],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain(`import type { HostInstance, ViewProps } from 'react-native';

export type CardViewRef = HostInstance;

export type CardViewProps = ViewProps & {
  title?: string;
  ref?: React.Ref<CardViewRef>;
};

export type CardView = React.ComponentType<CardViewProps>;
`);
  });

  it('accepts any prop of a view whose props struct the scan does not declare, and warns', () => {
    const result = render({
      ...emptySurface,
      views: [
        {
          name: 'ExternalView',
          jsName: 'ExternalView',
          propsType: 'ExternalProps',
          file: FILE,
          functions: [],
          properties: [],
        },
      ],
    });
    expect(result.source).toContain(`export type ExternalViewProps = ViewProps & {
  [prop: string]: unknown;
  ref?: React.Ref<ExternalViewRef>;
};
`);
    expect(result.warnings).toEqual([
      {
        kind: 'unknown',
        file: FILE,
        location: 'ExternalView',
        message:
          "the scan declares no @ViewProps struct named 'ExternalProps', so every prop of the view was rendered as unknown",
      },
    ]);
  });

  it('skips a view whose props or ref type name is taken, and a declaration that takes a name views import', () => {
    const view = (jsName: string) => ({
      name: `${jsName}View`,
      jsName,
      propsType: 'Props',
      file: FILE,
      props: [],
      events: [],
      functions: [],
      properties: [],
    });
    const result = render({
      ...emptySurface,
      records: [
        { name: 'ViewProps', file: FILE, properties: [] },
        { name: 'PlayerRef', file: FILE, properties: [] },
      ],
      views: [view('Player'), view('Card')],
    });
    expect(result.warnings).toEqual([
      {
        kind: 'skipped',
        file: FILE,
        location: 'ViewProps',
        message:
          "the TypeScript name 'ViewProps' belongs to a type imported from 'react-native', so this declaration was skipped",
      },
      {
        kind: 'skipped',
        file: FILE,
        location: 'PlayerView',
        message:
          "another declaration already uses the TypeScript name 'PlayerRef', so this one was skipped",
      },
    ]);
    expect(result.source).not.toContain('PlayerProps');
    expect(result.source).toContain('export type CardProps');
  });

  it('drops the backticks Swift needs around reserved words from the names of a view', () => {
    const result = render({
      ...emptySurface,
      views: [
        {
          name: 'V',
          jsName: 'V',
          propsType: 'Props',
          file: FILE,
          props: [{ name: '`default`', type: Int, optional: false, defaultValue: '0' }],
          events: [{ name: '`in`' }],
          functions: [
            {
              name: '`delete`',
              jsName: '`delete`',
              parameters: [],
              async: true,
              throws: false,
              static: false,
            },
          ],
          properties: [],
        },
      ],
    });
    expect(result.warnings).toEqual([]);
    expect(result.source).toContain('  default?: number;');
    expect(result.source).toContain(
      '  in?: (event: NativeSyntheticEvent<Record<string, never>>) => void;'
    );
    expect(result.source).toContain('  delete(): Promise<void>;');
  });

  describe('the package type', () => {
    const module = (name: string, accessLevel?: string) => ({
      name: `${name}Module`,
      jsName: name,
      accessLevel,
      file: FILE,
      classes: [],
      events: [],
      properties: [],
      functions: [],
    });
    const sharedObject = (name: string, jsName: string, accessLevel?: string) => ({
      name,
      jsName,
      accessLevel,
      file: FILE,
      events: [],
      properties: [],
      functions: [],
    });
    const view = (jsName: string, accessLevel?: string) => ({
      name: `${jsName}Impl`,
      jsName,
      accessLevel,
      propsType: 'Props',
      file: FILE,
      props: [],
      events: [],
      functions: [],
      properties: [],
    });

    it('holds the public modules, top-level shared object classes, and views, as expo.packages does', () => {
      const internalOnly = render({ ...emptySurface, modules: [module('Internal')] });
      expect(internalOnly.source).not.toContain('NativePackage');

      const result = render({
        ...emptySurface,
        records: [{ name: 'Options', accessLevel: 'public', file: FILE, properties: [] }],
        sharedObjects: [
          sharedObject('VideoPlayer', 'Player', 'public'),
          sharedObject('Media.Item', 'Item', 'public'),
          sharedObject('Cache', 'Cache'),
        ],
        classes: [sharedObject('Point', 'Point', 'public')],
        modules: [module('Video', 'open'), module('Internal')],
        views: [view('VideoView', 'public'), view('PreviewView', 'internal')],
      });
      expect(result.warnings).toEqual([]);
      expect(result.source).toContain(`export type NativePackage = {
  Video: Video;
  Player: typeof Player;
  VideoView: VideoView;
};
`);
    });

    it('is skipped with a warning when a declaration already uses its name', () => {
      const result = render({
        ...emptySurface,
        records: [{ name: 'NativePackage', file: '/pkg/ios/Records.swift', properties: [] }],
        modules: [module('Video', 'public')],
      });
      expect(result.source).toContain('export type NativePackage = {};');
      expect(result.source).not.toContain('Video: Video;');
      expect(result.source).not.toContain('requireOptionalNative');
      expect(result.warnings).toEqual([
        {
          kind: 'skipped',
          file: '/pkg/ios/Records.swift',
          location: 'NativePackage',
          message:
            "another declaration already uses the TypeScript name 'NativePackage', so the package type was skipped",
        },
      ]);
    });

    it('is the default export of the file, from requireOptionalNative with the name of the package', () => {
      const result = render({ ...emptySurface, modules: [module('Video', 'public')] });
      expect(result.warnings).toEqual([]);
      expect(result.source).toContain(
        "import { requireOptionalNative, type NativeModule } from 'expo';\n"
      );
      expect(result.source).toMatch(
        /\nexport type NativePackage = {\n  Video: Video;\n};\n\nexport default requireOptionalNative<NativePackage>\('expo-video'\);\n$/
      );
    });

    it('is not exported, with a warning, when the package has no name', () => {
      const manifest = { path: '/pkg/package.json', name: null };
      const result = render({ ...emptySurface, modules: [module('Video', 'public')] }, manifest);
      expect(result.source).toContain('export type NativePackage = {');
      expect(result.source).not.toContain('requireOptionalNative');
      expect(result.warnings).toEqual([
        {
          kind: 'skipped',
          file: '/pkg/package.json',
          location: 'name',
          message:
            'the package has no name, so the file does not export its native package. Add the npm name of the package',
        },
      ]);
    });

    it('takes the name of the requireOptionalNative import from the declarations', () => {
      const result = render({
        ...emptySurface,
        modules: [module('Video', 'public'), module('requireOptionalNative', 'public')],
      });
      expect(result.warnings).toEqual([
        {
          kind: 'skipped',
          file: FILE,
          location: 'requireOptionalNativeModule',
          message:
            "the TypeScript name 'requireOptionalNative' belongs to the function imported from 'expo', so this declaration was skipped",
        },
      ]);
      expect(result.source).toContain('export default requireOptionalNative<NativePackage>');
    });
  });

  describe('custom type mappings', () => {
    function moduleWithMethod(paramType: TypeNode, returnType?: TypeNode): SurfaceFixture {
      return {
        ...emptySurface,
        modules: [
          {
            name: 'DemoModule',
            jsName: 'Demo',
            accessLevel: 'public',
            file: FILE,
            events: [],
            classes: [],
            properties: [],
            functions: [
              {
                name: 'run',
                jsName: 'run',
                parameters: [{ label: 'input', name: 'input', type: paramType, optional: false }],
                returns: returnType,
                async: false,
                throws: false,
                static: false,
              },
            ],
          },
        ],
      };
    }

    it('renders unresolved refs with inline TypeScript types without warnings or imports', () => {
      const result = render(
        moduleWithMethod(
          { kind: 'ref', typeof: 'object', name: 'CGPoint' },
          { kind: 'ref', typeof: 'object', name: 'UIColor' }
        ),
        MANIFEST,
        {
          types: {
            CGPoint: '{ x: number; y: number }',
            UIColor: 'string | number',
          },
        }
      );

      expect(result.warnings).toEqual([]);
      expect(result.source).toContain('run(input: { x: number; y: number }): string | number;');
      expect(result.source).toContain(
        "import { requireOptionalNative, type NativeModule } from 'expo';\n"
      );
    });

    it('imports external types and defaults the imported name from the Swift key', () => {
      const result = render(
        moduleWithMethod(
          { kind: 'ref', typeof: 'object', name: 'ExpoImage.ImageRef' },
          { kind: 'ref', typeof: 'object', name: 'UIImage' }
        ),
        MANIFEST,
        {
          types: {
            'ExpoImage.ImageRef': { from: 'expo-image' },
            UIImage: { from: 'expo-image', name: 'ImageSource' },
            Unused: { from: 'unused-pkg', name: 'UnusedType' },
          },
        }
      );

      expect(result.warnings).toEqual([]);
      expect(result.source).toContain("import type { ImageRef, ImageSource } from 'expo-image';\n");
      expect(result.source).not.toContain('unused-pkg');
      expect(result.source).toContain('run(input: ImageRef): ImageSource;');
    });

    it('merges imported custom types into existing expo and react-native imports', () => {
      const result = render(
        {
          ...moduleWithMethod(
            { kind: 'ref', typeof: 'object', name: 'Color' },
            { kind: 'ref', typeof: 'object', name: 'CustomCore' }
          ),
          views: [
            {
              name: 'CardView',
              jsName: 'CardView',
              propsType: 'CardProps',
              accessLevel: 'public',
              file: FILE,
              props: [],
              events: [],
              functions: [],
              properties: [],
            },
          ],
        },
        MANIFEST,
        {
          types: {
            Color: { from: 'react-native', name: 'ColorValue' },
            CustomCore: { from: 'expo', name: 'EventSubscription' },
          },
        }
      );

      expect(result.warnings).toEqual([]);
      expect(result.source).toContain(
        "import { requireOptionalNative, type EventSubscription, type NativeModule } from 'expo';\n"
      );
      expect(result.source).toContain(
        "import type { ColorValue, HostInstance, ViewProps } from 'react-native';\n"
      );
      expect(result.source).toContain('run(input: ColorValue): EventSubscription;');
    });

    it('maps SharedRef<T> and unmodeled Swift types', () => {
      const result = render(
        moduleWithMethod(
          {
            kind: 'sharedRef',
            typeof: 'object',
            native: { kind: 'ref', typeof: 'object', name: 'UIImage' },
          },
          { kind: 'unknown', text: 'any Sendable' }
        ),
        MANIFEST,
        {
          types: {
            'SharedRef<UIImage>': { from: 'expo-image', name: 'ImageRef' },
            'any Sendable': 'Record<string, unknown>',
          },
        }
      );

      expect(result.warnings).toEqual([]);
      expect(result.source).toContain("import type { ImageRef } from 'expo-image';\n");
      expect(result.source).toContain('run(input: ImageRef): Record<string, unknown>;');
    });

    it('supports aliasing imported types with "as" and omits redundant aliases', () => {
      const result = render(
        {
          ...moduleWithMethod(
            { kind: 'ref', typeof: 'object', name: 'ExternalOptions' },
            { kind: 'ref', typeof: 'object', name: 'Asset' }
          ),
          records: [
            {
              name: 'Options',
              file: FILE,
              properties: [{ name: 'flag', type: Bool, optional: false, required: true }],
            },
          ],
        },
        MANIFEST,
        {
          types: {
            ExternalOptions: { from: 'other-pkg', name: 'Options', as: 'ExternalOptions' },
            Asset: { from: 'other-pkg', name: 'Asset', as: 'Asset' },
          },
        }
      );

      expect(result.warnings).toEqual([]);
      expect(result.source).toContain(
        "import type { Asset, Options as ExternalOptions } from 'other-pkg';\n"
      );
      expect(result.source).toContain('run(input: ExternalOptions): Asset;');
    });

    it('prefers local scanned declarations over custom mappings, and custom mappings over core types', () => {
      const result = render(
        {
          ...moduleWithMethod(
            { kind: 'ref', typeof: 'object', name: 'Options', refKind: 'record' },
            { kind: 'ref', typeof: 'object', name: 'TypedArray' }
          ),
          records: [
            {
              name: 'Options',
              file: FILE,
              properties: [{ name: 'flag', type: Bool, optional: false, required: true }],
            },
          ],
        },
        MANIFEST,
        {
          types: {
            Options: 'string',
            TypedArray: 'Uint8Array',
          },
        }
      );

      expect(result.warnings).toEqual([]);
      expect(result.source).toContain('run(input: Options): Uint8Array;');
      expect(result.source).not.toContain('TypedArray');
    });

    it('deduplicates identical imports referenced by multiple Swift types', () => {
      const result = render(
        moduleWithMethod(
          { kind: 'ref', typeof: 'object', name: 'UIImage' },
          {
            kind: 'sharedRef',
            typeof: 'object',
            native: { kind: 'ref', typeof: 'object', name: 'UIImage' },
          }
        ),
        MANIFEST,
        {
          types: {
            UIImage: { from: 'expo-image', name: 'ImageRef' },
            'SharedRef<UIImage>': { from: 'expo-image', name: 'ImageRef' },
          },
        }
      );

      expect(result.warnings).toEqual([]);
      expect(result.source).toContain("import type { ImageRef } from 'expo-image';\n");
      expect(result.source).toContain('run(input: ImageRef): ImageRef;');
    });

    it('warns and falls back to unknown when a custom import conflicts with a local declaration', () => {
      const result = render(
        {
          ...moduleWithMethod({ kind: 'ref', typeof: 'object', name: 'ExternalOptions' }),
          records: [
            {
              name: 'Options',
              file: FILE,
              properties: [{ name: 'flag', type: Bool, optional: false, required: true }],
            },
          ],
        },
        MANIFEST,
        {
          types: {
            ExternalOptions: { from: 'other-pkg', name: 'Options' },
          },
        }
      );

      expect(result.source).toContain('run(input: unknown): void;');
      expect(result.source).not.toContain('other-pkg');
      expect(result.warnings).toEqual([
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run(input)',
          message:
            "mapped type 'ExternalOptions' imports 'Options' from 'other-pkg', which conflicts with a declaration in this file; set \"as\" in typegen.types to alias it, rendered as unknown",
        },
      ]);
    });

    it('warns and falls back to unknown when two custom imports bind the same local name from different modules', () => {
      const result = render(
        moduleWithMethod(
          { kind: 'ref', typeof: 'object', name: 'First' },
          { kind: 'ref', typeof: 'object', name: 'Second' }
        ),
        MANIFEST,
        {
          types: {
            First: { from: 'pkg-a', name: 'Item' },
            Second: { from: 'pkg-b', name: 'Item' },
          },
        }
      );

      expect(result.source).toContain("import type { Item } from 'pkg-a';\n");
      expect(result.source).not.toContain('pkg-b');
      expect(result.source).toContain('run(input: Item): unknown;');
      expect(result.warnings).toEqual([
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run()',
          message:
            "mapped type 'Second' imports 'Item' from 'pkg-b', which conflicts with 'Item' imported from 'pkg-a'; set \"as\" in typegen.types to alias it, rendered as unknown",
        },
      ]);
    });

    it('warns and falls back to unknown when a custom import conflicts with a built-in import', () => {
      const result = render(
        moduleWithMethod({ kind: 'ref', typeof: 'object', name: 'OtherModule' }),
        MANIFEST,
        {
          types: {
            OtherModule: { from: 'other-pkg', name: 'NativeModule' },
          },
        }
      );

      expect(result.source).toContain('run(input: unknown): void;');
      expect(result.source).not.toContain('other-pkg');
      expect(result.warnings).toEqual([
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run(input)',
          message:
            "mapped type 'OtherModule' imports 'NativeModule' from 'other-pkg', which conflicts with 'NativeModule' imported from 'expo'; set \"as\" in typegen.types to alias it, rendered as unknown",
        },
      ]);
    });

    it('imports a default export when aliased with "as"', () => {
      const result = render(
        moduleWithMethod({ kind: 'ref', typeof: 'object', name: 'DefaultType' }),
        MANIFEST,
        {
          types: {
            DefaultType: { from: 'pkg-a', name: 'default', as: 'DefaultExport' },
          },
        }
      );

      expect(result.warnings).toEqual([]);
      expect(result.source).toContain("import type { default as DefaultExport } from 'pkg-a';\n");
      expect(result.source).toContain('run(input: DefaultExport): void;');
    });

    it('reserves NativePackage against custom imports when the package type will be emitted', () => {
      const result = render(
        moduleWithMethod({ kind: 'ref', typeof: 'object', name: 'ExternalPackage' }),
        MANIFEST,
        {
          types: {
            ExternalPackage: { from: 'other-pkg', name: 'NativePackage' },
          },
        }
      );

      expect(result.source).toContain('export type NativePackage = {');
      expect(result.source).toContain('run(input: unknown): void;');
      expect(result.source).not.toContain('other-pkg');
      expect(result.warnings).toEqual([
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run(input)',
          message:
            "mapped type 'ExternalPackage' imports 'NativePackage' from 'other-pkg', which conflicts with a declaration in this file; set \"as\" in typegen.types to alias it, rendered as unknown",
        },
      ]);
    });

    it('prevents duplicate TypedArray imports when another mapped type claims TypedArray first', () => {
      const result = render(
        moduleWithMethod(
          { kind: 'ref', typeof: 'object', name: 'OtherArr' },
          { kind: 'ref', typeof: 'object', name: 'TypedArray' }
        ),
        MANIFEST,
        {
          types: {
            OtherArr: { from: 'other-pkg', name: 'TypedArray' },
          },
        }
      );

      expect(result.source).toContain("import type { TypedArray } from 'other-pkg';\n");
      expect(result.source).not.toContain('type TypedArray');
      expect(result.source).toContain('run(input: TypedArray): unknown;');
      expect(result.warnings).toEqual([
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run()',
          message:
            "core type 'TypedArray' imports 'TypedArray' from 'expo', which conflicts with 'TypedArray' imported from 'other-pkg'; set \"as\" on the conflicting entry in typegen.types to alias it, rendered as unknown",
        },
      ]);
    });

    it('handles reserved view imports: merges matching react-native imports and warns on conflicts', () => {
      const withView = (paramType: TypeNode, returnType: TypeNode): SurfaceFixture => ({
        ...moduleWithMethod(paramType, returnType),
        views: [
          {
            name: 'CardView',
            jsName: 'CardView',
            propsType: 'CardProps',
            accessLevel: 'public',
            file: FILE,
            props: [],
            events: [],
            functions: [],
            properties: [],
          },
        ],
      });

      const result = render(
        withView(
          { kind: 'ref', typeof: 'object', name: 'NativeViewProps' },
          { kind: 'ref', typeof: 'object', name: 'OtherHostInstance' }
        ),
        MANIFEST,
        {
          types: {
            NativeViewProps: { from: 'react-native', name: 'ViewProps' },
            OtherHostInstance: { from: 'other-pkg', name: 'HostInstance' },
          },
        }
      );

      expect(result.source).toContain(
        "import type { HostInstance, ViewProps } from 'react-native';"
      );
      expect(result.source).not.toContain('other-pkg');
      expect(result.source).toContain('run(input: ViewProps): unknown;');
      expect(result.warnings).toEqual([
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run()',
          message:
            "mapped type 'OtherHostInstance' imports 'HostInstance' from 'other-pkg', which conflicts with 'HostInstance' imported from 'react-native'; set \"as\" in typegen.types to alias it, rendered as unknown",
        },
      ]);
    });

    it('prevents custom imports from shadowing generated global types unless aliased with "as"', () => {
      const result = render(
        moduleWithMethod(
          { kind: 'ref', typeof: 'object', name: 'OtherBuffer' },
          { kind: 'ref', typeof: 'object', name: 'ArrayBuffer' }
        ),
        MANIFEST,
        {
          types: {
            OtherBuffer: { from: 'other-pkg', name: 'ArrayBuffer' },
          },
        }
      );

      expect(result.source).not.toContain('other-pkg');
      expect(result.source).toContain('run(input: unknown): ArrayBuffer;');
      expect(result.warnings).toEqual([
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run(input)',
          message:
            "mapped type 'OtherBuffer' imports 'ArrayBuffer' from 'other-pkg', which shadows the global 'ArrayBuffer' type used in generated code; set \"as\" in typegen.types to alias it, rendered as unknown",
        },
      ]);

      const wrappers = render(
        moduleWithMethod(
          { kind: 'ref', typeof: 'object', name: 'CustomPromise' },
          { kind: 'ref', typeof: 'object', name: 'CustomRecord' }
        ),
        MANIFEST,
        {
          types: {
            CustomPromise: { from: 'other-pkg', name: 'Promise' },
            CustomRecord: { from: 'other-pkg', name: 'Record', as: 'OtherRecord' },
          },
        }
      );

      expect(wrappers.source).toContain(
        "import type { Record as OtherRecord } from 'other-pkg';\n"
      );
      expect(wrappers.source).toContain('run(input: unknown): OtherRecord;');
      expect(wrappers.warnings).toEqual([
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run(input)',
          message:
            "mapped type 'CustomPromise' imports 'Promise' from 'other-pkg', which shadows the global 'Promise' type used in generated code; set \"as\" in typegen.types to alias it, rendered as unknown",
        },
      ]);

      const iterators = render(
        moduleWithMethod(
          { kind: 'ref', typeof: 'object', name: 'CustomIterator' },
          { kind: 'ref', typeof: 'object', name: 'CustomSymbol' }
        ),
        MANIFEST,
        {
          types: {
            CustomIterator: { from: 'other-pkg', name: 'Iterator' },
            CustomSymbol: { from: 'other-pkg', name: 'Symbol' },
          },
        }
      );

      expect(iterators.source).not.toContain('other-pkg');
      expect(iterators.source).toContain('run(input: unknown): unknown;');
      expect(iterators.warnings).toEqual([
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run(input)',
          message:
            "mapped type 'CustomIterator' imports 'Iterator' from 'other-pkg', which shadows the global 'Iterator' type used in generated code; set \"as\" in typegen.types to alias it, rendered as unknown",
        },
        {
          kind: 'unknown',
          file: FILE,
          location: 'DemoModule.run()',
          message:
            "mapped type 'CustomSymbol' imports 'Symbol' from 'other-pkg', which shadows the global 'Symbol' type used in generated code; set \"as\" in typegen.types to alias it, rendered as unknown",
        },
      ]);
    });

    it('sorts import specifiers in deterministic code-unit order independent of locale', () => {
      const result = render(
        moduleWithMethod(
          { kind: 'ref', typeof: 'object', name: 'Lower' },
          { kind: 'ref', typeof: 'object', name: 'Upper' }
        ),
        MANIFEST,
        {
          types: {
            Lower: { from: './types', name: 'Lower' },
            Upper: { from: './Types', name: 'Upper' },
          },
        }
      );

      expect(result.warnings).toEqual([]);
      const upperIdx = result.source!.indexOf("from './Types';");
      const lowerIdx = result.source!.indexOf("from './types';");
      expect(upperIdx).toBeGreaterThan(-1);
      expect(upperIdx).toBeLessThan(lowerIdx);
    });

    it('parenthesizes mapped closures in @Union types and defaulted parameters before required ones', () => {
      const result = render(
        {
          ...emptySurface,
          unions: [
            {
              name: 'HandlerOrName',
              file: FILE,
              members: [
                { name: 'cb', type: { kind: 'ref', typeof: 'object', name: 'Callback' } },
                { name: 'name', type: Str },
              ],
            },
          ],
          modules: [
            {
              name: 'DemoModule',
              jsName: 'Demo',
              accessLevel: 'public',
              file: FILE,
              events: [],
              classes: [],
              properties: [],
              functions: [
                {
                  name: 'run',
                  jsName: 'run',
                  parameters: [
                    {
                      label: 'cb',
                      name: 'cb',
                      type: { kind: 'ref', typeof: 'object', name: 'Callback' },
                      optional: true,
                    },
                    { label: 'id', name: 'id', type: Int, optional: false },
                  ],
                  async: false,
                  throws: false,
                  static: false,
                },
              ],
            },
          ],
        },
        MANIFEST,
        {
          types: {
            Callback: '(x: number) => void',
          },
        }
      );

      expect(result.warnings).toEqual([]);
      expect(result.source).toContain(
        'export type HandlerOrName = ((x: number) => void) | string;'
      );
      expect(result.source).toContain(
        'run(cb: ((x: number) => void) | undefined, id: number): void;'
      );
    });
  });
});
