/**
 * Copyright © 2025 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type { ConfigAPI, NodePath, types as t, PluginObj, PluginPass } from '@babel/core';

import { getExpoRouterAbsoluteAppRoot, getIsLoaderBundle, toPosixPath } from '../common';

const debug = require('debug')('expo:babel:server-data-loaders');

const LOADER_EXPORT_NAME = 'loader';

type Binding = NonNullable<ReturnType<NodePath['scope']['getBinding']>>;

export function serverDataLoadersPlugin(api: ConfigAPI & typeof import('@babel/core')): PluginObj {
  const { types: t } = api;

  const routerAbsoluteRoot = api.caller(getExpoRouterAbsoluteAppRoot);
  const isLoaderBundle = api.caller(getIsLoaderBundle);

  return {
    name: 'expo-server-data-loaders',
    visitor: {
      ExportDefaultDeclaration(path, state) {
        // Early exit if file is not within the `app/` directory
        if (
          !routerAbsoluteRoot ||
          !isInAppDirectory(state.file.opts.filename ?? '', routerAbsoluteRoot)
        ) {
          return;
        }

        // Only remove default exports in loader-only bundles
        if (!isLoaderBundle) {
          return;
        }

        debug('Loader bundle: removing default export from', state.file.opts.filename);
        markForConstantFolding(state);
        path.remove();
      },

      ExportNamedDeclaration(path, state) {
        // Early exit if file is not within the `app/` directory
        if (
          !routerAbsoluteRoot ||
          !isInAppDirectory(state.file.opts.filename ?? '', routerAbsoluteRoot)
        ) {
          debug('Skipping file outside app directory:', state.file.opts.filename);
          return;
        }

        debug(
          `Processing ${isLoaderBundle ? 'loader' : 'client'} bundle:`,
          state.file.opts.filename
        );

        const { declaration, specifiers } = path.node;

        // Is this a type export like `export type Foo`?
        if (path.node.exportKind === 'type') {
          return;
        }

        if (specifiers.length > 0) {
          // Read local bindings first. Babel drops the binding named by `exported` on removal.
          const removedLocals = new Set<Binding>();
          let removedCount = 0;
          path.get('specifiers').forEach((specifier) => {
            if (specifier.isExportSpecifier() && specifier.node.exportKind === 'type') {
              return;
            }
            const exported = specifier.node.exported;
            const isLoader =
              specifier.isExportSpecifier() &&
              isLoaderIdentifier(t.isIdentifier(exported) ? exported.name : exported.value);
            if (isLoader) {
              markWithLoaderReference(state);
            }
            if (isLoader === isLoaderBundle) {
              return;
            }
            debug('Removing export specifier:', specifier.toString());
            const local =
              !path.node.source && specifier.isExportSpecifier()
                ? path.scope.getBinding(specifier.node.local.name)
                : undefined;
            if (local) {
              removedLocals.add(local);
            }
            specifier.remove();
            removedCount++;
          });

          if (removedCount > 0) {
            markForConstantFolding(state);
            if (path.node.specifiers.length === 0) {
              path.remove();
            }
            removedLocals.forEach(removeUnusedLocalDeclaration);
          }
          return;
        }

        // Handles `export function loader() { ... }`
        if (t.isFunctionDeclaration(declaration)) {
          const name = declaration.id?.name;
          if (name && isLoaderIdentifier(name)) {
            // Mark the file as having a loader (for all bundle types)
            markWithLoaderReference(state);

            if (!isLoaderBundle) {
              debug('Found and removed loader function declaration');
              markForConstantFolding(state);
              path.remove();
            }
            // Loader bundle: keep the loader
          } else if (name && isLoaderBundle) {
            markForConstantFolding(state);
            if (isExportedAsLoader(path, name)) {
              path.replaceWith(declaration);
            } else {
              debug('Loader bundle: removing non-loader function declaration:', name);
              path.remove();
            }
          }
        }

        // Handles `export const loader = ...`
        if (t.isVariableDeclaration(declaration)) {
          let hasModified = false;

          // Check if any declaration is a loader
          const hasLoaderDeclaration = declaration.declarations.some(
            (declarator: t.VariableDeclarator) => {
              const name = t.isIdentifier(declarator.id) ? declarator.id.name : null;
              return name && isLoaderIdentifier(name);
            }
          );

          // Mark the file as having a loader (for all bundle types)
          if (hasLoaderDeclaration) {
            markWithLoaderReference(state);
          }

          if (isLoaderBundle) {
            // Loader bundle: keep only loader declarations, remove others
            const localDeclarators: t.VariableDeclarator[] = [];
            declaration.declarations = declaration.declarations.filter(
              (declarator: t.VariableDeclarator) => {
                const name = t.isIdentifier(declarator.id) ? declarator.id.name : null;
                if (name && !isLoaderIdentifier(name)) {
                  hasModified = true;
                  if (isExportedAsLoader(path, name)) {
                    localDeclarators.push(declarator);
                  } else {
                    debug('Loader bundle: removing non-loader variable declaration:', name);
                  }
                  return false;
                }
                return true;
              }
            );
            if (localDeclarators.length > 0) {
              path.insertBefore(t.variableDeclaration(declaration.kind, localDeclarators));
            }
          } else {
            declaration.declarations = declaration.declarations.filter(
              (declarator: t.VariableDeclarator) => {
                const name = t.isIdentifier(declarator.id) ? declarator.id.name : null;
                if (name && isLoaderIdentifier(name)) {
                  debug('Found and removed loader variable declaration');
                  hasModified = true;
                  return false;
                }
                return true;
              }
            );
          }

          if (hasModified) {
            markForConstantFolding(state);

            // If all declarations were removed, remove the export
            if (declaration.declarations.length === 0) {
              path.remove();
            }
          }
        }
      },
    },
  };
}

function removeUnusedLocalDeclaration(binding: Binding) {
  if (binding.constantViolations.length > 0) {
    return;
  }
  const declaration = binding.path;
  const isUsed = binding.referencePaths.some(
    (reference) =>
      !reference.find((ancestor) => ancestor.removed) &&
      !reference.findParent((ancestor) => ancestor.isTSType()) &&
      !reference.isDescendant(declaration)
  );
  if (isUsed) {
    return;
  }

  if (declaration.isFunctionDeclaration() || declaration.isClassDeclaration()) {
    if (declaration.parentPath.isProgram()) {
      declaration.remove();
    }
  } else if (declaration.isVariableDeclarator() && declaration.get('id').isIdentifier()) {
    const variableDeclaration = declaration.parentPath as NodePath<t.VariableDeclaration>;
    if (!variableDeclaration.parentPath.isProgram()) {
      return;
    }
    if (variableDeclaration.node.declarations.length === 1) {
      variableDeclaration.remove();
    } else {
      declaration.remove();
    }
  }
}

/** Whether a local `export { name as loader }` in the same file exports `name`. */
function isExportedAsLoader(path: NodePath, name: string): boolean {
  const program = path.findParent((ancestor) => ancestor.isProgram()) as NodePath<t.Program>;
  return program.node.body.some(
    (statement) =>
      statement.type === 'ExportNamedDeclaration' &&
      !statement.source &&
      statement.exportKind !== 'type' &&
      statement.specifiers.some(
        (specifier) =>
          specifier.type === 'ExportSpecifier' &&
          specifier.exportKind !== 'type' &&
          specifier.local.name === name &&
          isLoaderIdentifier(
            specifier.exported.type === 'Identifier'
              ? specifier.exported.name
              : specifier.exported.value
          )
      )
  );
}

