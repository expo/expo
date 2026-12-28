import type { DefinedNativePlugin, NativeNodePath, TypedVisitorHandler } from 'noxcturnal';

import {
  metroPluginData,
  type MetroLiveModule,
  type MetroLiveInterop,
  type MetroLiveBindingsState,
  type Noxcturnal,
} from '../noxcturnal-transformer';
import { isIgnoredRequire } from './inline-requires';
import { nativeRequireCall, registerNativeEsmDependency } from './metro-dependency';

const referenceContract = {
  ancestry: {
    mode: 'findParent',
    routes: {
      CallExpression: { children: { callee: { route: 'Expression' } } },
      ObjectProperty: { fields: ['shorthand'] },
      TaggedTemplateExpression: {},
    },
  },
} as const;
type ReferencePath = Parameters<
  Extract<
    TypedVisitorHandler<'ReferencedIdentifier', typeof referenceContract, unknown>,
    (...args: any[]) => void
  >
>[0];
interface LiveBindingsState extends MetroLiveBindingsState {
  defaultHelper: string;
  namespaceHelper: string;
  referencePaths: Map<number, ReferencePath>;
  referenceRewrites: Map<number, { local: string; expression: string }>;
}

export function createMetroLiveBindingsPlugin(
  nox: Noxcturnal,
  liveBindings = true,
  sourceOnly = false
): DefinedNativePlugin<LiveBindingsState> {
  const generateUid = (scope: { generateUid(name: string): string }, input: string) => {
    let name = input.replace(/[^$0-9A-Z_a-z]/g, '-').replace(/^[-0-9]+/, '');
    name = name.replace(/[-\s]+(.)?/g, (_match, next: string | undefined) =>
      next ? next.toUpperCase() : ''
    );
    if (!/^[$A-Z_a-z]/.test(name)) name = `_${name}`;
    name = (name || '_').replace(/^_+/, '').replace(/\d+$/g, '');
    return scope.generateUid(name);
  };
  const property = (object: string, name: string) =>
    nox.isIdentifierName(name) ? `${object}.${name}` : `${object}[${JSON.stringify(name)}]`;
  const exportsName = (context: { pluginData: unknown }) => {
    const { normalizePseudoGlobals, pseudoGlobals } = metroPluginData(context);
    return normalizePseudoGlobals ? pseudoGlobals.exports : 'exports';
  };
  const liveExport = (name: string, expression: string, target = 'exports') =>
    `Object.defineProperty(${target}, ${JSON.stringify(name)}, { enumerable: true, get: function () { return ${expression}; } });`;
  const exportValue = (name: string, expression: string, target = 'exports') =>
    liveBindings
      ? liveExport(name, expression, target)
      : name === '__proto__'
        ? `Object.defineProperty(${target}, "__proto__", {enumerable:true, configurable:true, writable:true, value:${expression}});`
        : `${property(target, name)} = ${expression};`;
  const defaultInterop = (name: string) => `function ${name}(e) {
  return e && e.__esModule ? e : { default: e };
}`;
  const namespaceInterop = (name: string) => `function ${name}(e) {
  if (e && e.__esModule) return e;
  var n = {};
  if (e) Object.keys(e).forEach(function (k) {
    if (k === 'default') return;
    var d = Object.getOwnPropertyDescriptor(e, k);
    Object.defineProperty(n, k, d.get ? d : {
      enumerable: true,
      get: function () { return e[k]; }
    });
  });
  n.default = e;
  return n;
}`;

  const shouldDeferInterop = (source: string, context: { pluginData: unknown }) =>
    liveBindings && sourceOnly && !isIgnoredRequire(context, source);

  const interopCache = ({ local, init }: MetroLiveInterop) => `${local} || (${local} = ${init})`;

  const interopRead = (interop: MetroLiveInterop) =>
    interop.getter ? `(${interop.getter}())` : interop.local;

  const getInterop = (
    path: Pick<NativeNodePath, 'context' | 'scope'>,
    module: MetroLiveModule,
    kind: MetroLiveInterop['kind'],
    helper: string,
    local?: string
  ): MetroLiveInterop => {
    const key = kind === 'default-interop' ? 'defaultInterop' : 'namespaceInterop';
    let interop = module[key];
    if (!interop) {
      const base = kind === 'default-interop' ? module.requiredLocal : module.source;
      // A lazy wrapper is already a safe place for the source import. Avoid creating
      // a temporary binding just for the inliner to move it back into the getter.
      const lazy = shouldDeferInterop(module.source, path.context);
      interop = {
        kind,
        local: local ?? generateUid(path.scope.getProgramParent(), base),
        init: `${helper}(${lazy ? module.requireCall : module.requiredLocal})`,
        lazy,
      };
      module[key] = interop;
      module.afterImport.push(interop);
      // A direct re-export already has a getter. Wait for a second reader before
      // generating a shared function, regardless of the order of imports and exports.
      if (local == null) return interop;
    }
    if (interop.lazy && !interop.getter) {
      interop.getter = path.scope.getProgramParent().generateUid('get_' + interop.local);
    }
    return interop;
  };

  const sourceImport = (source: string, kind = '') =>
    `(__noxcturnalImport${kind}(${JSON.stringify(source)}))`;
  const requireCall = (
    path: Pick<NativeNodePath, 'context' | 'getLocation' | 'unsupported'>,
    source: string
  ): string => {
    if (sourceOnly) return sourceImport(source);
    const { shared } = metroPluginData(path.context);
    const dependencyState = shared.state;
    if (!dependencyState) return path.unsupported('missing-shared-dependency-state');
    const dependency = registerNativeEsmDependency(dependencyState, source);
    return nativeRequireCall(dependencyState, dependency.index, source);
  };

  return nox.defineNativePlugin<LiveBindingsState>({
    name: 'metro-native-import-export-live-bindings',
    contract: {
      syntax: {
        anyOf: [
          'ImportDeclaration',
          'ExportNamedDeclaration',
          'ExportDefaultDeclaration',
          'ExportAllDeclaration',
        ],
      },
    },
    createState: () => ({
      sawEsm: false,
      defaultHelper: '',
      namespaceHelper: '',
      referencePaths: new Map(),
      referenceRewrites: new Map(),
      modules: new Map(),
      importedBindings: new Map(),
      legacyImports: [],
      legacyDefaultExports: [],
      legacyExportAll: false,
      exportStatements: [],
      deferredExports: [],
    }),
    post(context, state) {
      const { collectOnly } = metroPluginData(context);
      if (collectOnly || !state.sawEsm) return;
      const moduleOrder: MetroLiveModule[] = [];
      for (const module of state.modules.values()) {
        if (module) moduleOrder.push(module);
      }
      for (const [id, { local, expression }] of state.referenceRewrites) {
        const path = state.referencePaths.get(id);
        if (!path) throw new Error(`Missing native import reference ${id}`);
        const parent = path.parentPath;
        let calleeParent = parent;
        let calleeId = path.id;
        while (calleeParent?.node.type === 'ParenthesizedExpression') {
          calleeId = calleeParent.id;
          calleeParent = calleeParent.parentPath;
        }
        const isCallee =
          (calleeParent?.node.type === 'CallExpression' &&
            calleeParent.getChild('callee', { filter: true })?.id === calleeId) ||
          calleeParent?.node.type === 'TaggedTemplateExpression';
        const replacement = isCallee
          ? `(0, ${expression})`
          : parent?.node.type === 'ObjectProperty' && parent.node.shorthand
            ? `${local === '__proto__' ? '["__proto__"]' : local}: ${expression}`
            : expression;
        path.replaceWith({ code: replacement, mapping: 'anchor-boundaries' });
      }
      const target = exportsName(context);
      const trailingExports: string[] = [];

      for (const deferred of state.deferredExports) {
        if (deferred.kind === 'declaration') {
          const statement =
            (!liveBindings || deferred.assign) && deferred.name !== '__proto__'
              ? `${target}.${deferred.name} = ${deferred.name};`
              : exportValue(deferred.name, deferred.name, target);
          if (liveBindings) state.exportStatements.push(statement);
          else trailingExports.push(statement);
          continue;
        }
        const expression = state.importedBindings.get(deferred.local) ?? deferred.local;
        for (const module of moduleOrder) {
          const defaultRead = module.defaultInterop && interopRead(module.defaultInterop);
          const usesDefault =
            defaultRead != null &&
            (expression === defaultRead || expression.startsWith(`${defaultRead}.`));
          const usesNamespace =
            module.namespaceInterop && expression === interopRead(module.namespaceInterop);
          if (usesDefault) module.defaultReferenced = true;
          else if (usesNamespace) module.namespaceReferenced = true;
          else if (expression.startsWith(`${module.requiredLocal}.`))
            module.requiredLocalReferenced = true;
        }
        const statement = exportValue(deferred.exported, expression, target);
        if (liveBindings) state.exportStatements.push(statement);
        else if (sourceOnly && deferred.exported === 'default')
          state.legacyDefaultExports.push(statement);
        else trailingExports.push(statement);
      }
      const preamble: string[] = [];
      if (
        state.legacyExportAll ||
        state.legacyDefaultExports.length > 0 ||
        state.exportStatements.length > 0 ||
        trailingExports.length > 0 ||
        moduleOrder.some((module) =>
          module.afterImport.some((operation) => operation.kind === 'statement')
        )
      ) {
        preamble.push(`Object.defineProperty(${target}, '__esModule', { value: true });`);
      }
      const emittedInterops = new Set<'default' | 'namespace'>();
      for (const module of moduleOrder) {
        for (const operation of module.afterImport) {
          const interop =
            operation.kind === 'default-interop'
              ? 'default'
              : operation.kind === 'namespace-interop'
                ? 'namespace'
                : null;
          if (
            interop != null &&
            !emittedInterops.has(interop) &&
            (interop === 'default' ? module.defaultReferenced : module.namespaceReferenced)
          ) {
            emittedInterops.add(interop);
            preamble.push(
              interop === 'default'
                ? defaultInterop(state.defaultHelper)
                : namespaceInterop(state.namespaceHelper)
            );
          }
        }
      }
      preamble.push(...state.legacyImports);
      // Resolve direct re-exports once all readers of each wrapper are known.
      const exportStatements = liveBindings ? preamble : [];
      for (const statement of state.exportStatements) {
        if (typeof statement === 'string') {
          exportStatements.push(statement);
        } else {
          const { exported, interop } = statement;
          const read =
            interop.lazy && !interop.getter ? `(${interopCache(interop)})` : interopRead(interop);
          exportStatements.push(
            exportValue(
              exported,
              interop.kind === 'default-interop' ? property(read, 'default') : read,
              target
            )
          );
        }
      }
      for (const module of moduleOrder) {
        if (
          !module.requiredLocalReferenced &&
          !module.defaultReferenced &&
          !module.namespaceReferenced
        ) {
          if (module.sideEffectImport) preamble.push(`${module.requireCall};`);
          continue;
        }
        const lazy = shouldDeferInterop(module.source, context);
        if (module.requiredLocalReferenced || !lazy) {
          preamble.push(`var ${module.requiredLocal} = ${module.requireCall};`);
        }
        if (module.explicitSideEffect && lazy && !module.exportAll) {
          preamble.push(`${module.requireCall};`);
        }
        for (const operation of module.afterImport) {
          if (operation.kind === 'statement') {
            preamble.push(operation.code);
          } else if (
            operation.kind === 'default-interop'
              ? module.defaultReferenced
              : module.namespaceReferenced
          ) {
            const { local, init, lazy, getter } = operation;
            if (!lazy) {
              preamble.push(`var ${local} = ${init};`);
            } else {
              // Discard partial exports cached by a cyclic read during the eager require.
              const reset = module.explicitSideEffect || module.exportAll ? ' = null' : '';
              preamble.push(`var ${local}${reset};`);
              if (getter) {
                preamble.push(`function ${getter}() { return ${interopCache(operation)}; }`);
              }
            }
          }
        }
      }
      if (!liveBindings) {
        trailingExports.unshift(...exportStatements);
        trailingExports.push(...state.legacyDefaultExports);
      }
      if (preamble.length > 0) {
        context.prependToProgram(preamble.join('\n'));
      }
      if (trailingExports.length > 0) {
        context.appendToProgram(trailingExports.join('\n'));
      }
    },
    visitors: [
      nox.defineVisitor('Program', { scope: true }, (program, state) => {
        state.defaultHelper = program.scope.generateUid('interopDefault');
        state.namespaceHelper = program.scope.generateUid('interopNamespace');
      }),
      nox.defineVisitor('ReferencedIdentifier', referenceContract, (path, state) => {
        state.referencePaths.set(path.id, path);
      }),
      nox.defineVisitor(
        'ImportDeclaration',
        {
          fields: ['source', 'importKind'],
          scope: true,
          ancestry: { mode: 'parent' },
          children: {
            specifiers: {
              route: 'ImportSpecifier|ImportDefaultSpecifier|ImportNamespaceSpecifier',
              fields: ['local', 'imported', 'importKind'],
            },
          },
        },
        (importPath, state) => {
          const { collectOnly, shared } = metroPluginData(importPath.context);
          state.sawEsm = true;
          if (importPath.node.importKind && importPath.node.importKind !== 'value') {
            if (!collectOnly) importPath.remove();
            return;
          }
          const source = importPath.node.source;
          if (collectOnly) {
            const dependencyState = shared.state;
            if (!dependencyState) importPath.unsupported('missing-shared-dependency-state');
            registerNativeEsmDependency(
              dependencyState!,
              source,
              importPath
                .getChildList('specifiers', { filter: true })
                .map((specifier) =>
                  specifier.node.type === 'ImportNamespaceSpecifier'
                    ? '*'
                    : specifier.node.type === 'ImportDefaultSpecifier'
                      ? 'default'
                      : String(specifier.node.imported)
                )
            );
            return;
          }
          const specifiers = importPath.getChildList('specifiers', { filter: true });
          const valueSpecifiers = specifiers.filter(
            (specifier) =>
              specifier.node.type !== 'ImportSpecifier' ||
              !specifier.node.importKind ||
              specifier.node.importKind === 'value'
          );
          if (specifiers.length > 0 && valueSpecifiers.length === 0) {
            importPath.remove();
            return;
          }
          if (
            sourceOnly &&
            !liveBindings &&
            metroPluginData(importPath.context).input.config.unstable_disableModuleWrapping !== true
          ) {
            if (specifiers.length === 0)
              state.legacyImports.push(`${requireCall(importPath, source)};`);
            const named = valueSpecifiers.filter(
              (specifier) =>
                specifier.node.type === 'ImportSpecifier' && specifier.node.imported !== 'default'
            );
            const shared =
              named.length > 1
                ? generateUid(importPath.scope.getProgramParent(), source)
                : undefined;
            if (shared) {
              state.legacyImports.push(
                `var ${shared} = ${requireCall(importPath, source)}, ${named.map((specifier) => `${specifier.node.local} = ${shared}[${JSON.stringify(specifier.node.imported)}]`).join(', ')};`
              );
            }
            for (const specifier of valueSpecifiers) {
              const local = String(specifier.node.local);
              state.importedBindings.set(local, local);
              if (specifier.node.type === 'ImportNamespaceSpecifier') {
                state.legacyImports.push(`var ${local} = ${sourceImport(source, 'All')};`);
              } else if (
                specifier.node.type === 'ImportDefaultSpecifier' ||
                specifier.node.imported === 'default'
              ) {
                state.legacyImports.push(`var ${local} = ${sourceImport(source, 'Default')};`);
              } else if (!shared) {
                state.legacyImports.push(
                  `var ${local} = ${requireCall(importPath, source)}[${JSON.stringify(specifier.node.imported)}];`
                );
              }
            }
            importPath.remove();
            return;
          }
          const bindings = new Map(
            importPath.scope
              .getBindings(valueSpecifiers.map((specifier) => String(specifier.node.local)))
              .map((binding) => [binding.name, binding])
          );
          const performConstantFolding =
            importPath.context.metadata.get('performConstantFolding') === true;
          if (
            performConstantFolding &&
            valueSpecifiers.length > 0 &&
            valueSpecifiers.every(
              (specifier) => bindings.get(String(specifier.node.local))?.references.length === 0
            )
          ) {
            // A later import or re-export can still load this module at its first import position.
            if (!state.modules.has(source)) state.modules.set(source, undefined);
            importPath.remove();
            return;
          }
          let module = state.modules.get(source);
          if (!module) {
            const requiredLocal = generateUid(importPath.scope.getProgramParent(), source);
            module = {
              source,
              requiredLocal,
              requireCall: requireCall(importPath, source),
              afterImport: [],
              exportAll: false,
              requiredLocalReferenced: false,
              defaultReferenced: false,
              namespaceReferenced: false,
              sideEffectImport: !performConstantFolding,
            };
            state.modules.set(source, module);
          }
          if (specifiers.length === 0) {
            module.sideEffectImport = true;
            module.explicitSideEffect = true;
          }
          for (const specifier of specifiers) {
            if (
              specifier.node.type === 'ImportSpecifier' &&
              specifier.node.importKind &&
              specifier.node.importKind !== 'value'
            ) {
              continue;
            }
            const local = String(specifier.node.local);
            const binding = bindings.get(local);
            if (!binding) importPath.unsupported(`missing-import-binding:${local}`);
            // An unused alias must not force a direct re-export to allocate a shared getter.
            if (liveBindings && sourceOnly && !binding?.references.length) continue;
            const requiredLocal = module.requiredLocal;
            let expression: string;
            if (specifier.node.type === 'ImportNamespaceSpecifier') {
              expression = interopRead(
                getInterop(importPath, module, 'namespace-interop', state.namespaceHelper, local)
              );
            } else {
              const imported =
                specifier.node.type === 'ImportDefaultSpecifier'
                  ? 'default'
                  : String(specifier.node.imported);
              if (imported === 'default') {
                const interop = getInterop(
                  importPath,
                  module,
                  'default-interop',
                  state.defaultHelper,
                  local
                );
                expression = property(interopRead(interop), 'default');
              } else {
                if (liveBindings) {
                  expression = property(requiredLocal, imported);
                } else {
                  expression = local;
                  module.afterImport.push({
                    kind: 'statement',
                    code: `var ${local} = ${property(requiredLocal, imported)};`,
                  });
                }
              }
            }
            state.importedBindings.set(local, expression);
            for (const reference of binding?.references ?? []) {
              if (specifier.node.type === 'ImportNamespaceSpecifier') {
                module.namespaceReferenced = true;
              } else if (
                specifier.node.type === 'ImportDefaultSpecifier' ||
                String(specifier.node.imported) === 'default'
              ) {
                module.defaultReferenced = true;
              } else {
                module.requiredLocalReferenced = true;
              }
              if (reference.parentType === 'ExportSpecifier') continue;
              if (expression === local) continue;
              state.referenceRewrites.set(reference.id, { local, expression });
            }
          }
          importPath.remove();
        }
      ),
      nox.defineVisitor(
        'ExportNamedDeclaration',
        {
          fields: ['source', 'exportKind'],
          scope: true,
          controlFlow: ['nested-traverse'],
          nested: [
            nox.defineVisitor('Identifier', { fields: ['name', 'binding'], scope: true }, () => {}),
          ],
          children: {
            declaration: { route: 'Declaration', fields: ['name', 'nodeKind'] },
            specifiers: {
              route: 'ExportSpecifier',
              fields: ['local', 'exported', 'exportKind'],
            },
          },
        },
        (exportPath, state) => {
          const { collectOnly, shared } = metroPluginData(exportPath.context);
          state.sawEsm = true;
          if (exportPath.node.exportKind && exportPath.node.exportKind !== 'value') {
            if (!collectOnly) exportPath.remove();
            return;
          }
          if (exportPath.node.source) {
            const source = exportPath.node.source;
            const exportSpecifiers = exportPath.getChildList('specifiers', { filter: true });
            const valueExportSpecifiers = exportSpecifiers.filter(
              (specifier) => !specifier.node.exportKind || specifier.node.exportKind === 'value'
            );
            if (collectOnly) {
              const dependencyState = shared.state;
              if (!dependencyState) exportPath.unsupported('missing-shared-dependency-state');
              registerNativeEsmDependency(
                dependencyState!,
                source,
                exportSpecifiers.map((specifier) => String(specifier.node.local))
              );
              return;
            }
            if (exportSpecifiers.length > 0 && valueExportSpecifiers.length === 0) {
              exportPath.remove();
              return;
            }
            if (
              sourceOnly &&
              !liveBindings &&
              metroPluginData(exportPath.context).input.config.unstable_disableModuleWrapping !==
                true
            ) {
              if (exportSpecifiers.length === 0)
                state.legacyImports.push(`${requireCall(exportPath, source)};`);
              for (const specifier of valueExportSpecifiers) {
                const imported = String(specifier.node.local);
                const local = generateUid(exportPath.scope.getProgramParent(), imported);
                const expression =
                  imported === 'default'
                    ? sourceImport(source, 'Default')
                    : `${requireCall(exportPath, source)}[${JSON.stringify(imported)}]`;
                state.legacyImports.push(`var ${local} = ${expression};`);
                state.exportStatements.push(
                  exportValue(
                    String(specifier.node.exported),
                    local,
                    exportsName(exportPath.context)
                  )
                );
              }
              exportPath.remove();
              return;
            }
            let module = state.modules.get(source);
            if (!module) {
              const requiredLocal = generateUid(exportPath.scope.getProgramParent(), source);
              module = {
                source,
                requiredLocal,
                requireCall: requireCall(exportPath, source),
                afterImport: [],
                exportAll: false,
                requiredLocalReferenced: false,
                defaultReferenced: false,
                namespaceReferenced: false,
                sideEffectImport: exportSpecifiers.length === 0,
              };
              state.modules.set(source, module);
            }
            if (exportSpecifiers.length === 0) {
              module.sideEffectImport = true;
              module.explicitSideEffect = true;
            }
            const requiredLocal = module.requiredLocal;
            for (const specifier of valueExportSpecifiers) {
              const imported = String(specifier.node.local);
              let expression: string;
              if (imported === 'default') {
                const interop = getInterop(
                  exportPath,
                  module,
                  'default-interop',
                  state.defaultHelper
                );
                module.defaultReferenced = true;
                if (interop.lazy) {
                  state.exportStatements.push({
                    exported: String(specifier.node.exported),
                    interop,
                  });
                  continue;
                }
                expression = property(interop.local, 'default');
              } else {
                module.requiredLocalReferenced = true;
                expression = property(requiredLocal, imported);
              }
              if (!liveBindings) {
                const snapshot = generateUid(exportPath.scope.getProgramParent(), imported);
                module.afterImport.push({
                  kind: 'statement',
                  code: `var ${snapshot} = ${expression};`,
                });
                expression = snapshot;
              }
              state.exportStatements.push(
                exportValue(
                  String(specifier.node.exported),
                  expression,
                  exportsName(exportPath.context)
                )
              );
            }
            exportPath.remove();
            return;
          }
          if (collectOnly) return;
          const declaration = exportPath.getChild('declaration', { filter: true });
          if (declaration) {
            const names = new Set<string>();
            if (typeof declaration.node.name === 'string') {
              names.add(declaration.node.name);
            } else {
              declaration.traverse([
                nox.defineVisitor(
                  'Identifier',
                  { fields: ['name', 'binding'], scope: true },
                  (identifier) => {
                    if (
                      identifier.node.binding === true &&
                      identifier.scope.id === exportPath.scope.id
                    ) {
                      names.add(String(identifier.node.name));
                    }
                  }
                ),
              ]);
            }
            exportPath.replaceWith(declaration.getSource());
            for (const name of names) {
              state.deferredExports.push({
                kind: 'declaration',
                name,
                assign: declaration.node.nodeKind === 'FunctionDeclaration',
              });
            }
            return;
          }
          for (const specifier of exportPath.getChildList('specifiers', { filter: true })) {
            if (specifier.node.exportKind && specifier.node.exportKind !== 'value') continue;
            state.deferredExports.push({
              kind: 'specifier',
              local: String(specifier.node.local),
              exported: String(specifier.node.exported),
            });
          }
          exportPath.remove();
        }
      ),
      nox.defineVisitor(
        'ExportDefaultDeclaration',
        {
          fields: ['declaredName'],
          scope: true,
          children: {
            declaration: {
              route: 'Declaration|Expression',
              fields: ['nodeKind', 'declarationNameAnchor', 'declarationNamePrefix'],
            },
          },
        },
        (exportPath, state) => {
          const { collectOnly } = metroPluginData(exportPath.context);
          state.sawEsm = true;
          if (collectOnly) return;
          const declaration = exportPath.getChild('declaration', { filter: true });
          if (!declaration) exportPath.unsupported('missing-default-export-declaration');
          const hasDeclaredName = typeof exportPath.node.declaredName === 'string';
          let local = hasDeclaredName ? exportPath.node.declaredName! : null;
          if (local) {
            exportPath.replaceWith(declaration!.getSource());
          } else {
            if (declaration!.node.type === 'Class' || declaration!.node.type === 'Function') {
              local = exportPath.scope.generateUid('ref');
              exportPath.replaceWith(declaration!.withDeclarationName(local));
            } else {
              local = exportPath.scope.generateUid('default');
              exportPath.replaceWith(
                exportPath.context.code.template`var ${local} = ${declaration!.getSource()};`
              );
            }
          }
          if (liveBindings)
            state.exportStatements.push(
              exportValue('default', local, exportsName(exportPath.context))
            );
          else state.deferredExports.push({ kind: 'specifier', local, exported: 'default' });
        }
      ),
      nox.defineVisitor(
        'ExportAllDeclaration',
        { fields: ['source', 'exportKind', 'exported'], scope: true },
        (exportPath, state) => {
          const { collectOnly, shared } = metroPluginData(exportPath.context);
          state.sawEsm = true;
          if (exportPath.node.exportKind && exportPath.node.exportKind !== 'value') {
            if (!collectOnly) exportPath.remove();
            return;
          }
          const source = exportPath.node.source;
          if (collectOnly) {
            const dependencyState = shared.state;
            if (!dependencyState) exportPath.unsupported('missing-shared-dependency-state');
            registerNativeEsmDependency(dependencyState!, source, ['*']);
            return;
          }
          if (
            sourceOnly &&
            !liveBindings &&
            metroPluginData(exportPath.context).input.config.unstable_disableModuleWrapping !== true
          ) {
            const local = generateUid(exportPath.scope.getProgramParent(), source);
            if (typeof exportPath.node.exported === 'string') {
              state.legacyImports.push(`var ${local} = ${sourceImport(source, 'All')};`);
              state.exportStatements.push(
                exportValue(exportPath.node.exported, local, exportsName(exportPath.context))
              );
            } else {
              state.legacyExportAll = true;
              const key = exportPath.scope.getProgramParent().generateUid('key');
              state.legacyImports.push(
                `var ${local} = ${requireCall(exportPath, source)}; for (var ${key} in ${local}) { if (${key} === 'default') continue; ${exportsName(exportPath.context)}[${key}] = ${local}[${key}]; }`
              );
            }
            exportPath.remove();
            return;
          }
          let module = state.modules.get(source);
          if (!module) {
            const requiredLocal = generateUid(exportPath.scope.getProgramParent(), source);
            module = {
              source,
              requiredLocal,
              requireCall: requireCall(exportPath, source),
              afterImport: [],
              exportAll: false,
              requiredLocalReferenced: false,
              defaultReferenced: false,
              namespaceReferenced: false,
              sideEffectImport: false,
            };
            state.modules.set(source, module);
          }
          const requiredLocal = module.requiredLocal;
          if (typeof exportPath.node.exported === 'string') {
            const interop = getInterop(
              exportPath,
              module,
              'namespace-interop',
              state.namespaceHelper
            );
            module.namespaceReferenced = true;
            state.exportStatements.push({ exported: exportPath.node.exported, interop });
          } else {
            module.requiredLocalReferenced = true;
            if (!module.exportAll) {
              module.exportAll = true;
              const target = exportsName(exportPath.context);
              const code = liveBindings
                ? `Object.keys(${requiredLocal}).forEach(function (k) {
  if (k !== 'default' && !Object.prototype.hasOwnProperty.call(${target}, k)) {
    Object.defineProperty(${target}, k, {
      enumerable: true,
      get: function () { return ${requiredLocal}[k]; }
    });
  }
});`
                : `Object.keys(${requiredLocal}).forEach(function (k) {
  if (k !== 'default' && !Object.prototype.hasOwnProperty.call(${target}, k)) {
    ${target}[k] = ${requiredLocal}[k];
  }
});`;
              if (!liveBindings) {
                state.exportStatements.push(code);
              } else if (shouldDeferInterop(source, exportPath.context)) {
                // Enumerate the module before resetting any lazy interop caches.
                module.afterImport.unshift({ kind: 'statement', code });
              } else {
                module.afterImport.push({ kind: 'statement', code });
              }
            }
          }
          exportPath.remove();
        }
      ),
    ],
  });
}
