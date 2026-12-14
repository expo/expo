/**
 * Copyright © 2024 650 Industries.
 */
import type { ConfigAPI, PluginObj } from '@babel/core';
import { relative as getRelativePath } from 'node:path';
import url from 'node:url';

import {
  getPossibleProjectRoot,
  getIsReactServer,
  isServerFunctionLocal,
  toPosixPath,
} from '../common';

export function reactClientReferencesPlugin(
  api: ConfigAPI & typeof import('@babel/core')
): PluginObj {
  const { template, types } = api;
  const isReactServer = api.caller(getIsReactServer);
  const possibleProjectRoot = api.caller(getPossibleProjectRoot);

  return {
    name: 'expo-client-references',
    visitor: {
      Program(path, state) {
        const isUseClient = path.node.directives.some(
          (directive: any) =>
            directive.value.value === 'use client' ||
            // Convert DOM Components to client proxies in React Server environments.
            directive.value.value === 'use dom'
        );
        // TODO: use server can be added to scopes inside of the file. https://github.com/facebook/react/blob/29fbf6f62625c4262035f931681c7b7822ca9843/packages/react-server-dom-webpack/src/ReactFlightWebpackNodeRegister.js#L55
        const isUseServer = path.node.directives.some(
          (directive: any) => directive.value.value === 'use server'
        );

        if (isUseClient && isUseServer) {
          throw path.buildCodeFrameError(
            'It\'s not possible to have both "use client" and "use server" directives in the same file.'
          );
        }

        if (!isUseClient && !isUseServer) {
          return;
        }

        const filePath = state.file.opts.filename;

        if (!filePath) {
          // This can happen in tests or systems that use Babel standalone.
          throw new Error('[Babel] Expected a filename to be set in the state');
        }

        const projectRoot = possibleProjectRoot || state.file.opts.root || '';

        // TODO: Replace with opaque paths in production.
        const outputKey = './' + toPosixPath(getRelativePath(projectRoot, filePath));
        // const outputKey = isProd
        //   ? './' + getRelativePath(projectRoot, filePath)
        //   : url.pathToFileURL(filePath).href;

        function iterateExports(callback: (exportName: string, path: any) => void, type: string) {
          const exportNames = new Set<string>();
          // Collect all of the exports
          path.traverse({
            ExportNamedDeclaration(exportPath) {
              // Exports inside a TypeScript namespace are not module exports.
              if (!exportPath.parentPath.isProgram() || exportPath.node.exportKind === 'type')
                return;
              if (exportPath.node.declaration) {
                if (exportPath.node.declaration.type === 'VariableDeclaration') {
                  exportPath.node.declaration.declarations.forEach((declaration) => {
                    if (declaration.id.type === 'Identifier') {
                      const exportName = declaration.id.name;
                      exportNames.add(exportName);
                      callback(exportName, exportPath);
                    } else if (isUseServer) {
                      // The "use server" transform registers each name of a destructured export.
                      for (const exportName of Object.keys(
                        types.getBindingIdentifiers(declaration.id)
                      )) {
                        exportNames.add(exportName);
                        callback(exportName, exportPath);
                      }
                    }
                  });
                } else if (exportPath.node.declaration.type === 'FunctionDeclaration') {
                  const exportName = exportPath.node.declaration.id?.name;
                  if (exportName) {
                    exportNames.add(exportName);
                    callback(exportName, exportPath);
                  }
                } else if (exportPath.node.declaration.type === 'ClassDeclaration') {
                  const exportName = exportPath.node.declaration.id?.name;
                  if (exportName) {
                    exportNames.add(exportName);
                    callback(exportName, exportPath);
                  }
                } else if (
                  isUseServer &&
                  (exportPath.node.declaration.type === 'TSEnumDeclaration' ||
                    exportPath.node.declaration.type === 'TSModuleDeclaration')
                ) {
                  // Enums and namespaces are values, unless they are ambient.
                  const { id, declare } = exportPath.node.declaration;
                  if (types.isIdentifier(id) && !declare) {
                    exportNames.add(id.name);
                    callback(id.name, exportPath);
                  }
                } else if (
                  ![
                    'InterfaceDeclaration',
                    'TSInterfaceDeclaration',
                    'TSTypeAliasDeclaration',
                    'TypeAlias',
                  ].includes(exportPath.node.declaration.type)
                ) {
                  // TODO: What is this type?
                  console.warn(
                    `[babel-preset-expo] Unsupported export specifier for "use ${type}":`,
                    exportPath.node.declaration.type
                  );
                }
              } else {
                exportPath.node.specifiers.forEach((specifier) => {
                  if ('exportKind' in specifier && specifier.exportKind === 'type') return;
                  if (
                    isUseServer &&
                    (specifier.type === 'ExportNamespaceSpecifier' ||
                      (specifier.type === 'ExportSpecifier' &&
                        !exportPath.node.source &&
                        !isServerFunctionLocal(path, specifier.local.name)))
                  ) {
                    // Module namespace objects and types are never React Server Functions.
                    return;
                  }
                  if (types.isIdentifier(specifier.exported)) {
                    const exportName = specifier.exported.name;
                    exportNames.add(exportName);
                    callback(exportName, exportPath);
                  } else if (isUseServer) {
                    // `export { a as "a-b" }`
                    exportNames.add(specifier.exported.value);
                    callback(specifier.exported.value, exportPath);
                  } else {
                    // TODO: What is this type?
                    console.warn(
                      `[babel-preset-expo] Unsupported export specifier for "use ${type}":`,
                      specifier
                    );
                  }
                });
              }
            },
            ExportDefaultDeclaration(exportPath) {
              const { declaration } = exportPath.node;
              if (
                isUseServer &&
                (types.isTSInterfaceDeclaration(declaration) ||
                  types.isTSDeclareFunction(declaration) ||
                  (types.isIdentifier(declaration) &&
                    !isServerFunctionLocal(path, declaration.name, { isDefault: true })))
              ) {
                // Module namespace objects and types are never React Server Functions.
                return;
              }
              exportNames.add('default');
              callback('default', exportPath);
            },
            ExportAllDeclaration(exportPath) {
              if (exportPath.node.source) {
                // exportNames.add('*');
                callback('*', exportPath);
              }
            },
          });

          return exportNames;
        }

        // File starts with "use client" directive.
        if (isUseServer) {
          if (isReactServer) {
            // The "use server" transform for react-server is in a different plugin.
            return;
          }

          // Assert that assignment to `module.exports` or `exports` is not allowed.
          path.traverse({
            AssignmentExpression(path) {
              if (
                types.isMemberExpression(path.node.left) &&
                'name' in path.node.left.object &&
                (path.node.left.object.name === 'module' ||
                  path.node.left.object.name === 'exports')
              ) {
                throw path.buildCodeFrameError(
                  'Assignment to `module.exports` or `exports` is not allowed in a "use server" file. Only async functions can be exported.'
                );
              }
            },
            // Also check Object.assign
            CallExpression(path) {
              if (
                types.isMemberExpression(path.node.callee) &&
                'name' in path.node.callee.property &&
                'name' in path.node.callee.object &&
                path.node.callee.property.name === 'assign' &&
                (path.node.callee.object.name === 'Object' ||
                  path.node.callee.object.name === 'exports')
              ) {
                throw path.buildCodeFrameError(
                  'Assignment to `module.exports` or `exports` is not allowed in a "use server" file. Only async functions can be exported.'
                );
              }
            },
          });

          // Handle "use server" in the client.

          const proxyModule = [
            `import { createServerReference } from 'react-server-dom-webpack/client';`,
            `import { callServerRSC } from 'expo-router/rsc/internal';`,
          ];

          const getProxy = (exportName: string) => {
            return `createServerReference(${JSON.stringify(`${outputKey}#${exportName}`)}, callServerRSC)`;
          };

          const pushProxy = (exportName: string, path: any) => {
            if (exportName === 'default') {
              proxyModule.push(`export default ${getProxy(exportName)};`);
            } else if (path.isExportAllDeclaration()) {
              throw path.buildCodeFrameError(
                'Re-exporting all modules is not supported in a "use server" file. Only async functions can be exported.'
              );
            } else if (types.isValidIdentifier(exportName)) {
              proxyModule.push(`export const ${exportName} = ${getProxy(exportName)};`);
            } else {
              // `export const` cannot declare a string or a reserved word, so export an alias.
              const reference = path.scope.generateUid('reference');
              proxyModule.push(
                `const ${reference} = ${getProxy(exportName)};`,
                `export { ${reference} as ${JSON.stringify(exportName)} };`
              );
            }
          };

          // We need to add all of the exports to support `export * from './module'` which iterates the keys of the module.
          // Collect all of the exports
          const proxyExports = iterateExports(pushProxy, 'client');

          // Clear the body
          path.node.body = [];
          path.node.directives = [];

          path.pushContainer('body', template.ast(proxyModule.join('\n')));

          assertExpoMetadata(state.file.metadata);

          state.file.metadata.reactServerExportNames = [...proxyExports];
          state.file.metadata.reactServerReference = url.pathToFileURL(filePath).href;
        } else if (isUseClient) {
          if (!isReactServer) {
            // Do nothing for "use client" on the client.
            return;
          }

          // HACK: Mock out the polyfill that doesn't run through the normal bundler pipeline.
          if (
            filePath.endsWith('@react-native/js-polyfills/console.js') ||
            filePath.endsWith('@react-native\\js-polyfills\\console.js')
          ) {
            // Clear the body
            path.node.body = [];
            path.node.directives = [];
            return;
          }

          // We need to add all of the exports to support `export * from './module'` which iterates the keys of the module.
          const proxyModule = [
            `const proxy = /*@__PURE__*/ require("react-server-dom-webpack/server").createClientModuleProxy(${JSON.stringify(
              outputKey
            )});`,
            `module.exports = proxy;`,
          ];

          const pushProxy = (exportName: string) => {
            if (exportName === 'default') {
              proxyModule.push(`export default require("react-server-dom-webpack/server").registerClientReference(function () {
                throw new Error(${JSON.stringify(
                  `Attempted to call the default export of ${filePath} from the server but it's on the client. ` +
                    `It's not possible to invoke a client function from the server, it can ` +
                    `only be rendered as a Component or passed to props of a Client Component.`
                )});
                }, ${JSON.stringify(outputKey)}, ${JSON.stringify(exportName)});`);
            } else if (exportName === '*') {
              // Do nothing because we have the top-level hack to inject module.exports.
            } else {
              proxyModule.push(`export const ${exportName} = require("react-server-dom-webpack/server").registerClientReference(function () {
                throw new Error(${JSON.stringify(
                  `Attempted to call ${exportName}() of ${filePath} from the server but ${exportName} is on the client. ` +
                    `It's not possible to invoke a client function from the server, it can ` +
                    `only be rendered as a Component or passed to props of a Client Component.`
                )});
                }, ${JSON.stringify(outputKey)}, ${JSON.stringify(exportName)});`);
            }
          };
          // TODO: How to handle `export * from './module'`?
          // TODO: How to handle module.exports, do we just assert that it isn't supported with server components?

          // Collect all of the exports
          const proxyExports = iterateExports(pushProxy, 'client');

          // Clear the body
          path.node.body = [];
          path.node.directives = [];

          path.pushContainer('body', template.ast(proxyModule.join('\n')));

          assertExpoMetadata(state.file.metadata);
          // Store the proxy export names for testing purposes.
          state.file.metadata.proxyExports = [...proxyExports];

          // Save the client reference in the metadata.
          state.file.metadata.reactClientReference = url.pathToFileURL(filePath).href;
        }
      },
    },
  };
}

function assertExpoMetadata(metadata: any): asserts metadata is {
  reactServerReference?: string;
  reactServerExportNames?: string[];
  reactClientReference?: string;
  proxyExports?: string[];
} {
  if (metadata && typeof metadata === 'object') {
    return;
  }
  throw new Error('Expected Babel state.file.metadata to be an object');
}
