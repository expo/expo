// Intention: Catch restricted dependencies that no-restricted-imports misses in require() calls.
// Decision: Check only direct require() calls with string literals. Local bindings can mean
// something else, and dynamic arguments may depend on runtime values.

import restrictedImports from './restricted-imports.json' with { type: 'json' };

const restrictions = restrictedImports.map(({ regex, message }) => ({
  pattern: new RegExp(regex),
  message,
}));

/** @type {import('./index.js').Rule} */
const noRestrictedRequire = {
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        const source = node.arguments[0];
        if (
          callee.type !== 'Identifier' ||
          callee.name !== 'require' ||
          source?.type !== 'Literal' ||
          typeof source.value !== 'string'
        ) {
          return;
        }
        const name = source.value;
        const restriction = restrictions.find(({ pattern }) => pattern.test(name));
        if (!restriction) {
          return;
        }

        // A CommonJS require may be unresolved when the file has no Node globals.
        const scope = context.sourceCode.getScope(callee);
        const reference = scope.references.find((ref) => ref.identifier === callee);
        if (!reference?.resolved?.defs.length) {
          context.report({ node: source, message: restriction.message });
        }
      },
    };
  },
};

export default noRestrictedRequire;
