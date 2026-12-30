import type {
  Code,
  DefinedNativePlugin,
  NativeNodePath,
  NativeScope,
  PluginContext,
  SourceFragment,
} from 'noxcturnal';
import path from 'path';

import {
  expoPluginInput,
  resolveInputFilename,
  isPathInsideRoot,
  type Noxcturnal,
  type NoxcturnalTransformInput,
} from '../noxcturnal-transformer';

interface ExpoRouterExportState {
  input: NoxcturnalTransformInput;
  enabled: boolean;
  isLoaderBundle: boolean;
  isServer: boolean;
  loaderReference?: string;
  performConstantFolding: boolean;
  programScope?: NativeScope;
  namesByDeclaration?: Map<number, string[]>;
  removedSpecifierLocals: Set<string>;
  /** Loader bundle: non-loader exports. Each one stays as a local only if retained code uses it. */
  deferredExports: DeferredExport[];
  /** Removed code. Its references do not keep a declaration. */
  removedRanges: SourceRange[];
}

type SourceRange = { readonly start: number; readonly end: number };

interface DeferredExport {
  statement: { remove(): void; replaceWith(code: Code): void };
  /** The variable declaration kind, or `undefined` for a function declaration. */
  kind: string | undefined;
  declarations: {
    id: number;
    /** The declared name, or `undefined` for a destructuring pattern. */
    name: string | undefined;
    source: SourceFragment;
    range: SourceRange;
  }[];
}

function isRemovedSpecifier(state: ExpoRouterExportState, exported: string): boolean {
  return state.isLoaderBundle ? exported !== 'loader' : exported === 'loader';
}

