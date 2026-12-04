import type { DefinedNativePlugin, NativeNodePath, NodePathView } from 'noxcturnal';

import type { Noxcturnal } from '../noxcturnal-transformer';

// Keep these in sync with babel-preset-expo's environment-restricted-imports plugin.
const MESSAGES = {
  'server-only': "Importing 'server-only' module is not allowed in a client component.",
  'client-only':
    'Importing \'client-only\' module is not allowed in a React server bundle. Add the "use client" directive to this file or one of the parent modules to allow importing this module.',
};

export function createEnvironmentRestrictedImportsPlugin(
  nox: Noxcturnal,
  forbidden: 'server-only' | 'client-only',
  skip: (context: { pluginData: unknown }) => boolean = () => false
): DefinedNativePlugin {
  const reject = (
    path: NodePathView & Pick<NativeNodePath, 'buildCodeFrameError'>,
    source: unknown
  ) => {
    if (source === forbidden && !skip(path.context)) {
      throw path.buildCodeFrameError(MESSAGES[forbidden]);
    }
  };
  return nox.defineNativePlugin({
    name: `expo-environment-restricted-imports-${forbidden}`,
    visitors: [
      nox.defineVisitor('ImportDeclaration', { fields: ['source'] }, (path) =>
        reject(path, path.node.source)
      ),
      nox.defineVisitor('ExportAllDeclaration', { fields: ['source'] }, (path) =>
        reject(path, path.node.source)
      ),
      nox.defineVisitor('ExportNamedDeclaration', { fields: ['source'] }, (path) =>
        reject(path, path.node.source)
      ),
      nox.defineVisitor(
        'CallExpression',
        {
          fields: ['calleeName', 'staticArgument', 'argumentCount'],
          children: {
            callee: { route: 'Expression', fields: ['memberPath', 'name'] },
          },
        },
        (call) => {
          if (call.node.argumentCount < 1 || call.node.staticArgument !== forbidden) return;
          const calleePath = call.getChild('callee', { filter: true });
          const callee = String(
            call.node.calleeName ?? calleePath?.node.memberPath ?? calleePath?.node.name ?? ''
          );
          const allowed =
            (calleePath?.node.type === 'Identifier' && callee === 'require') ||
            (calleePath?.node.type !== 'Identifier' &&
              ['resolveWeak', 'importAll', 'importDefault'].some(
                (property) => callee === property || callee.endsWith(`.${property}`)
              ));
          if (allowed) reject(call, call.node.staticArgument);
        }
      ),
      nox.defineVisitor(
        'ImportExpression',
        {
          children: {
            source: { route: 'StringLiteral', fields: ['value'] },
          },
        },
        (importPath) =>
          reject(importPath, importPath.getChild('source', { filter: true })?.node.value)
      ),
    ],
  });
}
