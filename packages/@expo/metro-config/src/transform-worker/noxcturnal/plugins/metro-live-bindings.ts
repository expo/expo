import type { DefinedNativePlugin, NativeNodePath, TypedVisitorHandler } from 'noxcturnal';

import {
  metroPluginData,
  type MetroLiveBindingsState,
  type MetroLiveModule,
  type Noxcturnal,
} from '../noxcturnal-transformer';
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
  importAll: boolean;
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

  const sourceImport = (source: string, kind = '') =>
    `(__noxcturnalImport${kind}(${JSON.stringify(source)}))`;
  const requireCall = (
    path: Pick<NativeNodePath, 'context' | 'getLocation' | 'unsupported'>,
    source: string,
    importAll = false
  ): string => {
    if (sourceOnly) return sourceImport(source, importAll ? 'All' : '');
    const { shared } = metroPluginData(path.context);
    const dependencyState = shared.state;
    if (!dependencyState) return path.unsupported('missing-shared-dependency-state');
    const dependency = registerNativeEsmDependency(dependencyState, source);
    return nativeRequireCall(
      dependencyState,
      dependency.index,
      source,
      false,
      importAll ? dependencyState.importAllName : undefined
    );
  };
  const interopCode = (
    path: Pick<NativeNodePath, 'context' | 'getLocation' | 'unsupported'>,
    state: LiveBindingsState,
    module: MetroLiveModule,
    local: string,
    helper: string
  ) =>
    state.importAll
      ? `var ${local} = ${requireCall(path, module.source, true)};`
      : `var ${local} = ${helper}(${module.requiredLocal});`;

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
      importAll: false,
      defaultHelper: '',
      namespaceHelper: '',
      referencePaths: new Map(),
      referenceRewrites: new Map(),
      modules: new Map(),
      moduleOrder: [],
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
        for (const module of state.moduleOrder) {
          if (
            (module.defaultLocal != null &&
              (expression === module.defaultLocal ||
                expression.startsWith(`${module.defaultLocal}.`))) ||
            (module.namespaceLocal != null && expression === module.namespaceLocal) ||
            expression.startsWith(`${module.requiredLocal}.`)
          ) {
            module.referenced = true;
            if (
              module.defaultLocal != null &&
              (expression === module.defaultLocal ||
                expression.startsWith(`${module.defaultLocal}.`))
            ) {
              module.defaultReferenced = true;
            }
            if (module.namespaceLocal != null && expression === module.namespaceLocal) {
              module.namespaceReferenced = true;
            }
            if (expression.startsWith(`${module.requiredLocal}.`)) {
              module.requireReferenced = true;
            }
          }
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
        state.moduleOrder.some((module) =>
          module.afterImport.some((operation) => operation.kind === 'statement')
        )
      ) {
        preamble.push(`Object.defineProperty(${target}, '__esModule', { value: true });`);
      }
      const emittedInterops = new Set<'default' | 'namespace'>();
      for (const module of state.moduleOrder) {
        for (const operation of module.afterImport) {
          const interop =
            operation.kind === 'default-interop'
              ? 'default'
              : operation.kind === 'namespace-interop'
                ? 'namespace'
                : null;
          if (
            !state.importAll &&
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
      if (liveBindings) preamble.push(...state.exportStatements);
      for (const module of state.moduleOrder) {
        if (!module.referenced) {
          if (module.sideEffect) preamble.push(`${module.requireCall};`);
          continue;
        }
        // The `importAll` call evaluates the module, so it doesn't need a separate `require` call
        const importAllOnly =
          state.importAll &&
          !module.requireReferenced &&
          (module.defaultReferenced || module.namespaceReferenced);
        if (!importAllOnly) {
          preamble.push(`var ${module.requiredLocal} = ${module.requireCall};`);
        }
        for (const operation of module.afterImport) {
          if (
            operation.kind === 'statement' ||
            (operation.kind === 'default-interop' && module.defaultReferenced) ||
            (operation.kind === 'namespace-interop' && module.namespaceReferenced)
          ) {
            preamble.push(operation.code);
          }
        }
      }
      if (!liveBindings) {
        trailingExports.unshift(...state.exportStatements);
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
        // NOTE: Matches the Babel live bindings plugin with `importAll`. Inline requires can't inline
        // `var x = _interopDefault(_y)`, but it can inline `var x = importAll('y')`, so default and
        // namespace imports are bound to the runtime's `importAll` namespace instead. Unwrapped
        // modules keep the helpers, since they only have `require` at runtime
        state.importAll =
          liveBindings &&
          metroPluginData(program.context).input.config.unstable_disableModuleWrapping !== true;
        if (!state.importAll) {
          state.defaultHelper = program.scope.generateUid('interopDefault');
          state.namespaceHelper = program.scope.generateUid('interopNamespace');
        }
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
          let module = state.modules.get(source);
          if (!module) {
            const requiredLocal = generateUid(importPath.scope.getProgramParent(), source);
            module = {
              source,
              requiredLocal,
              requireCall: requireCall(importPath, source),
              afterImport: [],
              exportAll: false,
              referenced: false,
              defaultReferenced: false,
              namespaceReferenced: false,
              requireReferenced: false,
              sideEffect: importPath.context.metadata.get('performConstantFolding') !== true,
            };
            state.modules.set(source, module);
            state.moduleOrder.push(module);
          }
          if (specifiers.length === 0) module.sideEffect = true;
          const bindings = new Map(
            importPath.scope
              .getBindings(valueSpecifiers.map((specifier) => String(specifier.node.local)))
              .map((binding) => [binding.name, binding])
          );
          for (const specifier of specifiers) {
            if (
              specifier.node.type === 'ImportSpecifier' &&
              specifier.node.importKind &&
              specifier.node.importKind !== 'value'
            ) {
              continue;
            }
            const local = String(specifier.node.local);
            const requiredLocal = module.requiredLocal;
            let expression: string;
            if (specifier.node.type === 'ImportNamespaceSpecifier') {
              if (module.namespaceLocal == null) {
                module.namespaceLocal = local;
                module.afterImport.push({
                  kind: 'namespace-interop',
                  code: interopCode(importPath, state, module, local, state.namespaceHelper),
                });
              }
              expression = module.namespaceLocal;
            } else {
              const imported =
                specifier.node.type === 'ImportDefaultSpecifier'
                  ? 'default'
                  : String(specifier.node.imported);
              if (imported === 'default') {
                if (module.defaultLocal == null) {
                  module.defaultLocal = local;
                  module.afterImport.push({
                    kind: 'default-interop',
                    code: interopCode(importPath, state, module, local, state.defaultHelper),
                  });
                }
                expression = property(module.defaultLocal, 'default');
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
            const binding = bindings.get(local);
            if (!binding) importPath.unsupported(`missing-import-binding:${local}`);
            for (const reference of binding?.references ?? []) {
              module.referenced = true;
              if (specifier.node.type === 'ImportNamespaceSpecifier') {
                module.namespaceReferenced = true;
              } else if (
                specifier.node.type === 'ImportDefaultSpecifier' ||
                String(specifier.node.imported) === 'default'
              ) {
                module.defaultReferenced = true;
              } else {
                module.requireReferenced = true;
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
                referenced: valueExportSpecifiers.length > 0,
                defaultReferenced: false,
                namespaceReferenced: false,
                requireReferenced: false,
                sideEffect: exportSpecifiers.length === 0,
              };
              state.modules.set(source, module);
              state.moduleOrder.push(module);
            }
            if (exportSpecifiers.length === 0) module.sideEffect = true;
            else module.referenced = true;
            const requiredLocal = module.requiredLocal;
            for (const specifier of valueExportSpecifiers) {
              const imported = String(specifier.node.local);
              let expression: string;
              if (imported === 'default') {
                if (module.defaultLocal == null) {
                  module.defaultLocal = generateUid(
                    exportPath.scope.getProgramParent(),
                    requiredLocal
                  );
                  module.afterImport.push({
                    kind: 'default-interop',
                    code: interopCode(
                      exportPath,
                      state,
                      module,
                      module.defaultLocal,
                      state.defaultHelper
                    ),
                  });
                }
                module.defaultReferenced = true;
                expression = property(module.defaultLocal, 'default');
              } else {
                module.requireReferenced = true;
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
              referenced: true,
              defaultReferenced: false,
              namespaceReferenced: false,
              requireReferenced: false,
              sideEffect: false,
            };
            state.modules.set(source, module);
            state.moduleOrder.push(module);
          }
          module.referenced = true;
          const requiredLocal = module.requiredLocal;
          if (typeof exportPath.node.exported === 'string') {
            if (module.namespaceLocal == null) {
              module.namespaceLocal = generateUid(exportPath.scope.getProgramParent(), source);
              module.afterImport.push({
                kind: 'namespace-interop',
                code: interopCode(
                  exportPath,
                  state,
                  module,
                  module.namespaceLocal,
                  state.namespaceHelper
                ),
              });
            }
            module.namespaceReferenced = true;
            state.exportStatements.push(
              exportValue(
                exportPath.node.exported,
                module.namespaceLocal,
                exportsName(exportPath.context)
              )
            );
          } else {
            if (!module.exportAll) {
              module.exportAll = true;
              module.requireReferenced = true;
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
              if (liveBindings) module.afterImport.push({ kind: 'statement', code });
              else state.exportStatements.push(code);
            }
          }
          exportPath.remove();
        }
      ),
    ],
  });
}
