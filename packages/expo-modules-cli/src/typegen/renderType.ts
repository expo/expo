import { parse } from '@babel/parser';
import type { TSType } from '@babel/types';
import type { JSType, TypeNode } from 'expo-modules-macros';

/** The TypeScript type for each `typeof` a primitive can report. `function` has none. */
const PRIMITIVE_TYPES: Partial<Record<JSType, string>> = {
  boolean: 'boolean',
  number: 'number',
  string: 'string',
  bigint: 'bigint',
  symbol: 'symbol',
  undefined: 'undefined',
  object: 'object',
};

/**
 * What a warning is about: a type rendered as `unknown`, a type loosened to a wider one such as
 * `number` or `never`, a declaration or member skipped, or an events map inlined into its class.
 */
export type RenderWarningKind = 'unknown' | 'loosened' | 'skipped' | 'inlined';

export type RenderContext = {
  /** Maps a Swift type name to the TS name of a scanned record, shared object, or module. */
  resolveRef(name: string): string | undefined;
  /** Receives each gap the renderer had to paper over, with its kind and a message. */
  warn(kind: RenderWarningKind, message: string): void;
};

/**
 * Renders a scanner `TypeNode` as TypeScript source. Anything the scanner could not model, or a
 * reference to a type it did not scan, becomes `unknown` and is reported through `ctx.warn` so the
 * gap stays visible instead of silently loosening the generated API.
 */
export function renderType(node: TypeNode, ctx: RenderContext): string {
  switch (node.kind) {
    case 'primitive': {
      const type = PRIMITIVE_TYPES[node.typeof];
      if (type) {
        return type;
      }
      ctx.warn(
        'unknown',
        `primitive '${node.name}' reported as typeof '${node.typeof}' has no TypeScript type, rendered as unknown`
      );
      return 'unknown';
    }
    case 'optional': {
      // `| null` would otherwise bind to a closure's result type instead of the closure itself.
      const wrapped = renderType(node.wrapped, ctx);
      return `${node.wrapped.kind === 'function' ? `(${wrapped})` : wrapForUnion(wrapped)} | null`;
    }
    case 'array': {
      const element = renderType(node.element, ctx);
      return `${needsArrayParens(element) ? `(${element})` : element}[]`;
    }
    case 'dictionary':
      return `Record<${renderType(node.key, ctx)}, ${renderType(node.value, ctx)}>`;
    case 'promise':
      return `Promise<${renderType(node.value, ctx)}>`;
    case 'tuple':
      return `[${node.elements.map((element) => renderType(element, ctx)).join(', ')}]`;
    case 'object':
      return `{ ${node.properties.map((property) => `${property.name}: ${renderType(property.type, ctx)}`).join('; ')} }`;
    case 'function': {
      // Closure parameters carry types only, so they get positional names.
      const parameters = node.parameters
        .map((parameter, index) => `arg${index}: ${renderType(parameter, ctx)}`)
        .join(', ');
      return `(${parameters}) => ${renderReturnType(node.returns, node.async, ctx)}`;
    }
    case 'ref': {
      const resolved = ctx.resolveRef(node.name);
      if (resolved) {
        return resolved;
      }
      ctx.warn('unknown', `unresolved type '${node.name}' rendered as unknown`);
      return 'unknown';
    }
    case 'sharedRef': {
      const key = `SharedRef<${swiftSpelling(node.native)}>`;
      const resolved = ctx.resolveRef(key) ?? ctx.resolveRef('SharedRef');
      if (resolved) {
        return resolved;
      }
      ctx.warn('unknown', `unsupported type '${key}' rendered as unknown`);
      return 'unknown';
    }
    case 'unknown': {
      const resolved = ctx.resolveRef(node.text);
      if (resolved) {
        return resolved;
      }
      ctx.warn('unknown', `unmodeled Swift type '${node.text}' rendered as unknown`);
      return 'unknown';
    }
  }
}

/**
 * Reconstructs the Swift type spelling of a scanner `TypeNode` so `SharedRef<T>` lookups and
 * warnings name the exact wrapped native type (for example `SharedRef<[UIImage]>`).
 */
