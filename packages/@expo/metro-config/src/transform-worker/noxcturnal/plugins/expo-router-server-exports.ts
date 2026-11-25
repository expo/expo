import type { DefinedNativePlugin, NativeNodePath, NativeScope } from 'noxcturnal';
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
  /** Locals that a local `export { name as loader }` exports. */
  loaderSpecifierLocals: Set<string>;
  /** Declarators to remove, by statement, so that each statement gets one edit. */
  removedDeclarators: Map<number, { statement: NativeNodePath; declaratorIds: Set<number> }>;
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
      queries: [{ exports: true }],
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
        loaderSpecifierLocals: new Set(),
        removedDeclarators: new Map(),
      };
    },
    pre(context, state) {
      if (!state.enabled || !state.isLoaderBundle) return;
      const { exports } = context.query({ exports: true });
      const localExports = new Set(
        exports
          .filter(
            (node) =>
              node.type === 'ExportNamedDeclaration' &&
              node.source == null &&
              node.exportKind === 'value'
          )
          .map((node) => node.id)
      );
      for (const specifier of exports) {
        if (
          specifier.type === 'ExportSpecifier' &&
          specifier.parentId != null &&
          localExports.has(specifier.parentId) &&
          specifier.exportKind === 'value' &&
          specifier.exported === 'loader' &&
          typeof specifier.local === 'string'
        ) {
          state.loaderSpecifierLocals.add(specifier.local);
        }
      }
    },
    visitors: [
      nox.defineVisitor('ExportDefaultDeclaration', {}, (exportPath, state) => {
        if (!state.enabled) return;
        if (!state.isLoaderBundle) return;
        exportPath.remove();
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
              const removed = specifiers.filter((specifier) => !retained.includes(specifier));
              removeUnusedLocalDeclarations(
                exportPath.scope,
                removed.map((specifier) => specifier.node.local),
                removed,
                state.removedDeclarators
              );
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
            if (state.loaderSpecifierLocals.has(name)) {
              exportPath.replaceWith({ kind: 'composite', parts: [declaration.getSource()] });
            } else {
              exportPath.remove();
            }
            return;
          }
          if (declaration.node.type !== 'VariableDeclaration') return;
          const declarators = declaration.getChildList('declarations');
          const loaderLocalDeclaratorIds = new Set(
            [...state.loaderSpecifierLocals].map(
              (name) => exportPath.scope.getBinding(name)?.path?.id
            )
          );
          const unexported: (typeof declarators)[number][] = [];
          const retained = declarators.filter((declarator) => {
            const id = declarator.getChild('id');
            const name = id?.node.type === 'Identifier' ? id.node.name : undefined;
            if (name === 'loader') {
              state.loaderReference = resolveInputFilename(state.input);
            }
            const keep = state.isLoaderBundle
              ? name === 'loader'
              : name !== 'loader' && (state.isServer || name !== 'generateMetadata');
            if (!keep && loaderLocalDeclaratorIds.has(declarator.id)) {
              unexported.push(declarator);
            }
            return keep;
          });
          if (retained.length === declarators.length) return;
          state.performConstantFolding = true;
          if (retained.length === 0 && unexported.length === 0) {
            exportPath.remove();
            return;
          }
          const kind = declaration.node.kind;
          if (typeof kind !== 'string') {
            throw declaration.buildCodeFrameError(
              'VariableDeclaration route omitted its parsed declaration kind'
            );
          }
          const statement = (prefix: string, list: typeof declarators) =>
            list.length === 0
              ? []
              : [
                  `${prefix}${kind} `,
                  ...list.flatMap((declarator, index) => [
                    ...(index === 0 ? [] : [', ']),
                    declarator.getSource(),
                  ]),
                  ';',
                ];
          exportPath.replaceWith({
            kind: 'composite',
            parts: [
              ...statement('', unexported),
              ...(unexported.length > 0 && retained.length > 0 ? [' '] : []),
              ...statement('export ', retained),
            ],
          });
        }
      ),
    ],
    post(context, state) {
      if (!state.enabled) return;
      for (const { statement, declaratorIds } of state.removedDeclarators.values()) {
        removeDeclarators(statement, declaratorIds);
      }
      if (state.loaderReference) {
        context.metadata.set('loaderReference', state.loaderReference);
      }
      if (state.performConstantFolding) {
        context.metadata.set('performConstantFolding', true);
      }
    },
  });
}

type SourceRange = { readonly start: number; readonly end: number };

function removeUnusedLocalDeclarations(
  scope: NativeScope,
  names: readonly unknown[],
  removedSpecifiers: readonly SourceRange[],
  removedDeclaratorsByStatement: ExpoRouterExportState['removedDeclarators']
): void {
  for (const name of new Set(names)) {
    const declaration = findUnusedTopLevelDeclaration(scope, name, removedSpecifiers);
    if (!declaration) continue;
    if (declaration.type !== 'VariableDeclarator') {
      declaration.remove();
      continue;
    }
    const statement = declaration.parentPath!;
    const group = removedDeclaratorsByStatement.get(statement.id) ?? {
      statement,
      declaratorIds: new Set<number>(),
    };
    group.declaratorIds.add(declaration.id);
    removedDeclaratorsByStatement.set(statement.id, group);
  }
}

/**
 * Returns the function, class, or single-name variable declarator of `name` when it is
 * declared at the top level and only the removed specifiers refer to it.
 */
function findUnusedTopLevelDeclaration(
  scope: NativeScope,
  name: unknown,
  removedSpecifiers: readonly SourceRange[]
): NativeNodePath | null {
  if (typeof name !== 'string') return null;
  const binding = scope.getBinding(name);
  const declaration = binding?.path;
  if (!binding || !declaration) return null;
  const isInside = (range: SourceRange, reference: SourceRange) =>
    reference.start >= range.start && reference.end <= range.end;
  // Type references such as `typeof getData` are neither reads nor writes.
  const isUsed = binding.references.some(
    (reference) =>
      (reference.read || reference.write) &&
      !isInside(declaration, reference) &&
      !removedSpecifiers.some((specifier) => isInside(specifier, reference))
  );
  if (isUsed) return null;
  if (declaration.type === 'Function' || declaration.type === 'Class') {
    return declaration.parent?.type === 'Program' ? declaration : null;
  }
  const statement = declaration.parentPath;
  const isSingleNameDeclarator =
    declaration.type === 'VariableDeclarator' && binding.declaration?.parentId === declaration.id;
  if (
    !isSingleNameDeclarator ||
    statement?.type !== 'VariableDeclaration' ||
    statement.parent?.type !== 'Program'
  ) {
    return null;
  }
  return declaration;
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
