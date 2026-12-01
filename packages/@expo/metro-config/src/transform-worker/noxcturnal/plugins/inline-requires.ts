import type {
  Code,
  CopiedExpression,
  ExpressionCopyOptions,
  DefinedNativePlugin,
  NativeBinding,
  NativeScope,
  PipelinePhase,
  TypedVisitorHandler,
} from 'noxcturnal';

import { expoPluginData } from '../noxcturnal-transformer';
import type { Noxcturnal } from '../noxcturnal-transformer';

const declarationContract = {
  ancestry: { mode: 'findParent' },
  fields: ['kind'],
  copy: true,
  scope: true,
  children: {
    declarations: {
      route: 'VariableDeclarator',
      children: { id: { route: 'Identifier', fields: ['name'] }, init: { route: 'Expression' } },
    },
  },
} as const;
const referenceContract = {
  fields: ['name', 'binding', 'global', 'read', 'write'],
  scope: true,
  ancestry: {
    mode: 'findParent',
    routes: {
      ObjectProperty: { fields: ['shorthand'] },
      AssignmentExpression: {
        children: { left: { route: 'StaticMemberExpression|ComputedMemberExpression' } },
      },
    },
  },
} as const;
type DeclarationPath = Parameters<
  Extract<
    TypedVisitorHandler<'VariableDeclaration', typeof declarationContract, InlineRequiresState>,
    (...args: any[]) => void
  >
>[0];
type ReferencePath = Parameters<
  Extract<
    TypedVisitorHandler<'Identifier', typeof referenceContract, InlineRequiresState>,
    (...args: any[]) => void
  >
>[0];

interface InlineRequiresState {
  ignored: ReadonlySet<string>;
  declarations: DeclarationPath[];
  references: Map<number, ReferencePath>;
  expressions: Map<number, ExpressionFacts>;
  declarationsByBinding: Map<number, number>;
  bindings: Map<number, Map<string, NativeBinding | null>>;
  initializerReferences: Map<number, ReferencePath[]>;
  referenceBindings: Map<number, number>;
  names: Set<string>;
  owners: Map<number, number | null>;
}

interface ExpressionFacts {
  kind: 'call' | 'member' | 'parenthesized' | 'identifier' | 'string';
  name?: string;
  argument?: number;
  argumentCount?: number;
  calleeId?: number;
  global?: boolean;
  object?: number;
  propertyId?: number;
  children?: Partial<Record<'object' | 'propertyId' | 'calleeId' | 'argument', ExpressionFacts>>;
}

const pendingRemovals = new WeakMap<object, Set<string>>();

interface ParentPath {
  id: number;
  type: string;
  parentPath: ParentPath | null;
}

function recordParentheses(state: InlineRequiresState, path: ParentPath): void {
  for (
    let parent = path.parentPath;
    parent?.type === 'ParenthesizedExpression';
    parent = parent.parentPath
  ) {
    state.expressions.set(parent.id, { kind: 'parenthesized', object: path.id });
    path = parent;
  }
}

function getBinding(
  state: InlineRequiresState,
  scope: NativeScope,
  name: string
): NativeBinding | null {
  let bindings = state.bindings.get(scope.id);
  if (!bindings) state.bindings.set(scope.id, (bindings = new Map()));
  if (!bindings.has(name)) bindings.set(name, scope.getBinding(name));
  return bindings.get(name)!;
}