export function createExpoRouterServerExportsPlugin(
  nox: Noxcturnal
): DefinedNativePlugin<ExpoRouterExportState> {
  return nox.defineNativePlugin<ExpoRouterExportState>({
    name: 'expo-router-server-exports',
    editEffect: 'bindings',
    contract: {
      metadata: { writes: ['loaderReference', 'performConstantFolding'] },
      queries: [{ bindings: [{}] }],
    },
    createState: (context) => {
      const input = expoPluginInput(context);
      const routerRootOption = input.options.customTransformOptions?.routerRoot;
      const routerRoot = typeof routerRootOption === 'string' ? decodeURI(routerRootOption) : 'app';
      const absoluteRouterRoot = path.isAbsolute(routerRoot)
        ? routerRoot
        : path.join(input.projectRoot, routerRoot);
      return {
        input,
        enabled: isPathInsideRoot(absoluteRouterRoot, resolveInputFilename(input)),
        isLoaderBundle: String(input.options.customTransformOptions?.isLoaderBundle) === 'true',
        isServer: input.options.customTransformOptions?.environment === 'node',
        performConstantFolding: false,
        removedSpecifierLocals: new Set(),
        deferredExports: [],
        removedRanges: [],
      };
    },
    visitors: [
      nox.defineVisitor('ExportDefaultDeclaration', {}, (exportPath, state) => {
        if (!state.enabled) return;
        if (!state.isLoaderBundle) return;
        exportPath.remove();
        state.removedRanges.push(exportPath);
        state.performConstantFolding = true;
      }),
      nox.defineVisitor(
        'ExportNamedDeclaration',
        {
          fields: ['source', 'exportKind'],
          scope: true,
          ancestry: {
            mode: 'parent',
            routes: {
              VariableDeclaration: {
                children: { declarations: { route: 'VariableDeclarator' } },
              },
            },
          },
          children: {
            declaration: {
              route: 'FunctionDeclaration|VariableDeclaration',
              fields: ['nodeKind', 'name', 'kind'],
              children: {
                declarations: {
                  route: 'VariableDeclarator',
                  children: {
                    id: {
                      route: 'Identifier|ObjectPattern|ArrayPattern',
                      fields: ['name'],
                    },
                  },
                },
              },
            },
            specifiers: { route: 'ExportSpecifier', fields: ['local', 'exported', 'exportKind'] },
          },
        },
        (exportPath, state) => {
          if (!state.enabled) return;
          if (exportPath.node.exportKind && exportPath.node.exportKind !== 'value') return;
          state.programScope ??= exportPath.scope.getProgramParent();
          const specifiers = exportPath.getChildList('specifiers');
          if (specifiers.length > 0) {
            const retained = specifiers.filter((specifier) => {
              if (specifier.node.exportKind !== 'value') return true;
              if (specifier.node.exported === 'loader') {
                state.loaderReference = resolveInputFilename(state.input);
              }
              return !isRemovedSpecifier(state, specifier.node.exported);
            });
            if (retained.length === specifiers.length) return;
            state.performConstantFolding = true;
            if (exportPath.node.source == null) {
              for (const specifier of specifiers) {
                if (retained.includes(specifier)) continue;
                state.removedRanges.push(specifier);
                if (typeof specifier.node.local === 'string') {
                  state.removedSpecifierLocals.add(specifier.node.local);
                }
              }
            }
            if (retained.length === 0) {
              exportPath.remove();
            } else {
              const source = exportPath.node.source;
              exportPath.replaceWith({
                kind: 'composite',
                parts: [
                  'export { ',
                  ...retained.flatMap((specifier, index) => [
                    ...(index === 0 ? [] : [', ']),
                    specifier.getSource(),
                  ]),
                  ' }',
                  ...(typeof source === 'string' ? [` from ${JSON.stringify(source)}`] : []),
                  ';',
                ],
              });
            }
            return;
          }
          if (exportPath.node.source) return;
          const declaration = exportPath.getChild('declaration');
          if (!declaration) return;
          if (declaration.node.type === 'Function') {
            const name = declaration.node.name;
            if (typeof name !== 'string') {
              throw declaration.buildCodeFrameError(
                'FunctionDeclaration route omitted its parsed declaration name'
              );
            }
            if (name === 'loader') {
              state.loaderReference = resolveInputFilename(state.input);
            }
            const remove = state.isLoaderBundle
              ? name !== 'loader'
              : name === 'loader' || (!state.isServer && name === 'generateMetadata');
            if (!remove) return;
            state.performConstantFolding = true;
            if (state.isLoaderBundle) {
              state.deferredExports.push({
                statement: exportPath,
                kind: undefined,
                declarations: [
                  {
                    id: declaration.id,
                    name,
                    source: declaration.getSource(),
                    range: { start: declaration.start, end: declaration.end },
                  },
                ],
              });
            } else {
              exportPath.remove();
              state.removedRanges.push(exportPath);
            }
            return;
          }
          if (declaration.node.type !== 'VariableDeclaration') return;
          const declarators = declaration.getChildList('declarations').map((declarator) => {
            const id = declarator.getChild('id');
            return {
              id: declarator.id,
              name: id?.node.type === 'Identifier' ? id.node.name : undefined,
              source: declarator.getSource(),
              range: { start: declarator.start, end: declarator.end },
            };
          });
          const retained = declarators.filter(({ name }) => {
            if (name === 'loader') {
              state.loaderReference = resolveInputFilename(state.input);
            }
            return state.isLoaderBundle
              ? name === 'loader'
              : name !== 'loader' && (state.isServer || name !== 'generateMetadata');
          });
          if (retained.length === declarators.length) return;
          state.performConstantFolding = true;
          const kind = declaration.node.kind;
          if (typeof kind !== 'string') {
            throw declaration.buildCodeFrameError(
              'VariableDeclaration route omitted its parsed declaration kind'
            );
          }
          if (state.isLoaderBundle) {
            state.deferredExports.push({ statement: exportPath, kind, declarations: declarators });
            return;
          }
          state.removedRanges.push(
            ...declarators
              .filter((declarator) => !retained.includes(declarator))
              .map(({ range }) => range)
          );
          if (retained.length === 0) {
            exportPath.remove();
          } else {
            exportPath.replaceWith({
              kind: 'composite',
              parts: [
                `export ${kind} `,
                ...retained.flatMap(({ source }, index) => [
                  ...(index === 0 ? [] : [', ']),
                  source,
                ]),
                ';',
              ],
            });
          }
        }
      ),
    ],
    post(context, state) {
      if (!state.enabled) return;
      removeUnusedDeclarations(context, state);
      if (state.loaderReference) {
        context.metadata.set('loaderReference', state.loaderReference);
      }
      if (state.performConstantFolding) {
        context.metadata.set('performConstantFolding', true);
      }
    },
  });
}

const isInsideRange = (range: SourceRange, reference: SourceRange) =>
  reference.start >= range.start && reference.end <= range.end;

/**
 * The names that the top-level declaration with `declarationId` declares. Only a destructuring
 * declarator needs this, so the binding query runs on first use.
 */
function declaredNames(
  context: PluginContext,
  state: ExpoRouterExportState,
  scope: NativeScope,
  declarationId: number
): readonly string[] {
  if (!state.namesByDeclaration) {
    state.namesByDeclaration = new Map();
    const { bindings } = context.query({ bindings: [{ scopeId: scope.id }] });
    for (const { name } of bindings) {
      const id = scope.getBinding(name)?.path?.id;
      if (id === undefined) continue;
      const names = state.namesByDeclaration.get(id) ?? [];
      names.push(name);
      state.namesByDeclaration.set(id, names);
    }
  }
  return state.namesByDeclaration.get(declarationId) ?? [];
}

