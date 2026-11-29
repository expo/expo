import type { DefinedNativePlugin, NativeBinding } from 'noxcturnal';

import { expoPluginData } from '../noxcturnal-transformer';
import type { Noxcturnal } from '../noxcturnal-transformer';

interface InlineRequiresBindingFacts {
  declarationId: number | undefined;
  references: NativeBinding['references'];
  unsafe: boolean;
}

interface InlineRequiresState {
  ignored: ReadonlySet<string>;
  bindings: Map<string, InlineRequiresBindingFacts | null>;
}

export function createInlineRequiresPlugin(
  nox: Noxcturnal
): DefinedNativePlugin<InlineRequiresState> {
  return nox.defineNativePlugin<InlineRequiresState>({
    name: 'metro-inline-requires',
    editEffect: 'bindings',
    contract: { syntax: { anyOf: ['VariableDeclaration'] } },
    createState(context) {
      const { input } = expoPluginData(context);
      return {
        ignored: new Set(input.options.nonInlinedRequires ?? []),
        bindings: new Map(),
      };
    },
    visitors: [
      nox.defineVisitor(
        { route: 'VariableDeclaration', parent: { route: 'Program' } },
        {
          fields: ['kind'],
          scope: true,
          children: {
            declarations: {
              route: 'VariableDeclarator',
              children: {
                id: { route: 'Identifier', fields: ['name'] },
                init: {
                  route: 'CallExpression|StaticMemberExpression|ComputedMemberExpression',
                  fields: ['calleeName', 'calleeGlobal', 'staticArgument', 'argumentCount'],
                  children: {
                    object: {
                      route: 'CallExpression',
                      fields: ['calleeName', 'calleeGlobal', 'staticArgument', 'argumentCount'],
                    },
                  },
                },
              },
            },
          } as any,
        },
        (declaration, state) => {
          const declarators = declaration.getChildList('declarations');
          const retained: (typeof declarators)[number][] = [];
          const replacements: { start: number; end: number; code: string }[] = [];

          for (const declaratorPath of declarators) {
            // The nested union route is valid at runtime, but the public child-path
            // inference cannot currently retain its named children through `any`.
            const declarator = declaratorPath as typeof declaratorPath & {
              getChild(role: 'id' | 'init'): any;
            };
            const id = declarator.getChild('id');
            const init = declarator.getChild('init');
            if (id?.node.type !== 'Identifier' || !init) {
              retained.push(declarator);
              continue;
            }
            const call =
              init.node.type === 'CallExpression'
                ? init
                : init.node.type === 'StaticMemberExpression' ||
                    init.node.type === 'ComputedMemberExpression'
                  ? init.getChild('object')
                  : undefined;
            const inlineable =
              call?.node.type === 'CallExpression' &&
              call.node.calleeName === 'require' &&
              call.node.calleeGlobal === true &&
              call.node.argumentCount === 1 &&
              typeof call.node.staticArgument === 'string'
                ? { moduleName: call.node.staticArgument }
                : undefined;
            if (
              !inlineable ||
              state.ignored.has(inlineable.moduleName) ||
              inlineable.moduleName.startsWith('@babel/runtime/')
            ) {
              retained.push(declarator);
              continue;
            }
            const name = String(id.node.name);
            let binding = state.bindings.get(name);
            if (binding === undefined) {
              const resolved = declaration.scope.getBinding(name);
              binding = resolved
                ? {
                    declarationId: resolved.declaration?.id,
                    references: resolved.references,
                    unsafe: resolved.references.some(
                      (reference) => reference.write || reference.memberWrite
                    ),
                  }
                : null;
              state.bindings.set(name, binding);
            }
            if (!binding || binding.declarationId !== id.id) {
              retained.push(declarator);
              continue;
            }
            if (binding.unsafe) {
              retained.push(declarator);
              continue;
            }
            const code = init.sourceText();
            for (const reference of binding.references) {
              replacements.push({
                start: reference.start,
                end: reference.end,
                code,
              });
            }
          }

          if (retained.length === declarators.length) return;
          // A kept declarator is rewritten together with the declaration, so a reference inside it
          // is replaced in its text; overwriting it as well would be an overlapping edit.
          const retainedText = (declarator: (typeof retained)[number]): string => {
            const inside = replacements
              .filter(({ start, end }) => start >= declarator.start && end <= declarator.end)
              .sort((a, b) => b.start - a.start);
            let text = declarator.sourceText();
            for (const { start, end, code } of inside) {
              text =
                text.slice(0, start - declarator.start) + code + text.slice(end - declarator.start);
            }
            return text;
          };
          for (const replacement of replacements) {
            if (
              retained.some(
                (declarator) =>
                  replacement.start >= declarator.start && replacement.end <= declarator.end
              )
            ) {
              continue;
            }
            declaration.context.editor.overwrite(
              replacement.start,
              replacement.end,
              replacement.code
            );
          }
          if (retained.length === 0) {
            declaration.remove();
          } else {
            declaration.replaceWith(
              `${String(declaration.node.kind)} ${retained.map(retainedText).join(', ')};`
            );
          }
        }
      ),
    ],
  });
}