function createInlineRequiresPlugin(nox: Noxcturnal): DefinedNativePlugin<InlineRequiresState> {
  return nox.defineNativePlugin<InlineRequiresState>({
    name: 'metro-inline-requires',
    editEffect: 'bindings',
    contract: { syntax: { anyOf: ['VariableDeclaration'] } },
    createState(context) {
      return {
        ignored: new Set(expoPluginData(context).input.options.nonInlinedRequires ?? []),
        declarations: [],
        references: new Map(),
        expressions: new Map(),
        declarationsByBinding: new Map(),
        bindings: new Map(),
        initializerReferences: new Map(),
        referenceBindings: new Map(),
        names: new Set(),
        owners: new Map(),
      };
    },
    visitors: [
      nox.defineVisitor(
        'Program',
        {
          controlFlow: ['stop'],
          children: {
            body: {
              route: 'VariableDeclaration',
              children: {
                declarations: {
                  route: 'VariableDeclarator',
                  children: { id: { route: 'Identifier', fields: ['name'] } },
                },
              },
            },
          },
        },
        (program, state) => {
          for (const declaration of program.getChildList('body', { filter: true })) {
            if (declaration.type !== 'VariableDeclaration') continue;
            for (const declarator of declaration.getChildList('declarations', { filter: true })) {
              const id = declarator.getChild('id', { filter: true });
              if (id?.node.type === 'Identifier') state.names.add(id.node.name);
            }
          }
          if (!state.names.size) program.stop();
        }
      ),
      nox.defineVisitor(
        { route: 'VariableDeclaration', parent: { route: 'Program' } },
        declarationContract,
        (path, state) => {
          state.declarations.push(path);
          for (const declarator of path.getChildList('declarations', { filter: true })) {
            const init = declarator.getChild('init', { filter: true });
            if (init) state.initializerReferences.set(init.id, []);
          }
        }
      ),
      nox.defineVisitor('Identifier', referenceContract, (path, state) => {
        recordParentheses(state, path);
        state.references.set(path.id, path);
        state.expressions.set(path.id, {
          kind: 'identifier',
          name: path.node.name,
          global: path.node.global,
        });
        let owner: ParentPath | null = path;
        const traversed: number[] = [];
        let ownerId: number | null = null;
        while (owner) {
          if (state.initializerReferences.has(owner.id)) {
            ownerId = owner.id;
            break;
          }
          if (state.owners.has(owner.id)) {
            ownerId = state.owners.get(owner.id)!;
            break;
          }
          traversed.push(owner.id);
          owner = owner.parentPath;
        }
        for (const id of traversed) state.owners.set(id, ownerId);
        if (
          (ownerId != null || state.names.has(path.node.name)) &&
          (path.node.binding || path.node.read || path.node.write)
        ) {
          const declaration = getBinding(state, path.scope, path.node.name)?.declaration;
          if (declaration) state.referenceBindings.set(path.id, declaration.id);
          if (ownerId != null && declaration) state.initializerReferences.get(ownerId)!.push(path);
          let bindingParent = path.parentPath;
          while (
            bindingParent &&
            [
              'BindingProperty',
              'ObjectPattern',
              'ArrayPattern',
              'AssignmentPattern',
              'BindingRestElement',
            ].includes(bindingParent.type)
          )
            bindingParent = bindingParent.parentPath;
          if (declaration && path.node.binding && bindingParent?.type !== 'CatchParameter')
            state.declarationsByBinding.set(
              declaration.id,
              (state.declarationsByBinding.get(declaration.id) ?? 0) + 1
            );
        }
      }),
      nox.defineVisitor(
        'CallExpression',
        {
          fields: ['calleeGlobal', 'argumentCount'],
          ancestry: { mode: 'findParent' },
          children: {
            arguments: { route: 'Expression|SpreadElement' },
            callee: { route: 'Expression' },
          },
        },
        (path, state) => {
          recordParentheses(state, path);
          const argument = path.getChildList('arguments', { filter: true })[0];
          state.expressions.set(path.id, {
            kind: 'call',
            argumentCount: path.node.argumentCount,
            global: path.node.calleeGlobal,
            calleeId: path.getChild('callee', { filter: true })?.id,
            argument: argument?.id,
          });
        }
      ),
      nox.defineVisitor(
        'StaticMemberExpression|ComputedMemberExpression',
        {
          fields: ['property'],
          ancestry: { mode: 'findParent' },
          children: {
            object: { route: 'Expression' },
            property: { route: 'Expression|Identifier' },
          },
        },
        (path, state) => {
          recordParentheses(state, path);
          const property = path.getChild('property', { filter: true });
          state.expressions.set(path.id, {
            kind: 'member',
            object: path.getChild('object', { filter: true })?.id,
            propertyId: property?.id,
          });
        }
      ),
      nox.defineVisitor(
        'StringLiteral',
        { fields: ['value'], ancestry: { mode: 'findParent' } },
        (path, state) => {
          recordParentheses(state, path);
          state.expressions.set(path.id, { kind: 'string', name: path.node.value });
        }
      ),
    ],
    post(context, state) {
      const membersAssigned = new Map<string, Set<string>>();
      const renamed = new Set<string>();
      const removed = new Set<string>();
      const inlined = new Map<number, ExpressionFacts>();
      const snapshots = new Map<number, Code>();
      const renamedBindings = new Map<number, { binding: NativeBinding; name: string }>();
      const expression = (id: number | undefined): ExpressionFacts | undefined => {
        if (id == null) return;
        const facts = inlined.get(id) ?? state.expressions.get(id);
        return facts?.kind === 'parenthesized' ? expression(facts.object) : facts;
      };
      const child = (
        facts: ExpressionFacts | undefined,
        role: 'object' | 'propertyId' | 'calleeId' | 'argument'
      ) => facts?.children?.[role] ?? expression(facts?.[role]);
      const freeze = (facts: ExpressionFacts): ExpressionFacts => ({
        ...facts,
        children: Object.fromEntries(
          (['object', 'propertyId', 'calleeId', 'argument'] as const).map((role) => {
            const value = child(facts, role);
            return [role, value && freeze(value)];
          })
        ),
      });
      // Metro clones the current initializer. Later alias edits must not change that copy,
      // including forward references and references inside the initializer itself.
      const cloneInitializer = (init: {
        id: number;
        copyExpression(options?: ExpressionCopyOptions): CopiedExpression;
      }): Code =>
        init.copyExpression({
          substitutions: (state.initializerReferences.get(init.id) ?? [])
            .filter((reference) => snapshots.has(reference.id))
            .map((reference) => ({
              target: context.copyTarget(reference.id),
              replacement: snapshots.get(reference.id)!,
            })),
          renames: [...renamedBindings.values()].filter(({ binding }) => {
            const references = new Set(
              (state.initializerReferences.get(init.id) ?? []).map((reference) => reference.id)
            );
            return binding.references.some((reference) => references.has(reference.id));
          }),
        });
      pendingRemovals.set(context.pluginData as object, removed);
      for (const declaration of state.declarations) {
        const declarators = declaration.getChildList('declarations', { filter: true });

        for (const declarator of declarators) {
          const id = declarator.getChild('id', { filter: true });
          const init = declarator.getChild('init', { filter: true });
          if (id?.node.type !== 'Identifier' || !init) continue;
          const facts = expression(init.id);
          const member = facts?.kind === 'member';
          const call = member ? child(facts, 'object') : facts;
          const calleeNode = child(call, 'calleeId');
          const callee = calleeNode?.kind === 'identifier' ? calleeNode.name : undefined;
          const argument = child(call, 'argument');
          const resolver = child(argument, 'calleeId');
          const resolverObject = child(resolver, 'object');
          const resolverProperty = child(resolver, 'propertyId');
          const resolvedArgument = child(argument, 'argument');
          const moduleName =
            argument?.kind === 'string'
              ? argument.name
              : argument?.kind === 'call' &&
                  argument.argumentCount === 1 &&
                  resolver?.kind === 'member' &&
                  resolverObject?.kind === 'identifier' &&
                  resolverObject.name === callee &&
                  resolverProperty?.kind === 'identifier' &&
                  resolverProperty.name === 'resolve' &&
                  resolvedArgument?.kind === 'string'
                ? resolvedArgument.name
                : undefined;
          if (
            call?.kind !== 'call' ||
            call.argumentCount !== 1 ||
            !call.global ||
            ![
              'require',
              '__noxcturnalImport',
              '__noxcturnalImportDefault',
              '__noxcturnalImportAll',
            ].includes(String(callee)) ||
            typeof moduleName !== 'string' ||
            state.ignored.has(moduleName) ||
            moduleName.startsWith('@babel/runtime/')
          )
            continue;
          const property = child(facts, 'propertyId');
          const propertyName =
            property?.kind === 'identifier' || property?.kind === 'string'
              ? property.name
              : undefined;
          if (
            member &&
            (propertyName == null || membersAssigned.get(moduleName)?.has(propertyName))
          )
            continue;
          const name = id.node.name;
          const binding = getBinding(state, declaration.scope, name);
          if (
            !binding ||
            binding.references.some((ref) => ref.write) ||
            (state.declarationsByBinding.get(binding.declaration?.id ?? -1) ?? 0) > 1
          )
            continue;
          const references = binding.references.map((reference) => ({
            path: state.references.get(reference.id)!,
          }));
          for (const { path } of references) {
            let objectId = path.id;
            let parent = path.parentPath;
            while (parent?.type === 'ParenthesizedExpression') {
              objectId = parent.id;
              parent = parent.parentPath;
            }
            let assignment = parent?.parentPath;
            while (assignment?.type === 'ParenthesizedExpression')
              assignment = assignment.parentPath;
            const member = parent && state.expressions.get(parent.id);
            if (
              member?.kind === 'member' &&
              assignment?.type === 'AssignmentExpression' &&
              member.object === objectId &&
              assignment.getChild('left', { filter: true })?.id === parent!.id &&
              (expression(member.propertyId)?.kind === 'identifier' ||
                expression(member.propertyId)?.kind === 'string')
            ) {
              const assigned = membersAssigned.get(moduleName) ?? new Set();
              assigned.add(expression(member.propertyId)!.name!);
              membersAssigned.set(moduleName, assigned);
            }
          }
          const validReferences = references.filter(
            ({ path }) =>
              path &&
              ![
                'ExportSpecifier',
                'JSXOpeningElement',
                'JSXClosingElement',
                'JSXMemberExpression',
              ].includes(path.parentPath?.type ?? '')
          );
          if (validReferences.length === references.length) removed.add(name);
          for (const { path } of validReferences) {
            let shadow = path.scope.getBinding(callee!);
            while (shadow?.scope && shadow.scopeId != null) {
              if (!renamed.has(`${shadow.scopeId}:${callee}`)) {
                const replacement = shadow.scope.rename(callee!);
                if (shadow.declaration)
                  renamedBindings.set(shadow.declaration.id, {
                    binding: shadow,
                    name: replacement,
                  });
                renamed.add(`${shadow.scopeId}:${callee}`);
              }
              shadow = shadow.scope.parent?.getBinding(callee!) ?? null;
            }
            const copy = cloneInitializer(init);
            let replacement: Code = context.code.template`(${copy})`;
            const parent = path.parentPath;
            if (parent?.node.type === 'ObjectProperty' && parent.node.shorthand === true) {
              const key = path.node.name === '__proto__' ? '["__proto__"]' : String(path.node.name);
              replacement = context.code.template`${key}: ${replacement}`;
            }
            path.replaceWith(replacement);
            snapshots.set(path.id, copy);
            inlined.set(path.id, freeze(facts!));
          }
        }
      }
    },
  });
}

