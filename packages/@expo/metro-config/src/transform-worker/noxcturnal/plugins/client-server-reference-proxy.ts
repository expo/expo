import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DefinedNativePlugin } from 'noxcturnal';

import {
  CONFLICTING_DIRECTIVES_ERROR,
  expoPluginInput,
  getDeclaredNames,
  isServerFunctionLocal,
  resolveInputFilename,
  type Noxcturnal,
  type NoxcturnalTransformInput,
} from '../noxcturnal-transformer';

const COMMONJS_ERROR =
  'Could not compile a "use server" file: it assigns to "module.exports" or "exports". Export each Server Function with an "export" statement instead.';

interface ClientServerProxyState {
  input: NoxcturnalTransformInput;
  enabled: boolean;
  /**
   * Exported names in source order. `alias` declares a name that `export const` cannot, such as
   * `"a-b"` or `if`, which `exportedName` prints with its original syntax.
   */
  exports: Map<string, { exportedName: string; alias?: string }>;
}

export function createClientServerReferenceProxyPlugin(
  nox: Noxcturnal
): DefinedNativePlugin<ClientServerProxyState> {
  return nox.defineNativePlugin<ClientServerProxyState>({
    name: 'expo-client-server-reference-proxy',
    editEffect: 'bindings',
    contract: {
      syntax: { anyOf: ['Directive'] },
      queries: [{ bindings: [{}] }],
      metadata: { writes: ['reactServerExportNames', 'reactServerReference'] },
    },
    createState: (context) => ({
      input: expoPluginInput(context),
      enabled: false,
      exports: new Map(),
    }),
    visitors: [
      nox.defineVisitor(
        'Program',
        {
          children: {
            directives: { route: 'Directive', fields: ['value'] },
          },
        },
        (program, state) => {
          const directives = new Set(
            program
              .getChildList('directives', { filter: true })
              .map((directive) => String(directive.node.value))
          );
          state.enabled = directives.has('use server');
          if (state.enabled && directives.has('use client')) {
            throw program.buildCodeFrameError(CONFLICTING_DIRECTIVES_ERROR);
          }
        }
      ),
      nox.defineVisitor(
        'AssignmentExpression',
        {
          children: {
            left: {
              route: 'MemberExpression',
              fields: ['memberPath'],
            },
          },
        },
        (assignment, state) => {
          if (!state.enabled) return;
          const member = String(
            assignment.getChild('left', { filter: true })?.node.memberPath ?? ''
          );
          if (
            member === 'module' ||
            member.startsWith('module.') ||
            member === 'exports' ||
            member.startsWith('exports.')
          ) {
            throw assignment.buildCodeFrameError(COMMONJS_ERROR);
          }
        }
      ),
      nox.defineVisitor(
        'CallExpression',
        {
          children: {
            callee: { route: 'Expression', fields: ['memberPath'] },
          },
        },
        (call, state) => {
          if (!state.enabled) return;
          const callee = String(call.getChild('callee', { filter: true })?.node.memberPath ?? '');
          if (callee === 'Object.assign' || callee === 'exports.assign') {
            throw call.buildCodeFrameError(COMMONJS_ERROR);
          }
        }
      ),
      nox.defineVisitor(
        'ExportDefaultDeclaration',
        {
          scope: true,
          ancestry: { mode: 'programParent' },
          children: {
            declaration: {
              route: 'Function|Expression',
              fields: ['nodeKind', 'name'],
              unwrap: ['ParenthesizedExpression'],
            },
          },
        },
        (exportPath, state) => {
          if (!state.enabled || exportPath.parentPath?.node.type !== 'Program') return;
          const declaration = exportPath.getChild('declaration', { filter: true });
          // A type, such as `export default interface Props {}`, has no value.
          if (
            !declaration ||
            declaration.node.nodeKind === 'TSDeclareFunction' ||
            (declaration.node.type === 'Identifier' &&
              !isServerFunctionLocal(exportPath, String(declaration.node.name)))
          )
            return;
          state.exports.set('default', { exportedName: 'default' });
        }
      ),
      nox.defineVisitor(
        'ExportAllDeclaration',
        { fields: ['exported'], ancestry: { mode: 'programParent' } },
        (exportPath, state) => {
          // `export * as ns from` exports a module namespace object, which is never a Server Function.
          if (
            state.enabled &&
            exportPath.parentPath?.node.type === 'Program' &&
            exportPath.node.exported == null
          ) {
            throw exportPath.buildCodeFrameError(
              'Could not compile a "use server" file: "export * from" is not supported, because the other module must declare its own Server Functions. Re-export each Server Function by name, for example: export { action } from "./actions";'
            );
          }
        }
      ),
      nox.defineVisitor(
        'ExportNamedDeclaration',
        {
          fields: ['exportKind', 'source'],
          scope: true,
          ancestry: { mode: 'programParent' },
          children: {
            declaration: { route: 'Declaration', fields: ['nodeKind', 'declare'] },
            specifiers: {
              route: 'ExportSpecifier',
              fields: ['local', 'exported', 'exportKind', 'exportedKind'],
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
          const add = (name: string, kind?: 'identifier' | 'string') => {
            const declarable =
              name !== 'default' && nox.isBindingIdentifier(name, { kind: 'const' });
            state.exports.set(name, {
              exportedName: code.moduleExportName(name, kind).code,
              alias:
                declarable || name === 'default'
                  ? undefined
                  : exportPath.scope.getProgramParent().generateUid('reference'),
            });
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
              add(name);
            }
          }
          for (const specifier of exportPath.getChildList('specifiers', { filter: true })) {
            if (specifier.node.exportKind === 'type') continue;
            if (
              exportPath.node.source == null &&
              !isServerFunctionLocal(exportPath, String(specifier.node.local))
            )
              continue;
            add(String(specifier.node.exported), specifier.node.exportedKind);
          }
        }
      ),
    ],
    post(context, state) {
      if (!state.enabled) return;
      const outputKey =
        './' +
        path
          .relative(state.input.projectRoot, resolveInputFilename(state.input))
          .split(path.sep)
          .join('/');
      const proxy = [
        `import { createServerReference } from "react-server-dom-webpack/client";`,
        `import { callServerRSC } from "expo-router/rsc/internal";`,
      ];
      for (const [name, { exportedName, alias }] of state.exports) {
        const reference = `createServerReference(${JSON.stringify(`${outputKey}#${name}`)}, callServerRSC)`;
        if (name === 'default') {
          proxy.push(`export default ${reference};`);
        } else if (alias) {
          // `export const` cannot declare a string or a reserved word, so export an alias.
          proxy.push(`const ${alias} = ${reference};`, `export { ${alias} as ${exportedName} };`);
        } else {
          proxy.push(`export const ${name} = ${reference};`);
        }
      }
      context.editor.overwrite(0, context.source.length, proxy.join('\n'), 'sourceless');
      context.metadata.set('reactServerExportNames', [...state.exports.keys()]);
      context.metadata.set(
        'reactServerReference',
        pathToFileURL(resolveInputFilename(state.input)).href
      );
    },
  });
}
