/** Words that cannot name a parameter or variable, even though they may name a member. */
const RESERVED_WORDS = new Set([
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'null',
  'package',
  'private',
  'protected',
  'public',
  'return',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
]);

/**
 * A Swift identifier without the backticks that let a reserved word name a declaration
 * (`` `default` ``). The scanner reports names as written, and the backticks are not part of the name.
 */
export function stripBackticks(name: string): string {
  return name.length > 2 && name.startsWith('`') && name.endsWith('`') ? name.slice(1, -1) : name;
}

/** Whether `name` can appear unquoted as a TypeScript identifier (ASCII letters, digits, `_`, `$`). */
export function isIdentifier(name: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name);
}

/** Names that strict mode code, such as a module or a class body, cannot bind. */
const STRICT_MODE_RESTRICTED = new Set(['arguments', 'eval']);

/** TypeScript type keywords that cannot bind a usable type reference in type positions. */
const TYPE_KEYWORDS = new Set([
  'any',
  'bigint',
  'boolean',
  'infer',
  'intrinsic',
  'keyof',
  'never',
  'number',
  'object',
  'readonly',
  'string',
  'symbol',
  'undefined',
  'unique',
  'unknown',
]);

/**
 * Whether `name` can bind a local type identifier in a TypeScript module (a valid identifier, not
 * a reserved word, not a strict-mode restricted binding such as `arguments` or `eval`, and not a
 * TypeScript type keyword).
 */
export function isBindingIdentifier(name: string): boolean {
  return (
    isIdentifier(name) &&
    !RESERVED_WORDS.has(name) &&
    !TYPE_KEYWORDS.has(name) &&
    !STRICT_MODE_RESTRICTED.has(name)
  );
}

/** A class or type member name: as is when it is an identifier, quoted as a string literal otherwise. */
export function memberName(name: string): string {
  return isIdentifier(name) ? name : JSON.stringify(name);
}

/**
 * A parameter name that TypeScript accepts. A reserved word, and a name that strict mode code can't
 * bind (`arguments`, `eval`), gets a trailing underscore, and a name that is not an identifier at all
 * falls back to a positional name.
 */
function parameterName(name: string, index: number): string {
  if (RESERVED_WORDS.has(name) || STRICT_MODE_RESTRICTED.has(name)) {
    return `${name}_`;
  }
  return isIdentifier(name) ? name : `arg${index}`;
}

/**
 * The `parameterName` of each parameter in a list, each one unique, because strict mode code can't
 * repeat a parameter name. A parameter whose name an earlier one has, such as a second `_`, gets a
 * positional name.
 */
export function parameterNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name, index) => {
    let unique = parameterName(name, index);
    if (used.has(unique)) {
      unique = `arg${index}`;
    }
    while (used.has(unique)) {
      unique += '_';
    }
    used.add(unique);
    return unique;
  });
}