export function createInlineRequiresPhases(nox: Noxcturnal): readonly PipelinePhase[] {
  const inline = createInlineRequiresPlugin(nox);
  // Source fragments must be copied before their original declarations are removed.
  // A separate phase also gives dependency collection fresh bindings after inlining.
  const cleanup = nox.defineNativePlugin<Set<string>>({
    name: 'metro-inline-requires-remove-aliases',
    editEffect: 'bindings',
    createState(context) {
      const removed = pendingRemovals.get(context.pluginData as object) ?? new Set<string>();
      pendingRemovals.delete(context.pluginData as object);
      return removed;
    },
    visitors: [
      nox.defineVisitor(
        { route: 'VariableDeclaration', parent: { route: 'Program' } },
        {
          fields: ['kind'],
          declaratorEditing: true,
          children: {
            declarations: {
              route: 'VariableDeclarator',
              children: {
                init: { route: 'Expression' },
                id: { route: 'Identifier', fields: ['name'] },
              },
            },
          },
        } as const,
        (declaration, removed: Set<string>) => {
          const declarators = declaration.getChildList('declarations', { filter: true });
          const selected = declarators.filter((declarator) => {
            const id = declarator.getChild('id', { filter: true });
            return (
              id?.node.type === 'Identifier' &&
              removed.has(id.node.name) &&
              declarator.getChild('init', { filter: true }) != null
            );
          });
          if (selected.length) declaration.removeDeclarators(selected);
        }
      ),
    ],
  });
  return [
    nox.definePipelinePhase({
      name: 'metro-inline-requires',
      requiresPrintedInput: true,
      plugins: [inline],
    }),
    nox.definePipelinePhase({ name: 'metro-inline-requires-remove-aliases', plugins: [cleanup] }),
  ];
}
