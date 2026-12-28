import type {
  Code,
  CopiedExpression,
  ExpressionCopyOptions,
  DefinedNativePlugin,
  NativeBinding,
  PipelinePhase,
  ContractPath,
  NodePathView,
  TypedVisitorHandler,
} from 'noxcturnal';

import { expoPluginData } from '../noxcturnal-transformer';
import type { Noxcturnal } from '../noxcturnal-transformer';

const aliasIdContract = {
  route: 'Identifier|ObjectPattern',
  fields: ['name'],
  children: {
    properties: {
      route: 'BindingProperty|BindingRestElement',
      fields: ['computed'],
      children: {
        key: { route: 'Identifier|StringLiteral|NumericLiteral', fields: ['name', 'value'] },
        value: {
          route: 'Identifier|ObjectPattern|ArrayPattern|AssignmentPattern',
          fields: ['name'],
        },
      },
    },
  },
} as const;

const tokenContract = {
  route: 'Identifier|StringLiteral',
  unwrap: ['ParenthesizedExpression'],
  fields: ['name', 'value', 'global'],
} as const;
const resolverContract = {
  route: 'Identifier|MemberExpression',
  unwrap: ['ParenthesizedExpression'],
  fields: ['name', 'global'],
  children: { object: tokenContract, property: tokenContract },
} as const;
const argumentContract = {
  route: 'StringLiteral|CallExpression',
  unwrap: ['ParenthesizedExpression'],
  fields: ['value', 'calleeGlobal', 'argumentCount'],
  children: { callee: resolverContract, arguments: tokenContract },
} as const;
const objectContract = {
  route: 'Identifier|CallExpression',
  unwrap: ['ParenthesizedExpression'],
  fields: ['name', 'global', 'calleeGlobal', 'argumentCount'],
  children: { callee: tokenContract, arguments: argumentContract },
} as const;
const initializerContract = {
  route: 'Identifier|CallExpression|MemberExpression',
  unwrap: ['ParenthesizedExpression'],
  fields: ['name', 'global', 'calleeGlobal', 'argumentCount'],
  children: {
    callee: tokenContract,
    arguments: argumentContract,
    object: objectContract,
    property: tokenContract,
  },
} as const;
const declarationContract = {
  scope: true,
  copy: true,
  declaratorEditing: true,
  fields: ['kind'],
  children: {
    declarations: {
      route: 'VariableDeclarator',
      children: { id: aliasIdContract, init: initializerContract },
    },
  },
} as const;
const referenceContract = {
  fields: ['name'],
  scope: true,
  ancestry: {
    mode: 'findParent',
    routes: {
      ObjectProperty: { fields: ['shorthand'] },
      MemberExpression: {
        children: {
          object: { route: 'Expression', unwrap: ['ParenthesizedExpression'] },
          property: tokenContract,
        },
      },
      AssignmentExpression: {
        children: { left: { route: 'MemberExpression', unwrap: ['ParenthesizedExpression'] } },
      },
    },
  },
} as const;
type DeclarationPath = ContractPath<'VariableDeclaration', typeof declarationContract>;
type ReferencePath = Parameters<
  Extract<
    TypedVisitorHandler<'ReferencedIdentifier', typeof referenceContract, InlineRequiresState>,
    (...args: any[]) => void
  >
>[0];
interface InlineRequiresState {
  declarations: DeclarationPath[];
  references: Map<number, ReferencePath>;
  expressions: Map<number, ExpressionFacts>;
  names: Set<string>;
  initializerNodes: Map<number, Set<number>>;
  bindings: Map<string, NativeBinding | null>;
}
interface ExpressionFacts {
  kind: 'call' | 'member' | 'identifier' | 'string';
  name?: string;
  argument?: number;
  argumentCount?: number;
  calleeId?: number;
  global?: boolean;
  object?: number;
  propertyId?: number;
  children?: Partial<Record<'object' | 'propertyId' | 'calleeId' | 'argument', ExpressionFacts>>;
}
const inlineableCalls = new Set([
  'require',
  '__noxcturnalImport',
  '__noxcturnalImportDefault',
  '__noxcturnalImportAll',
]);