function findTopLevelLocalDeclaration(scope: NativeScope, name: string): NativeNodePath | null {
  const declaration = scope.getBinding(name)?.path;
  if (!declaration) return null;
  if (declaration.type === 'Function' || declaration.type === 'Class') {
    return declaration.parent?.type === 'Program' ? declaration : null;
  }
  const statement = declaration.parentPath;
  return declaration.type === 'VariableDeclarator' &&
    statement?.type === 'VariableDeclaration' &&
    statement.parent?.type === 'Program'
    ? declaration
    : null;
}

/**
 * Removes the candidate declarations that no retained code uses. The candidates are the locals of
 * removed specifiers and, in a loader bundle, the non-loader exports. A candidate is used when code
 * outside every candidate refers to it, or when a used candidate does. This also removes candidates
 * that only refer to each other. A deferred export that stays loses its `export` keyword.
 */
function removeUnusedDeclarations(context: PluginContext, state: ExpoRouterExportState): void {
  const scope = state.programScope;
  if (!scope) return;
  const candidates = new Map<number, { names: readonly string[]; range: SourceRange }>();
  for (const { declarations } of state.deferredExports) {
    for (const { id, name, range } of declarations) {
      if (name === 'loader') continue;
      candidates.set(id, {
        names: name ? [name] : declaredNames(context, state, scope, id),
        range,
      });
    }
  }
  const removableLocals = new Map<number, NativeNodePath>();
  for (const name of state.removedSpecifierLocals) {
    const declaration = findTopLevelLocalDeclaration(scope, name);
    if (!declaration || candidates.has(declaration.id)) continue;
    removableLocals.set(declaration.id, declaration);
    const isDestructuring =
      declaration.type === 'VariableDeclarator' &&
      scope.getBinding(name)?.declaration?.parentId !== declaration.id;
    candidates.set(declaration.id, {
      names: isDestructuring ? declaredNames(context, state, scope, declaration.id) : [name],
      range: declaration,
    });
  }

  const used = new Set<number>();
  const isReferenceRetained = (reference: SourceRange) => {
    if (state.removedRanges.some((range) => isInsideRange(range, reference))) return false;
    for (const [id, { range }] of candidates) {
      if (isInsideRange(range, reference)) return used.has(id);
    }
    return true;
  };
  let hasChanged = true;
  while (hasChanged) {
    hasChanged = false;
    for (const [id, { names, range }] of candidates) {
      if (used.has(id)) continue;
      const isUsed = names.some((name) => {
        const binding = scope.getBinding(name);
        // Type references such as `typeof getData` are neither reads nor writes.
        return (
          !binding ||
          binding.references.some(
            (reference) =>
              (reference.read || reference.write) &&
              !isInsideRange(range, reference) &&
              isReferenceRetained(reference)
          )
        );
      });
      if (isUsed) {
        used.add(id);
        hasChanged = true;
      }
    }
  }

  for (const { statement, kind, declarations } of state.deferredExports) {
    const retained = declarations.filter(({ id, name }) => name === 'loader' || used.has(id));
    if (retained.length === 0) {
      statement.remove();
      continue;
    }
    // One statement for each declarator keeps the source order of the initializers.
    statement.replaceWith({
      kind: 'composite',
      parts: retained.flatMap(({ name, source }, index) => [
        ...(index === 0 ? [] : [' ']),
        ...(kind === undefined
          ? [source]
          : [`${name === 'loader' ? 'export ' : ''}${kind} `, source, ';']),
      ]),
    });
  }

  const removedDeclaratorIds = new Map<number, { statement: NativeNodePath; ids: Set<number> }>();
  for (const [id, declaration] of removableLocals) {
    if (used.has(id)) continue;
    if (declaration.type !== 'VariableDeclarator') {
      declaration.remove();
      continue;
    }
    const statement = declaration.parentPath!;
    const group = removedDeclaratorIds.get(statement.id) ?? { statement, ids: new Set() };
    group.ids.add(id);
    removedDeclaratorIds.set(statement.id, group);
  }
  for (const { statement, ids } of removedDeclaratorIds.values()) {
    removeDeclarators(statement, ids);
  }
}

function removeDeclarators(statement: NativeNodePath, declaratorIds: ReadonlySet<number>): void {
  const declarators = statement.getChildList('declarations');
  const retained = declarators.filter((declarator) => !declaratorIds.has(declarator.id));
  if (retained.length === 0) {
    statement.remove();
    return;
  }
  statement.replaceWith({
    kind: 'composite',
    parts: [
      statement.sourceText().slice(0, declarators[0]!.start - statement.start),
      ...retained.flatMap((declarator, index) => [
        ...(index === 0 ? [] : [', ']),
        declarator.getSource(),
      ]),
      ';',
    ],
  });
}