function swiftSpelling(node: TypeNode): string {
  switch (node.kind) {
    case 'ref':
    case 'primitive':
      return node.name;
    case 'unknown':
      return node.text;
    case 'optional': {
      const inner = swiftSpelling(node.wrapped);
      return node.wrapped.kind === 'function' ? `(${inner})?` : `${inner}?`;
    }
    case 'array':
      return `[${swiftSpelling(node.element)}]`;
    case 'dictionary':
      return `[${swiftSpelling(node.key)}: ${swiftSpelling(node.value)}]`;
    case 'promise':
      return `Promise<${swiftSpelling(node.value)}>`;
    case 'tuple':
      return node.name ?? `(${node.elements.map(swiftSpelling).join(', ')})`;
    case 'object':
      return (
        node.name ??
        `(${node.properties.map((property) => `${property.name}: ${swiftSpelling(property.type)}`).join(', ')})`
      );
    case 'function': {
      const params = node.parameters.map(swiftSpelling).join(', ');
      const effects = [node.async ? 'async' : '', node.throws ? 'throws' : '']
        .filter(Boolean)
        .join(' ');
      const result = node.returns ? swiftSpelling(node.returns) : 'Void';
      return `(${params})${effects ? ` ${effects}` : ''} -> ${result}`;
    }
    case 'sharedRef':
      return `SharedRef<${swiftSpelling(node.native)}>`;
  }
}

/**
 * Renders a function's result: `void` when absent, and wrapped in a promise for an async function
 * unless the declared result already is one.
 */
export function renderReturnType(
  returns: TypeNode | undefined,
  isAsync: boolean,
  ctx: RenderContext
): string {
  const result = returns ? renderType(returns, ctx) : 'void';
  if (isAsync && returns?.kind !== 'promise') {
    return `Promise<${result}>`;
  }
  return result;
}

/** AST node kinds with lower precedence than `T[]` in TypeScript's type grammar. */
const ARRAY_ELEMENT_PARENS_TYPES = new Set<TSType['type']>([
  'TSUnionType',
  'TSIntersectionType',
  'TSFunctionType',
  'TSConstructorType',
  'TSConditionalType',
  'TSTypeOperator',
  'TSInferType',
  'TSTypePredicate',
]);

/** AST node kinds with lower precedence than `A | B` in TypeScript's type grammar. */
const UNION_MEMBER_PARENS_TYPES = new Set<TSType['type']>([
  'TSFunctionType',
  'TSConstructorType',
  'TSConditionalType',
  'TSInferType',
  'TSTypePredicate',
]);

/**
 * Parses a single TypeScript type expression with no comments or extra statements, returning its
 * AST node or `null` when invalid.
 */
export function parseTypeAnnotation(text: string): TSType | null {
  try {
    const ast = parse(`type _ = ${text}\n;`, {
      sourceType: 'module',
      plugins: ['typescript'],
    });
    if (ast.program.body.length !== 1 || (ast.comments?.length ?? 0) > 0) {
      return null;
    }
    const statement = ast.program.body[0];
    return statement?.type === 'TSTypeAliasDeclaration' ? statement.typeAnnotation : null;
  } catch {
    return null;
  }
}

/**
 * Parenthesizes `rendered` when its top-level precedence is lower than a union member (`|`), or
 * when it is a union written with a leading `|` (which would otherwise emit `A | | B`).
 */
export function wrapForUnion(rendered: string): string {
  const node = parseTypeAnnotation(rendered);
  if (!node) {
    return rendered;
  }
  const needsParens =
    UNION_MEMBER_PARENS_TYPES.has(node.type) ||
    (node.type === 'TSUnionType' && rendered.trimStart().startsWith('|'));
  return needsParens ? `(${rendered})` : rendered;
}

/** Whether `rendered` needs parentheses before an array suffix (`[]`). */
function needsArrayParens(rendered: string): boolean {
  const node = parseTypeAnnotation(rendered);
  return node !== null && ARRAY_ELEMENT_PARENS_TYPES.has(node.type);
}