export function isIgnoredRequire(context: { pluginData: unknown }, moduleName: string): boolean {
  // Metro always excludes Babel runtime helpers, even with an empty ignore list.
  // https://github.com/facebook/metro/blob/v0.88.2/packages/metro-transform-plugins/src/inline-requires-plugin.js#L645-L648
  if (moduleName.startsWith('@babel/runtime/')) return true;

  // Share the lookup between ESM lowering and require inlining for this transform.
  const data = expoPluginData(context);
  const { nonInlinedRequires } = data.input.options;
  if (!nonInlinedRequires?.length) return false;
  data.ignoredRequires ??= new Set(nonInlinedRequires);
  return data.ignoredRequires.has(moduleName);
}

function readInitializer(
  init: ContractPath<typeof initializerContract.route, typeof initializerContract>,
  state: InlineRequiresState
) {
  const ids = new Set<number>();
  const record = (path: Pick<NodePathView, 'id'>, facts: ExpressionFacts) => {
    ids.add(path.id);
    state.expressions.set(path.id, facts);
    return path.id;
  };
  const token = (
    path: NodePathView<{ type: string; name?: unknown; value?: unknown; global?: unknown }> | null
  ) => {
    if (!path) return undefined;
    return record(
      path,
      path.node.type === 'Identifier'
        ? { kind: 'identifier', name: String(path.node.name), global: path.node.global === true }
        : { kind: 'string', name: String(path.node.value) }
    );
  };
  const resolver = (
    path: ContractPath<typeof resolverContract.route, typeof resolverContract> | null
  ) => {
    if (!path) return undefined;
    if (path.node.type === 'Identifier') return token(path);
    return record(path, {
      kind: 'member',
      object: token(path.getChild('object', { filter: true })),
      propertyId: token(path.getChild('property', { filter: true })),
    });
  };
  const argument = (
    path: ContractPath<typeof argumentContract.route, typeof argumentContract> | null
  ) => {
    if (!path) return undefined;
    if (path.node.type === 'StringLiteral') return token(path);
    return record(path, {
      kind: 'call',
      global: path.node.calleeGlobal,
      argumentCount: path.node.argumentCount,
      calleeId: resolver(path.getChild('callee', { filter: true })),
      argument: token(path.getChildList('arguments', { filter: true })[0] ?? null),
    });
  };
  const object = (
    path: ContractPath<typeof objectContract.route, typeof objectContract> | null
  ) => {
    if (!path) return undefined;
    if (path.node.type === 'Identifier') return token(path);
    return record(path, {
      kind: 'call',
      global: path.node.calleeGlobal,
      argumentCount: path.node.argumentCount,
      calleeId: token(path.getChild('callee', { filter: true })),
      argument: argument(path.getChildList('arguments', { filter: true })[0] ?? null),
    });
  };
  if (init.node.type === 'Identifier') token(init);
  else if (init.node.type === 'CallExpression')
    record(init, {
      kind: 'call',
      global: init.node.calleeGlobal,
      argumentCount: init.node.argumentCount,
      calleeId: token(init.getChild('callee', { filter: true })),
      argument: argument(init.getChildList('arguments', { filter: true })[0] ?? null),
    });
  else
    record(init, {
      kind: 'member',
      object: object(init.getChild('object', { filter: true })),
      propertyId: token(init.getChild('property', { filter: true })),
    });
  state.initializerNodes.set(init.id, ids);
}

