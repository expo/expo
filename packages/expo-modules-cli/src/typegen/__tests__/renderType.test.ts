import type { TypeNode } from 'expo-modules-macros';

import { renderType, type RenderContext } from '../renderType';

const Bool: TypeNode = { kind: 'primitive', name: 'Bool', typeof: 'boolean' };
const Int: TypeNode = { kind: 'primitive', name: 'Int', typeof: 'number' };
const Double: TypeNode = { kind: 'primitive', name: 'Double', typeof: 'number' };
const Str: TypeNode = { kind: 'primitive', name: 'String', typeof: 'string' };

function makeContext(refs: Record<string, string> = {}) {
  const warnings: string[] = [];
  const kinds: string[] = [];
  const ctx: RenderContext = {
    resolveRef: (name) => refs[name],
    warn: (kind, message) => {
      kinds.push(kind);
      warnings.push(message);
    },
  };
  return { ctx, warnings, kinds };
}

describe(renderType, () => {
  it('renders an unlabeled tuple as a TypeScript tuple', () => {
    const { ctx, warnings } = makeContext();
    const node: TypeNode = { kind: 'tuple', typeof: 'object', elements: [Int, Str] };
    expect(renderType(node, ctx)).toBe('[number, string]');
    expect(warnings).toEqual([]);
  });

  it('renders an object node as an object type', () => {
    const { ctx, warnings } = makeContext();
    const node: TypeNode = {
      kind: 'object',
      typeof: 'object',
      properties: [
        { name: 'x', type: Double },
        { name: 'y', type: { kind: 'optional', typeof: 'number', wrapped: Double } },
      ],
    };
    expect(renderType(node, ctx)).toBe('{ x: number; y: number | null }');
    expect(warnings).toEqual([]);
  });

  it('renders an array of tuples without extra parentheses', () => {
    const { ctx } = makeContext();
    const tuple: TypeNode = { kind: 'tuple', typeof: 'object', elements: [Int, Int] };
    expect(renderType({ kind: 'array', typeof: 'object', element: tuple }, ctx)).toBe(
      '[number, number][]'
    );
  });

  it('maps primitives to their JS typeof', () => {
    const { ctx, warnings } = makeContext();
    expect(renderType(Bool, ctx)).toBe('boolean');
    expect(renderType(Int, ctx)).toBe('number');
    expect(renderType(Double, ctx)).toBe('number');
    expect(renderType(Str, ctx)).toBe('string');
    expect(warnings).toEqual([]);
  });

  it('renders a primitive with a typeof that has no TypeScript type as unknown and warns', () => {
    const { ctx, warnings } = makeContext();
    expect(renderType({ kind: 'primitive', name: 'Closure', typeof: 'function' }, ctx)).toBe(
      'unknown'
    );
    expect(warnings).toEqual([
      "primitive 'Closure' reported as typeof 'function' has no TypeScript type, rendered as unknown",
    ]);
  });

  it('renders optionals as a null union', () => {
    const { ctx } = makeContext();
    expect(renderType({ kind: 'optional', typeof: 'object', wrapped: Str }, ctx)).toBe(
      'string | null'
    );
  });

  it('parenthesizes an optional closure so null applies to the closure, not its result', () => {
    const { ctx } = makeContext();
    const closure: TypeNode = {
      kind: 'function',
      typeof: 'function',
      parameters: [Int],
      returns: Str,
      async: false,
      throws: false,
    };
    expect(renderType({ kind: 'optional', typeof: 'function', wrapped: closure }, ctx)).toBe(
      '((arg0: number) => string) | null'
    );
  });

  it('reports every unknown rendering under the unknown kind', () => {
    const { ctx, kinds } = makeContext();
    renderType({ kind: 'ref', typeof: 'object', name: 'Missing' }, ctx);
    renderType({ kind: 'unknown', text: '(Int, Int)' }, ctx);
    renderType({ kind: 'primitive', name: 'Closure', typeof: 'function' }, ctx);
    expect(kinds).toEqual(['unknown', 'unknown', 'unknown']);
  });

  it('renders arrays and parenthesizes union elements', () => {
    const { ctx } = makeContext();
    expect(renderType({ kind: 'array', typeof: 'object', element: Int }, ctx)).toBe('number[]');
    expect(
      renderType(
        {
          kind: 'array',
          typeof: 'object',
          element: { kind: 'optional', typeof: 'object', wrapped: Str },
        },
        ctx
      )
    ).toBe('(string | null)[]');
  });

  it('renders dictionaries as Record', () => {
    const { ctx } = makeContext();
    expect(renderType({ kind: 'dictionary', typeof: 'object', key: Str, value: Int }, ctx)).toBe(
      'Record<string, number>'
    );
  });

  it('renders promises', () => {
    const { ctx } = makeContext();
    expect(renderType({ kind: 'promise', typeof: 'object', value: Int }, ctx)).toBe(
      'Promise<number>'
    );
  });

  it('renders closures with positional argument names', () => {
    const { ctx } = makeContext();
    expect(
      renderType(
        {
          kind: 'function',
          typeof: 'function',
          parameters: [Int, Str],
          returns: Bool,
          async: false,
          throws: false,
        },
        ctx
      )
    ).toBe('(arg0: number, arg1: string) => boolean');
    expect(
      renderType(
        { kind: 'function', typeof: 'function', parameters: [Double], async: false, throws: false },
        ctx
      )
    ).toBe('(arg0: number) => void');
  });

  it('wraps an async closure result in a promise', () => {
    const { ctx } = makeContext();
    expect(
      renderType(
        {
          kind: 'function',
          typeof: 'function',
          parameters: [],
          returns: Int,
          async: true,
          throws: true,
        },
        ctx
      )
    ).toBe('() => Promise<number>');
    expect(
      renderType(
        { kind: 'function', typeof: 'function', parameters: [], async: true, throws: false },
        ctx
      )
    ).toBe('() => Promise<void>');
  });

  it('resolves refs to scanned types under their JS name', () => {
    const { ctx, warnings } = makeContext({ VideoPlayer: 'Player' });
    expect(renderType({ kind: 'ref', typeof: 'object', name: 'VideoPlayer' }, ctx)).toBe('Player');
    expect(warnings).toEqual([]);
  });

  it('renders an unresolved ref as unknown and warns', () => {
    const { ctx, warnings } = makeContext();
    expect(renderType({ kind: 'ref', typeof: 'object', name: 'PlaybackStatus' }, ctx)).toBe(
      'unknown'
    );
    expect(warnings).toEqual(["unresolved type 'PlaybackStatus' rendered as unknown"]);
  });

  it('renders a shared ref as unknown and warns with its lookup key', () => {
    const { ctx, warnings } = makeContext();
    const native: TypeNode = { kind: 'ref', typeof: 'object', name: 'UIImage' };
    expect(renderType({ kind: 'sharedRef', typeof: 'object', native }, ctx)).toBe('unknown');
    expect(warnings).toEqual(["unsupported type 'SharedRef<UIImage>' rendered as unknown"]);
  });

  it('resolves a shared ref through resolveRef by its native type or generic SharedRef key', () => {
    const native: TypeNode = { kind: 'ref', typeof: 'object', name: 'UIImage' };
    const node: TypeNode = { kind: 'sharedRef', typeof: 'object', native };

    const specific = makeContext({ 'SharedRef<UIImage>': 'ImageRef', SharedRef: 'GenericRef' });
    expect(renderType(node, specific.ctx)).toBe('ImageRef');
    expect(specific.warnings).toEqual([]);

    const generic = makeContext({ SharedRef: 'GenericRef' });
    expect(renderType(node, generic.ctx)).toBe('GenericRef');
    expect(generic.warnings).toEqual([]);

    const compound: TypeNode = {
      kind: 'sharedRef',
      typeof: 'object',
      native: {
        kind: 'array',
        typeof: 'object',
        element: { kind: 'optional', typeof: 'object', wrapped: native },
      },
    };
    const dictRef: TypeNode = {
      kind: 'sharedRef',
      typeof: 'object',
      native: { kind: 'dictionary', typeof: 'object', key: Str, value: native },
    };
    const tupleRef: TypeNode = {
      kind: 'sharedRef',
      typeof: 'object',
      native: { kind: 'tuple', typeof: 'object', elements: [Int, Str] },
    };
    const mapped = makeContext({
      'SharedRef<[UIImage?]>': 'ImageListRef',
      'SharedRef<[String: UIImage]>': 'ImageMapRef',
      'SharedRef<(Int, String)>': 'PairRef',
    });
    expect(renderType(compound, mapped.ctx)).toBe('ImageListRef');
    expect(renderType(dictRef, mapped.ctx)).toBe('ImageMapRef');
    expect(renderType(tupleRef, mapped.ctx)).toBe('PairRef');
    expect(mapped.warnings).toEqual([]);

    const unmapped = makeContext();
    expect(renderType(compound, unmapped.ctx)).toBe('unknown');
    expect(unmapped.warnings).toEqual([
      "unsupported type 'SharedRef<[UIImage?]>' rendered as unknown",
    ]);
  });

  it('renders an unmodeled type as unknown and warns', () => {
    const { ctx, warnings } = makeContext();
    expect(renderType({ kind: 'unknown', text: '(Int, Int)' }, ctx)).toBe('unknown');
    expect(warnings).toEqual(["unmodeled Swift type '(Int, Int)' rendered as unknown"]);
  });

  it('resolves an unmodeled type through resolveRef by its source text', () => {
    const { ctx, warnings } = makeContext({ 'any Sendable': 'unknown' });
    expect(renderType({ kind: 'unknown', text: 'any Sendable' }, ctx)).toBe('unknown');
    expect(warnings).toEqual([]);
  });

  it('parenthesizes mapped intersection types in arrays and mapped closures in optionals', () => {
    const { ctx } = makeContext({
      Combined: 'A & B',
      Callback: '(value: number) => void',
    });
    expect(
      renderType(
        {
          kind: 'array',
          typeof: 'object',
          element: { kind: 'ref', typeof: 'object', name: 'Combined' },
        },
        ctx
      )
    ).toBe('(A & B)[]');
    expect(
      renderType(
        {
          kind: 'optional',
          typeof: 'object',
          wrapped: { kind: 'ref', typeof: 'object', name: 'Callback' },
        },
        ctx
      )
    ).toBe('((value: number) => void) | null');
  });

  it('parenthesizes compact, string-literal, prefix, and conditional mapped types accurately', () => {
    const { ctx } = makeContext({
      CompactUnion: 'string|number',
      CompactIntersection: 'A&B',
      CompactClosure: '(x: number)=>void',
      ParenStringUnion: "'(' | ')'",
      AngleStringIntersection: "{ a: '<' } & { b: '>' }",
      ReadonlyArr: 'readonly number[]',
      KeyOfType: 'keyof Foo',
      ConditionalType: 'A extends B ? C : D',
      LeadingPipeUnion: "| 'a' | 'b'",
    });

    const arrayOf = (name: string) =>
      renderType(
        { kind: 'array', typeof: 'object', element: { kind: 'ref', typeof: 'object', name } },
        ctx
      );
    const optionalOf = (name: string) =>
      renderType(
        { kind: 'optional', typeof: 'object', wrapped: { kind: 'ref', typeof: 'object', name } },
        ctx
      );

    expect(arrayOf('CompactUnion')).toBe('(string|number)[]');
    expect(arrayOf('CompactIntersection')).toBe('(A&B)[]');
    expect(arrayOf('ParenStringUnion')).toBe("('(' | ')')[]");
    expect(arrayOf('AngleStringIntersection')).toBe("({ a: '<' } & { b: '>' })[]");
    expect(arrayOf('ReadonlyArr')).toBe('(readonly number[])[]');
    expect(arrayOf('KeyOfType')).toBe('(keyof Foo)[]');
    expect(arrayOf('ConditionalType')).toBe('(A extends B ? C : D)[]');

    expect(optionalOf('CompactClosure')).toBe('((x: number)=>void) | null');
    expect(optionalOf('ConditionalType')).toBe('(A extends B ? C : D) | null');
    expect(optionalOf('LeadingPipeUnion')).toBe("(| 'a' | 'b') | null");
  });
});
