import type {
  ContractPath,
  NativeBinding,
  NodePathView,
  PluginContext,
  ScopedNodePath,
} from 'noxcturnal';

import type { Noxcturnal } from '../noxcturnal-transformer';

const runtimeSources = ['react/jsx-runtime', 'react/jsx-dev-runtime'];
const globals = new Map([
  ['jsx', '_jsx'],
  ['jsxs', '_jsxs'],
  ['jsxDEV', '_jsxDEV'],
  ['Fragment', '_Fragment'],
]);

interface WidgetPreparationState {
  scanned: boolean;
  helpers: Map<number, string>;
  namespaces: Set<number>;
  renamed: Set<number>;
  verified: Set<number>;
}

/** Run after JSX lowering and commit this phase before widget stringification. */
export function createExpoWidgetPreparationPlugin(nox: Noxcturnal) {
  const states = new WeakMap<PluginContext, WidgetPreparationState & { widget?: NodePathView }>();
  const imports = nox.defineVisitor(
    'ImportDeclaration',
    {
      fields: ['source', 'importKind'],
      scope: true,
      children: {
        specifiers: {
          route: 'ImportSpecifier|ImportNamespaceSpecifier|ImportDefaultSpecifier',
          fields: ['local', 'imported', 'importKind'],
        },
      },
    },
    (path) => {
      const state = states.get(path.context)!;
      if (!runtimeSources.includes(String(path.node.source)) || path.node.importKind === 'type')
        return;
      for (const specifier of path.getChildList('specifiers', { filter: true })) {
        const binding = path.scope.getBindings([specifier.node.local])[0];
        const id = binding?.declaration?.id;
        if (id == null || binding?.importKind !== 'value') continue;
        if (specifier.is('ImportNamespaceSpecifier')) state.namespaces.add(id);
        if (specifier.is('ImportSpecifier')) {
          const global = globals.get(specifier.node.imported);
          if (global) state.helpers.set(id, global);
        }
      }
    }
  );
  const requires = nox.defineVisitor(
    'VariableDeclarator',
    {
      scope: true,
      children: {
        id: { route: 'Identifier', fields: ['name'] },
        init: {
          route: 'CallExpression',
          fields: ['calleeName', 'calleeGlobal', 'staticArgument', 'argumentCount'],
        },
      },
    },
    (path) => {
      const state = states.get(path.context)!;
      const id = path.getChild('id', { filter: true });
      const init = path.getChild('init', { filter: true });
      if (
        !id ||
        init?.node.calleeName !== 'require' ||
        init.node.calleeGlobal !== true ||
        init.node.argumentCount !== 1 ||
        !runtimeSources.includes(String(init.node.staticArgument))
      )
        return;
      const binding = path.scope.getBindings([id.node.name])[0];
      if (binding?.declaration) state.namespaces.add(binding.declaration.id);
    }
  );

  const reference = nox.defineVisitor(
    'ReferencedIdentifier',
    {
      fields: ['name', 'write'],
      scope: true,
      ancestry: {
        mode: 'findParent',
        routes: {
          ObjectProperty: {
            fields: ['shorthand', 'key', 'computed'],
            children: { value: { route: 'Identifier' } },
          },
        },
      },
    },
    (path) => {
      const state = states.get(path.context)!;
      const binding = path.scope.getBindings([path.node.name])[0];
      const id = binding?.declaration?.id;
      if (id != null && state.namespaces.has(id)) assertUnmodified(path, binding!);
      const replacement = id == null ? undefined : state.helpers.get(id);
      if (!replacement) return;
      assertUnmodified(path, binding!);
      if (path.node.write) return;
      prepareGlobal(path, replacement, binding!, state);
      const identifier = path.context.code.identifier(replacement);
      const property = path.parentPath;
      if (
        property?.node.type === 'ObjectProperty' &&
        property.node.shorthand === true &&
        property.node.computed === false &&
        property.getChild('value', { filter: true })?.id === path.id
      ) {
        property.replaceWith(
          path.context.code
            .template`[${path.context.code.stringLiteral(String(property.node.key))}]: ${identifier}`
        );
      } else {
        path.replaceWith(identifier);
      }
    }
  );
  const member = nox.defineVisitor(
    'StaticMemberExpression|ComputedMemberExpression',
    {
      fields: ['property', 'write'],
      scope: true,
      ancestry: { mode: 'findParent' },
      children: { object: { route: 'Identifier', fields: ['name'] } },
    },
    (path) => {
      const state = states.get(path.context)!;
      const object = path.getChild('object', { filter: true });
      if (!object || path.node.write) return;
      const binding = path.scope.getBindings([object.node.name])[0];
      if (!binding?.declaration || !state.namespaces.has(binding.declaration.id)) return;
      assertUnmodified(path, binding);
      const replacement = globals.get(String(path.node.property));
      if (!replacement) return;
      prepareGlobal(path, replacement, binding, state);
      path.replaceWith(path.context.code.identifier(replacement));
    }
  );
  function assertUnmodified(
    path: ScopedNodePath & { buildCodeFrameError(message: string): Error },
    binding: NativeBinding
  ) {
    const verified = states.get(path.context)!.verified;
    const id = binding.declaration!.id;
    if (verified.has(id)) return;
    if (binding.references.some((reference) => reference.write || reference.memberWrite)) {
      throw path.buildCodeFrameError(
        `Widget runtime binding "${binding.name}" is reassigned or mutated. ` +
          'Serialized widgets require unmodified JSX runtime helpers. Keep the runtime binding and its helpers unchanged.'
      );
    }
    verified.add(id);
  }
  function prepareGlobal(
    path: ScopedNodePath,
    name: string,
    runtimeBinding: NativeBinding,
    state: WidgetPreparationState & { widget?: NodePathView }
  ) {
    const collision = path.scope.getBindings([name])[0];
    if (
      !collision ||
      collision.global ||
      collision.declaration?.id === runtimeBinding.declaration?.id
    )
      return;
    const owner = collision.path;
    if (
      !owner ||
      !state.widget ||
      !(owner.id === state.widget.id || owner.findParent((p) => p.id === state.widget!.id))
    )
      return;
    const id = collision.declaration!.id;
    if (state.renamed.has(id)) return;
    state.renamed.add(id);
    collision.scope!.rename(name, collision.scope!.generateUid(name));
  }
  const contract = {
    ancestry: {
      mode: 'parent' as const,
      routes: { ObjectProperty: { fields: ['kind'] as const } },
    },
    controlFlow: ['dynamic-subscriptions', 'nested-traverse'] as const,
    nested: [reference, member, imports, requires],
  };
  const visit = (
    path: ContractPath<'Function|ArrowFunctionExpression', typeof contract>,
    state: WidgetPreparationState & { widget?: NodePathView }
  ) => {
    const parent = path.parentPath;
    if (
      parent?.node.type === 'ObjectProperty' &&
      (parent.node.kind === 'get' || parent.node.kind === 'set')
    )
      return;
    states.set(path.context, state);
    if (!state.scanned) {
      state.scanned = true;
      path.context.revisitProgram([imports, requires]);
    }
    const previous = state.widget;
    state.widget = path;
    path.traverse([reference, member]);
    state.widget = previous;
  };
  return nox.defineNativePlugin({
    name: 'expo-widget-preparation',
    editEffect: 'bindings',
    createState: (): WidgetPreparationState => ({
      scanned: false,
      helpers: new Map(),
      namespaces: new Set(),
      renamed: new Set(),
      verified: new Set(),
    }),
    visitors: [
      nox.defineVisitor(
        {
          route: 'Function|ArrowFunctionExpression',
          children: {
            body: {
              route: 'FunctionBody',
              children: {
                directives: { route: 'Directive', where: { value: { equals: 'widget' } } },
              },
            },
          },
        },
        contract,
        visit
      ),
    ],
  });
}