function createInlineRequiresPlugin(nox: Noxcturnal): DefinedNativePlugin<InlineRequiresState> {
  const references = (names?: readonly string[]) =>
    nox.defineVisitor(
      names
        ? { route: 'ReferencedIdentifier', where: { name: { oneOf: names } } }
        : 'ReferencedIdentifier',
      referenceContract,
      (path, state: InlineRequiresState) => {
        state.references.set(path.id, path);
      }
    );
  return nox.defineNativePlugin<InlineRequiresState>({
    name: 'metro-inline-requires',
    editEffect: 'bindings',
    contract: { syntax: { anyOf: ['VariableDeclaration'] } },
    createState() {
      return {
        declarations: [],
        references: new Map(),
        expressions: new Map(),
        names: new Set(),
        initializerNodes: new Map(),
        bindings: new Map(),
      };
    },
    visitors: [
      nox.defineVisitor(
        { route: 'VariableDeclaration', parent: { route: 'Program' } },
        declarationContract,
        (declaration, state) => {
          state.declarations.push(declaration);
          for (const declarator of declaration.getChildList('declarations', { filter: true })) {
            const init = declarator.getChild('init', { filter: true });
            const id = declarator.getChild('id', { filter: true });
            if (!init || !id) continue;
            readInitializer(init, state);
            const facts = state.expressions.get(init.id)!;
            const value = facts.kind === 'member' ? state.expressions.get(facts.object!) : facts;
            const callee = value?.kind === 'call' ? state.expressions.get(value.calleeId!) : null;
            const direct =
              value?.kind === 'call' &&
              value.global &&
              callee?.kind === 'identifier' &&
              inlineableCalls.has(callee.name!);
            if (!direct && !(value?.kind === 'identifier' && state.names.has(value.name!)))
              continue;
            if (id.node.type === 'Identifier') state.names.add(id.node.name);
            else
              for (const property of id.getChildList('properties', { filter: true })) {
                const value = property.getChild('value', { filter: true });
                if (value?.node.type === 'Identifier') state.names.add(value.node.name);
              }
          }
        }
      ),
      nox.defineVisitor(
        'Program',
        {
          scope: true,
          controlFlow: ['nested-traverse'],
          nested: [references()],
        },
        {
          exit(program, state) {
            if (!state.names.size) return;
            const names = [...state.names];
            for (const binding of program.scope.getBindings(names))
              state.bindings.set(binding.name, binding);
            program.traverse([references(names)], state);
          },
        }
      ),
    ],
    post(context, state) {
      if (!state.names.size) return;
      let referenceOrder: Map<number, number> | undefined;
      const membersAssigned = new Map<string, Set<string>>();
      const renamed = new Set<string>();
      const removed = new Set<number>();
      const protectedScopes = new Set<string>();
      const inlined = new Map<number, ExpressionFacts>();
      const snapshots = new Map<number, Code>();
      const replacements = new Map<number, { path: ReferencePath; code: Code }>();
      const renamedBindings = new Map<number, { binding: NativeBinding; name: string }>();
      const expression = (id: number | undefined): ExpressionFacts | undefined => {
        if (id == null) return;
        return inlined.get(id) ?? state.expressions.get(id);
      };
      const child = (
        facts: ExpressionFacts | undefined,
        role: 'object' | 'propertyId' | 'calleeId' | 'argument'
      ) => facts?.children?.[role] ?? expression(facts?.[role]);
      const freeze = (facts: ExpressionFacts): ExpressionFacts => {
        if (facts.kind === 'identifier' || facts.kind === 'string') return facts;
        const children: ExpressionFacts['children'] = {};
        for (const role of ['object', 'propertyId', 'calleeId', 'argument'] as const) {
          const value = child(facts, role);
          if (value) children[role] = freeze(value);
        }
        return { ...facts, children };
      };
      // Metro clones the current initializer. Later alias edits must not change that copy,
      // including forward references and references inside the initializer itself.
      const cloneInitializer = (init: {
        id: number;
        copyExpression(options?: ExpressionCopyOptions): CopiedExpression;
      }): Code => {
        const nodes = state.initializerNodes.get(init.id)!;
        return init.copyExpression({
          substitutions: [...nodes]
            .filter((id) => snapshots.has(id))
            .map((id) => ({ target: context.copyTarget(id), replacement: snapshots.get(id)! })),
          renames: [...renamedBindings.values()].filter(({ binding }) =>
            binding.references.some((reference) => nodes.has(reference.id))
          ),
        });
      };
      for (const declaration of state.declarations) {
        const declarators = declaration.getChildList('declarations', { filter: true });

        for (const declarator of declarators) {
          const id = declarator.getChild('id', { filter: true });
          const init = declarator.getChild('init', { filter: true });
          if (!id || !init) continue;
          const aliases: { name: string; key?: string }[] = [];
          if (id.node.type === 'Identifier') aliases.push({ name: id.node.name });
          else {
            const properties = id.getChildList('properties', { filter: true });
            for (const property of properties) {
              const key = property.getChild('key', { filter: true });
              const value = property.getChild('value', { filter: true });
              if (
                property.node.type !== 'BindingProperty' ||
                property.node.computed ||
                value?.node.type !== 'Identifier' ||
                (key?.node.type !== 'Identifier' && key?.node.type !== 'StringLiteral')
              )
                break;
              aliases.push({
                name: value.node.name,
                key: key.node.type === 'Identifier' ? key.node.name : key.node.value,
              });
            }
            if (!properties.length || aliases.length !== properties.length) continue;
          }
          const facts = expression(init.id);
          const member = facts?.kind === 'member';
          if (id.node.type === 'ObjectPattern' && member) continue;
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
            !inlineableCalls.has(callee ?? '') ||
            typeof moduleName !== 'string' ||
            isIgnoredRequire(context, moduleName)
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
          const bindings = aliases.map((alias) => ({
            ...alias,
            binding: state.bindings.get(alias.name) ?? null,
          }));
          if (
            bindings.some(
              ({ key, binding }) =>
                !binding ||
                binding.references.some((ref) => ref.write) ||
                binding.declarations.length > 1 ||
                (key != null && membersAssigned.get(moduleName)?.has(key))
            )
          )
            continue;
          const references = bindings.flatMap(({ key, binding }) =>
            binding!.references.map((reference) => ({
              path: state.references.get(reference.id)!,
              key,
            }))
          );
          if (id.node.type === 'ObjectPattern') {
            const order = (referenceOrder ??= new Map(
              [...state.references.keys()].map((id, index) => [id, index])
            ));
            references.sort((a, b) => order.get(a.path?.id)! - order.get(b.path?.id)!);
          }
          for (const { path } of references) {
            const objectId = path.id;
            let parent = path.parentPath;
            while (parent?.type === 'ParenthesizedExpression') {
              parent = parent.parentPath;
            }
            let assignment = parent?.parentPath;
            while (assignment?.type === 'ParenthesizedExpression')
              assignment = assignment.parentPath;
            if (
              id.node.type !== 'Identifier' ||
              !parent ||
              !['StaticMemberExpression', 'ComputedMemberExpression'].includes(parent.node.type) ||
              assignment?.node.type !== 'AssignmentExpression' ||
              parent.getChild('object', { filter: true })?.id !== objectId ||
              assignment.getChild('left', { filter: true })?.id !== parent.id
            )
              continue;
            const property = parent.getChild('property', { filter: true });
            const name =
              property?.node.type === 'Identifier'
                ? property.node.name
                : property?.node.type === 'StringLiteral'
                  ? property.node.value
                  : null;
            if (typeof name === 'string') {
              const assigned = membersAssigned.get(moduleName) ?? new Set();
              assigned.add(name);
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
          if (validReferences.length !== references.length) continue;
          removed.add(declarator.id);
          for (const { path, key } of validReferences) {
            const scope = path.scope;
            const protection = `${scope.id}:${callee}`;
            let shadow = protectedScopes.has(protection) ? null : scope.getBindings([callee!])[0];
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
              shadow = shadow.scope.parent?.getBindings([callee!])[0];
            }
            protectedScopes.add(protection);
            const initializer = cloneInitializer(init);
            const copy: Code =
              key == null
                ? initializer
                : nox.isBindingIdentifier(key)
                  ? context.code.template`(${initializer}).${key}`
                  : context.code.template`(${initializer})[${context.code.stringLiteral(key)}]`;
            let replacement: Code = context.code.template`(${copy})`;
            const parent = path.parentPath;
            if (parent?.node.type === 'ObjectProperty' && parent.node.shorthand === true) {
              const key = path.node.name === '__proto__' ? '["__proto__"]' : String(path.node.name);
              replacement = context.code.template`${key}: ${replacement}`;
            }
            replacements.set(path.id, { path, code: replacement });
            snapshots.set(path.id, copy);
            inlined.set(
              path.id,
              key == null
                ? freeze(facts!)
                : {
                    kind: 'member',
                    children: { object: freeze(facts!), propertyId: { kind: 'string', name: key } },
                  }
            );
          }
        }
      }
      const removals = state.declarations.map((declaration) => ({
        declaration,
        selected: declaration
          .getChildList('declarations', { filter: true })
          .filter((declarator) => removed.has(declarator.id)),
      }));
      const removedNodes = new Set<number>();
      for (const { selected } of removals) {
        for (const declarator of selected) {
          const init = declarator.getChild('init', { filter: true });
          if (init)
            for (const id of state.initializerNodes.get(init.id) ?? []) removedNodes.add(id);
        }
      }
      for (const { path, code } of replacements.values()) {
        if (!removedNodes.has(path.id)) path.replaceWith(code);
      }
      for (const { declaration, selected } of removals)
        if (selected.length) declaration.removeDeclarators(selected);
    },
  });
}

export function createInlineRequiresPhases(nox: Noxcturnal): readonly PipelinePhase[] {
  return [
    nox.definePipelinePhase({
      name: 'metro-inline-requires',
      plugins: [createInlineRequiresPlugin(nox)],
    }),
  ];
}
