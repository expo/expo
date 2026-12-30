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

type ServerDataLoadersState = PluginPass & {
  /**
   * Declarations that may become unused: the locals of removed specifiers and, in a loader bundle,
   * the non-loader exports. `Program.exit` removes each one that no retained code uses.
   */
  candidates: Set<NodePath>;
  /** Loader bundle: the export statements of candidates. */
  deferredExports: NodePath<t.ExportNamedDeclaration>[];
  /** The top-level bindings from before the first specifier removal. */
  bindings?: Record<string, Binding>;
};

export function serverDataLoadersPlugin(
  api: ConfigAPI & typeof import('@babel/core')
): PluginObj<ServerDataLoadersState> {
  const { types: t } = api;

  const routerAbsoluteRoot = api.caller(getExpoRouterAbsoluteAppRoot);
  const isLoaderBundle = api.caller(getIsLoaderBundle);

  return {
    name: 'expo-server-data-loaders',
    pre() {
      this.candidates = new Set();
      this.deferredExports = [];
    },
    visitor: {
      Program: {
        exit(_path, state) {
          if (state.candidates.size > 0) {
            removeUnusedDeclarations(t, state);
          }
        },
      },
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
            if (!path.node.source && specifier.isExportSpecifier()) {
              // Removing `export { x }` deletes the binding `x`, so copy the bindings first.
              state.bindings ??= { ...path.scope.bindings };
              const declaration = path.scope.getBinding(specifier.node.local.name)?.path;
              if (declaration && isTopLevelDeclaration(declaration)) {
                state.candidates.add(declaration);
              }
            }
            specifier.remove();
            removedCount++;
          });

          if (removedCount > 0) {
            markForConstantFolding(state);
            if (path.node.specifiers.length === 0) {
              path.remove();
            }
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
              // Client bundles: remove loader
              debug('Found and removed loader function declaration');
              markForConstantFolding(state);
              path.remove();
            }
            // Loader bundle: keep the loader
          } else if (name && isLoaderBundle) {
            debug('Loader bundle: deferring non-loader function declaration:', name);
            markForConstantFolding(state);
            state.candidates.add(path.get('declaration') as NodePath<t.FunctionDeclaration>);
            state.deferredExports.push(path);
          }
        }

        // Handles `export const loader = ...`
        if (t.isVariableDeclaration(declaration)) {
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
            const nonLoaderDeclarators = (
              path.get('declaration') as NodePath<t.VariableDeclaration>
            )
              .get('declarations')
              .filter((declarator) => {
                const id = declarator.node.id;
                return t.isIdentifier(id) && !isLoaderIdentifier(id.name);
              });
            if (nonLoaderDeclarators.length > 0) {
              debug('Loader bundle: deferring non-loader variable declarations');
              markForConstantFolding(state);
              nonLoaderDeclarators.forEach((declarator) => state.candidates.add(declarator));
              state.deferredExports.push(path);
            }
            return;
          }

          if (hasLoaderDeclaration) {
            debug('Found and removed loader variable declaration');
            markForConstantFolding(state);
            declaration.declarations = declaration.declarations.filter(
              (declarator) =>
                !t.isIdentifier(declarator.id) || !isLoaderIdentifier(declarator.id.name)
            );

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

/**
 * Removes the candidate declarations that no retained code uses, and edits the deferred exports.
 * A candidate is used when code outside every candidate refers to it, or when a used candidate
 * does. This also removes candidates that only refer to each other.
 */
function removeUnusedDeclarations(
  t: typeof import('@babel/core').types,
  state: ServerDataLoadersState
) {
  const { candidates } = state;
  const used = new Set<NodePath>();
  let hasChanged = true;
  while (hasChanged) {
    hasChanged = false;
    for (const declaration of candidates) {
      if (!used.has(declaration) && isDeclarationUsed(declaration, state, used)) {
        used.add(declaration);
        hasChanged = true;
      }
    }
  }

  for (const declaration of candidates) {
    if (!used.has(declaration) && isTopLevelDeclaration(declaration)) {
      declaration.remove();
    }
  }
  for (const exportPath of state.deferredExports) {
    const declaration = exportPath.get('declaration');
    if (declaration.isFunctionDeclaration()) {
      if (used.has(declaration)) {
        exportPath.replaceWith(declaration.node);
      } else {
        exportPath.remove();
      }
    } else if (declaration.isVariableDeclaration()) {
      // One statement for each declarator keeps the source order of the initializers.
      const statements = declaration.get('declarations').flatMap((declarator): t.Statement[] => {
        const local = t.variableDeclaration(declaration.node.kind, [declarator.node]);
        if (!candidates.has(declarator)) return [t.exportNamedDeclaration(local)];
        return used.has(declarator) ? [local] : [];
      });
      if (statements.length > 0) {
        exportPath.replaceWithMultiple(statements);
      } else {
        exportPath.remove();
      }
    }
  }
}

function isTopLevelDeclaration(declaration: NodePath): boolean {
  if (declaration.isFunctionDeclaration() || declaration.isClassDeclaration()) {
    return declaration.parentPath.isProgram();
  }
  return declaration.isVariableDeclarator() && !!declaration.parentPath.parentPath?.isProgram();
}

/**
 * Whether code that stays refers to any name that `declaration` declares. A reference counts when
 * it is not in removed code, and it is outside every candidate or inside a candidate in `used`.
 */
function isDeclarationUsed(
  declaration: NodePath,
  state: ServerDataLoadersState,
  used: ReadonlySet<NodePath>
): boolean {
  return Object.keys(declaration.getOuterBindingIdentifiers()).some((name) => {
    const binding = state.bindings?.[name] ?? declaration.scope.getBinding(name);
    if (!binding || binding.constantViolations.length > 0) return true;
    return binding.referencePaths.some((reference) => {
      // Babel records an `export` statement as a reference to the declaration inside it.
      if (reference.isDescendant(declaration) || declaration.isDescendant(reference)) return false;
      if (isTypeOnlyReference(reference)) return false;
      if (isDetached(reference)) return false;
      const owner = reference.find((ancestor) => state.candidates.has(ancestor));
      return !owner || used.has(owner);
    });
  });
}

/**
 * Whether `path` is no longer in the program. Other plugins remove and replace nodes, for example
 * type annotations, without marking the paths inside them as removed.
 */
function isDetached(path: NodePath): boolean {
  for (let current: NodePath | null = path; current; current = current.parentPath) {
    if (current.removed || !current.node) return true;
    const container = current.container as unknown as Record<string | number, unknown> | null;
    if (container && current.key != null && container[current.key] !== current.node) return true;
  }
  return false;
}

/** Type references such as `typeof getData` and `export type { getData }` are not uses. */
function isTypeOnlyReference(reference: NodePath): boolean {
  if (reference.findParent((ancestor) => ancestor.isTSType())) return true;
  const specifier = reference.parentPath;
  return (
    !!specifier?.isExportSpecifier() &&
    (specifier.node.exportKind === 'type' ||
      (specifier.parent as t.ExportNamedDeclaration).exportKind === 'type')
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