/**
 * Checks if identifier name is `loader`
 */
function isLoaderIdentifier(name: string): boolean {
  return name === LOADER_EXPORT_NAME;
}

function assertExpoMetadata(metadata: any): asserts metadata is {
  performConstantFolding?: boolean;
  loaderReference?: string;
} {
  if (metadata && typeof metadata === 'object') {
    return;
  }
  throw new Error('Expected Babel state.file.metadata to be an object');
}

/**
 * Check if file is within the `app/` directory
 */
function isInAppDirectory(filePath: string, routerRoot: string) {
  const normalizedFilePath = toPosixPath(filePath);
  const normalizedAppRoot = toPosixPath(routerRoot);
  return normalizedFilePath.startsWith(normalizedAppRoot + '/');
}

/**
 * Marks a file for Metro's constant folding. This will work for both development and production bundles.
 *
 * @see packages/@expo/metro-config/src/transform-worker/metro-transform-worker.ts#transformJS
 */
function markForConstantFolding(state: PluginPass) {
  assertExpoMetadata(state.file.metadata);
  state.file.metadata.performConstantFolding = true;
}

/**
 * Sets the `loaderReference` metadata to the file path. This is used to collect all modules with
 * loaders in the Metro serializer.
 */
function markWithLoaderReference(state: PluginPass) {
  assertExpoMetadata(state.file.metadata);
  state.file.metadata.loaderReference = state.file.opts.filename ?? undefined;
}
