import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Code, DefinedNativePlugin, PluginContext } from 'noxcturnal';

import {
  expoPluginInput,
  getDeclaredNames,
  isServerFunctionLocal,
  joinCode,
  resolveInputFilename,
  type Noxcturnal,
  type NoxcturnalTransformInput,
} from '../noxcturnal-transformer';

interface ReactServerActionsState {
  input: NoxcturnalTransformInput;
  enabled: boolean;
  moduleId: string;
  registerBinding: string;
  wrapperBinding: string;
  /** `local` holds the value of the `source` local, which differs for a default export alias. */
  registrations: { local: Code; source: string; exportedName: string }[];
  names: string[];
}

const NON_ASYNC_ERROR =
  'Could not compile a Server Function: functions marked with "use server" must be async. Add the "async" keyword to the function, or remove the "use server" directive.';

function ensureRegisterImport(context: PluginContext, state: ReactServerActionsState): void {
  context.ensureHelper(
    'expo-react-server-module-actions/register',
    `import { registerServerReference as ${state.registerBinding} } from "react-server-dom-webpack/server";`
  );
}

export function createReactServerModuleActionsPlugin(
  nox: Noxcturnal
): DefinedNativePlugin<ReactServerActionsState> {
  return nox.defineNativePlugin<ReactServerActionsState>({
    name: 'expo-react-server-module-actions',
    editEffect: 'bindings',
    contract: {
      syntax: { anyOf: ['Directive'] },
      queries: [{ bindings: [{}] }],
      metadata: { writes: ['reactServerExportNames', 'reactServerReference'] },
    },
    createState: (context) => {
      const input = expoPluginInput(context);
      return {
        input,
        enabled: false,
        moduleId:
          './' +
          path.relative(input.projectRoot, resolveInputFilename(input)).split(path.sep).join('/'),
        registerBinding: '',
        wrapperBinding: '',
        registrations: [],
        names: [],
      };
    },
    visitors: [
      nox.defineVisitor(
        'Program',
        {
          scope: true,
          children: {
            directives: { route: 'Directive', fields: ['value'] },
          },
        },
        (program, state) => {
          state.registerBinding = program.scope.generateUid('registerServerReference');
          state.wrapperBinding = program.scope.generateUid('wrapBoundArgs');
          const directive = program
            .getChildList('directives', { filter: true })
            .find((item) => item.node.value === 'use server');
          if (!directive) return;
          state.enabled = true;
          directive.remove();
        }
      ),
      nox.defineVisitor(
        'Function',
        {
          fields: ['nodeKind', 'async', 'name'],
          scope: true,
          extraction: true,
          ancestry: {
            mode: 'parent',
            routes: {
              ObjectProperty: { fields: ['method'] },
            },
          },
          children: {
            body: {
              route: 'FunctionBody',
              children: {
                directives: { route: 'Directive', fields: ['value'] },
              },
            },
          },
        },
        (fn, state) => {
          const directive = fn
            .getChild('body', { filter: true })
            ?.getChildList('directives', { filter: true })
            .find((item) => item.node.value === 'use server');
          if (!directive) return;
          const parent = fn.parentPath;
          if (parent?.node.type === 'MethodDefinition') {
            throw fn.buildCodeFrameError(
              'Could not compile a Server Function: an inline "use server" directive is not supported in a class method. Declare the function outside the class, then call it from the method.'
            );
          } else if (parent?.node.type === 'ExportDefaultDeclaration') {
            throw fn.buildCodeFrameError(
              'Could not compile a Server Function: an inline "use server" directive is not supported in an "export default function" declaration. Declare the function, then export it, for example: async function action() { "use server"; } export default action;'
            );
          } else if (fn.node.async !== true) {
            throw fn.buildCodeFrameError(NON_ASYNC_ERROR);
          }

          const { code } = fn.context;
          const plan = fn.planFunctionExtraction({ removeDirectives: ['use server'] });
          const actionId = fn.scope.getProgramParent().generateUid('$$INLINE_ACTION');
          const register = (action: Code) =>
            code.template`export var ${actionId} = ${state.registerBinding}(${action}, ${JSON.stringify(state.moduleId)}, ${JSON.stringify(actionId)});`;
          let extracted;
          let declaration: Code;
          let captures: readonly { reference: Code }[];
          const closure = fn.scope.generateUid('$$CLOSURE');
          const snapshotReason = plan.captures.length
            ? plan.unsupportedWithClosure
            : plan.unsupported;
          if (!snapshotReason) {
            extracted = plan.captures.length
              ? plan.emit({
                  closure: { parameter: closure, value: code.template`${closure}.value` },
                })
              : plan.emit();
            declaration = register(extracted.code);
            captures = plan.captures;
          } else {
            const { homeObject, evaluatedName } = plan.environmentRequirements;
            const reason =
              plan.unsupportedWithEnvironment ??
              (homeObject || evaluatedName
                ? 'the function depends on its enclosing object or class'
                : null);
            if (reason) {
              throw fn.buildCodeFrameError(
                `Could not compile a Server Function: ${reason}. Move the "use server" function to a module-level function that receives the values it needs as arguments.`
              );
            }
            // Snapshot captures reject writes and capture-dependent defaults, so instantiate the
            // original function with cells initialized from the bound captures instead.
            const factory = fn.scope.getProgramParent().generateUid('$$INLINE_ACTION_FACTORY');
            extracted = plan.emit({
              mode: 'environment',
              environment: { parameter: fn.scope.generateUid('$$ENVIRONMENT') },
            });
            const instance = extracted.instantiate(factory, {
              captures: plan.environmentCaptures.map(
                (_capture: unknown, index: number) => `{ value: ${closure}.value[${index}] }`
              ),
            });
            declaration = code.template`var ${factory} = ${extracted.code};
${register(code.template`function (${closure}, ...args) { return ${instance}.apply(this, args); }`)}`;
            captures = plan.environmentCaptures;
          }
          ensureRegisterImport(fn.context, state);

          let reference: Code = actionId;
          if (captures.length) {
            fn.context.ensureHelper(
              'expo-react-server-module-actions/wrap-bound-args',
              `var ${state.wrapperBinding} = (thunk) => { let cache; return { get value() { return cache || (cache = thunk()); } }; };`
            );
            // NOTE(@kitten): Bound captures stay lazy, so they are read when the reference is serialized.
            reference = code.template`${actionId}.bind(null, ${state.wrapperBinding}(() => [${joinCode(
              fn,
              captures.map((capture) => capture.reference)
            )}]))`;
          }

          if (parent?.node.type === 'ObjectProperty' && parent.node.method === true) {
            extracted.hoist({
              target: parent,
              placement: 'start',
              declaration,
              replacement: extracted.methodValueReplacement(reference),
            });
          } else if (fn.node.nodeKind === 'FunctionDeclaration') {
            const local = plan.binding ?? String(fn.node.name);
            // A function declaration is initialized when its scope starts, so initialize the
            // binding there, and keep an export of it in place.
            if (parent?.node.type === 'ExportNamedDeclaration') {
              extracted.hoist({
                target: parent,
                placement: 'start',
                declaration,
                replacement: code.template`export { ${local} };`,
              });
            } else {
              extracted.hoist({ placement: 'start', declaration, replacement: '' });
            }
            fn.scope.parent!.push(code.template`var ${local} = ${reference};`);
          } else {
            extracted.hoist({ placement: 'start', declaration, replacement: reference });
          }
          state.names.push(actionId);
        }
      ),
      nox.defineVisitor(
        'ExportDefaultDeclaration',
        {
          ancestry: { mode: 'programParent' },
          scope: true,
          children: {
            declaration: {
              route: 'Function|Expression',
              fields: ['nodeKind', 'name', 'declarationNameAnchor', 'declarationNamePrefix'],
              unwrap: ['ParenthesizedExpression'],
            },
          },
        },
        (exportPath, state) => {
          if (!state.enabled || exportPath.parentPath?.node.type !== 'Program') return;
          const declaration = exportPath.getChild('declaration', { filter: true });
          // A type, such as `export default interface Props {}`, has no value.
          if (!declaration || declaration.node.nodeKind === 'TSDeclareFunction') return;
          if (
            declaration.node.nodeKind === 'FunctionDeclaration' ||
            declaration.node.nodeKind === 'ClassDeclaration'
          ) {
            // `export default function foo() {}` binds `foo`, so register it in place. Name an anonymous one.
            let name = declaration.node.name;
            if (typeof name !== 'string') {
              name = exportPath.scope.getProgramParent().generateUid('$$INLINE_ACTION');
              exportPath.replaceWith(
                exportPath.context.code
                  .template`export default ${declaration.withDeclarationName(name)}`
              );
            }
            state.registrations.push({ local: name, source: name, exportedName: 'default' });
            state.names.push('default');
            return;
          }
          const localName =
            declaration.node.type === 'Identifier' ? String(declaration.node.name) : undefined;
          if (localName && !isServerFunctionLocal(exportPath, localName)) return;
          // `export { name }` exports a live binding, but `export default` exports the value at this
          // point, so alias it: `var _default = foo; export { _default as default };`
          const name = exportPath.scope.getProgramParent().generateUid('default');
          exportPath.replaceWith(exportPath.context.code
            .template`var ${name} = (${declaration.getSource()});
export { ${name} as default };`);
          const binding = localName ? exportPath.scope.getBinding(localName) : null;
          const source = binding && !binding.global ? localName! : name;
          state.registrations.push({ local: name, source, exportedName: 'default' });
          state.names.push('default');
        }
      ),
      nox.defineVisitor(
        'ExportNamedDeclaration',
        {
          fields: ['source', 'exportKind'],
          scope: true,
          ancestry: { mode: 'programParent' },
          children: {
            declaration: { route: 'Declaration', fields: ['nodeKind', 'declare'] },
            specifiers: {
              route: 'ExportSpecifier',
              fields: ['local', 'exported', 'exportKind', 'localKind', 'exportedKind'],
            },
          },
        },
        (exportPath, state) => {
          if (
            !state.enabled ||
            exportPath.parentPath?.node.type !== 'Program' ||
            exportPath.node.exportKind === 'type'
          )
            return;
          const { code } = exportPath.context;
          const specifiers = exportPath
            .getChildList('specifiers', { filter: true })
            .filter((specifier) => specifier.node.exportKind !== 'type');
          if (exportPath.node.source != null) {
            // Convert `export { foo } from './bar'` to `import { foo as _foo } from './bar'; export { _foo as foo }`,
            // so that re-exports are registered like local exports.
            if (!specifiers.length) return;
            const program = exportPath.scope.getProgramParent();
            const reexports = specifiers.map((specifier) => {
              const local = String(specifier.node.local);
              const exportedName = String(specifier.node.exported);
              const alias: string = program.generateUid(
                nox.isIdentifierName(local) ? local : 'reexport'
              );
              return {
                alias,
                exportedName,
                imported: code.template`${code.moduleExportName(local, specifier.node.localKind)} as ${alias}`,
                exported: code.template`${alias} as ${code.moduleExportName(exportedName, specifier.node.exportedKind)}`,
              };
            });
            exportPath.replaceWith(
              code.template`import { ${joinCode(
                exportPath,
                reexports.map(({ imported }) => imported)
              )} } from ${code.stringLiteral(exportPath.node.source)};
export { ${joinCode(
                exportPath,
                reexports.map(({ exported }) => exported)
              )} };`
            );
            for (const { alias, exportedName } of reexports) {
              state.registrations.push({ local: alias, source: alias, exportedName });
              state.names.push(exportedName);
            }
            return;
          }
          const register = (localName: string, exportedName: string) => {
            const local = exportPath.scope.getBinding(localName)?.reference ?? localName;
            state.registrations.push({ local, source: localName, exportedName });
            state.names.push(exportedName);
          };
          const declaration = exportPath.getChild('declaration', { filter: true });
          if (
            declaration &&
            declaration.node.type !== 'TSTypeAliasDeclaration' &&
            declaration.node.type !== 'TSInterfaceDeclaration' &&
            declaration.node.nodeKind !== 'TSDeclareFunction' &&
            declaration.node.declare !== true
          ) {
            for (const name of getDeclaredNames(exportPath, declaration)) {
              register(name, name);
            }
          }
          for (const specifier of specifiers) {
            const localName = String(specifier.node.local);
            if (isServerFunctionLocal(exportPath, localName)) {
              register(localName, String(specifier.node.exported));
            }
          }
        }
      ),
    ],
    post(context, state) {
      if (!state.names.length) return;
      const payload = { id: state.moduleId, names: [...new Set(state.names)] };
      context.editor.prepend(`/* rsc/actions: ${JSON.stringify(payload)} */\n`);
      // NOTE(@kitten): Like React's loaders, register each local once, under the first name that
      // exports it, after the module body runs, when every export is initialized.
      const registered = new Set<string>();
      for (const { local, source, exportedName } of state.registrations) {
        if (registered.has(source)) continue;
        registered.add(source);
        ensureRegisterImport(context, state);
        // Like React's loaders, only register exports that are functions. An inline action already
        // registered itself, and a reference that React's `bind` returned cannot be registered again.
        context.appendToProgram(
          context.code
            .template`if (typeof ${local} === "function" && ${local}.$$typeof !== Symbol.for("react.server.reference")) ${state.registerBinding}(${local}, ${JSON.stringify(state.moduleId)}, ${JSON.stringify(exportedName)});`
        );
      }
      context.metadata.set('reactServerExportNames', payload.names);
      context.metadata.set(
        'reactServerReference',
        pathToFileURL(resolveInputFilename(state.input)).href
      );
    },
  });
}
