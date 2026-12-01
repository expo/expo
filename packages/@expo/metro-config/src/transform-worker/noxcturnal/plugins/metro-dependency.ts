import { createHash } from 'node:crypto';
import type { DefinedNativePlugin, DefinedVisitor, NativeNodePath } from 'noxcturnal';
import { isStatementType } from 'noxcturnal';

import type { AsyncDependencyType, Dependency } from '../../collect-dependencies';
import {
  metroPluginData,
  expoPluginData,
  type Noxcturnal,
  type NoxcturnalMetroTransformInput,
} from '../noxcturnal-transformer';

export interface MetroDependencyState {
  dependencies: Map<
    string,
    Dependency & { index: number; imports: number; exportNameSet?: Set<string> }
  >;
  keepRequireNames: boolean;
  disableModuleWrapping: boolean;
  hasAsyncRequireShim: boolean;
  requireName: string;
  importDefaultName: string;
  importAllName: string;
  dependencyMapName: string;
}

export function nativeModuleNameArgument(
  state: MetroDependencyState,
  name: string,
  optional = false
): string {
  return state.keepRequireNames || optional ? `, ${JSON.stringify(name)}` : '';
}

export function nativeRequireCall(
  state: MetroDependencyState,
  index: number,
  name: string,
  optional = false,
  callee = state.requireName
): string {
  if (state.disableModuleWrapping) return `${callee}(${JSON.stringify(name)})`;
  return `${callee}(${state.dependencyMapName}[${index}]${nativeModuleNameArgument(state, name, optional)})`;
}

function addUnwrappedAsyncRequireShim(
  call: Pick<NativeNodePath, 'getSource' | 'replaceWith'>,
  state: MetroDependencyState,
  runtimeName: string
) {
  if (state.hasAsyncRequireShim) return;
  state.hasAsyncRequireShim = true;
  call.replaceWith({
    kind: 'composite',
    parts: [
      `(function (promise) { ${state.requireName}(${JSON.stringify(runtimeName)}); return promise; })(`,
      call.getSource(),
      ')',
    ],
  });
}

const OPTIONAL_DEPENDENCY_ANCESTRY = {
  mode: 'findParent',
  routes: {
    MemberExpression: {
      fields: ['computed', 'property'],
      children: { object: { route: 'Expression' } },
    },
    CallExpression: {
      fields: ['optional', 'argumentCount'],
      children: {
        callee: { route: 'Expression' },
        arguments: { route: 'Expression', fields: ['name', 'value'] },
      },
    },
    Statement: {},
    TryStatement: {
      children: { block: { route: 'BlockStatement' } },
    },
  },
} as const;

interface OptionalDependencyChild {
  readonly id: number;
  readonly node: {
    readonly type: string;
    readonly name?: unknown;
    readonly computed?: unknown;
    readonly property?: unknown;
  };
}

interface OptionalDependencyAncestor extends OptionalDependencyChild {
  readonly node: OptionalDependencyChild['node'] & {
    readonly optional?: unknown;
    readonly argumentCount?: number;
  };
  readonly parentPath: OptionalDependencyAncestor | null;
  getChild(role: string): OptionalDependencyChild | null;
  getChildList(role: string): readonly OptionalDependencyChild[];
}

function isOptionalMetroDependency(
  input: NoxcturnalMetroTransformInput,
  name: string,
  path: {
    readonly id: number;
    readonly parentPath: OptionalDependencyAncestor | null;
  },
  checkPromiseChain = false
): boolean {
  if (name === input.config.asyncRequireModulePath) return false;
  const setting = input.config.allowOptionalDependencies;
  if (!setting || (typeof setting === 'object' && setting.exclude.includes(name))) {
    return false;
  }
  let promiseChainActive = checkPromiseChain;
  let expectedObjectId = path.id;
  let memberId: number | null = null;
  let method: unknown = null;
  let statementCount = 0;
  let tryBlockResolved = false;

  for (let ancestor = path.parentPath; ancestor; ancestor = ancestor.parentPath) {
    if (promiseChainActive) {
      if (memberId == null) {
        if (
          (ancestor.node.type === 'StaticMemberExpression' ||
            ancestor.node.type === 'ComputedMemberExpression') &&
          ancestor.node.computed === false &&
          ancestor.getChild('object')?.id === expectedObjectId
        ) {
          memberId = ancestor.id;
          method = ancestor.node.property;
        } else {
          promiseChainActive = false;
        }
      } else {
        if (
          ancestor.node.type === 'CallExpression' &&
          ancestor.node.optional !== true &&
          ancestor.getChild('callee')?.id === memberId
        ) {
          const callback =
            method === 'catch' && (ancestor.node.argumentCount ?? 0) >= 1
              ? ancestor.getChildList('arguments')[0]
              : method === 'then' && (ancestor.node.argumentCount ?? 0) >= 2
                ? ancestor.getChildList('arguments')[1]
                : null;
          if (
            callback != null &&
            callback.node.type !== 'NullLiteral' &&
            !(callback.node.type === 'Identifier' && callback.node.name === 'undefined')
          ) {
            return true;
          }
          expectedObjectId = ancestor.id;
          memberId = null;
          method = null;
        } else {
          promiseChainActive = false;
        }
      }
    }

    if (!tryBlockResolved && isStatementType(ancestor.node.type)) {
      if (ancestor.node.type === 'BlockStatement') {
        tryBlockResolved = true;
        const parent = ancestor.parentPath;
        if (parent?.node.type === 'TryStatement' && parent.getChild('block')?.id === ancestor.id) {
          return true;
        }
      } else if (++statementCount >= 3) {
        tryBlockResolved = true;
      }
    }

    if (!promiseChainActive && tryBlockResolved) return false;
  }
  return false;
}

function reconcileDependencyOptionality(
  state: MetroDependencyState,
  key: string,
  dependency: MetroDependencyState['dependencies'] extends Map<string, infer T> ? T : never,
  optional: boolean
) {
  if (dependency.data.isOptional && !optional) {
    const required = {
      ...dependency,
      data: {
        ...dependency.data,
        isOptional: false,
      },
    };
    state.dependencies.set(key, required);
    return required;
  }
  return dependency;
}

function isIgnoredDynamicImport(path: {
  getComments(relation: 'inner'): readonly { value: string }[];
}): boolean {
  return path
    .getComments('inner')
    .some((comment) => /@metro-ignore|webpackIgnore\s*:\s*true/.test(comment.value));
}

const workerSelector = {
  route: 'NewExpression',
  where: { calleeName: { oneOf: ['Worker', 'SharedWorker'] } },
  children: {
    arguments: {
      route: 'NewExpression',
      index: 0,
      children: {
        callee: { route: 'Identifier', where: { name: { equals: 'URL' } } },
        arguments: { route: 'StringLiteral', index: 0 },
      },
    },
  },
} as const;
const workerContract = {
  fields: ['calleeName'],
  scope: true,
  children: {
    callee: { route: 'Identifier' },
    arguments: {
      route: 'NewExpression',
      children: { arguments: { route: 'StringLiteral', fields: ['value'] } },
    },
  },
} as const;

function dependencyDiagnosticKey(
  name: string,
  isESMImport: boolean,
  asyncType: AsyncDependencyType | null = null
): string {
  return JSON.stringify([name, isESMImport, asyncType]);
}

/** Source diagnostics belong to a dependency request, never to a later node identity. */
export function createMetroDependencyDiagnosticsPlugin(
  nox: Noxcturnal,
  kinds: { imports: boolean; requires: boolean; workers: boolean }
): DefinedNativePlugin<Set<number>> {
  type DiagnosticPath = Pick<NativeNodePath, 'id' | 'context' | 'getLocation'>;
  const record = (
    path: DiagnosticPath,
    seen: Set<number>,
    name: string,
    isESMImport: boolean,
    asyncType: AsyncDependencyType | null = null
  ) => {
    const { input, dependencyDiagnostics } = expoPluginData(path.context);
    // A parser adapter may have printed a different input. Such coordinates cannot frame the source.
    if (path.context.source !== input.source || seen.has(path.id)) return;
    seen.add(path.id);
    const key = dependencyDiagnosticKey(name, isESMImport, asyncType);
    const locations = dependencyDiagnostics.get(key) ?? [];
    locations.push(path.getLocation());
    dependencyDiagnostics.set(key, locations);
  };
  const recordEsm = (path: DiagnosticPath & { node: { source?: unknown } }, seen: Set<number>) => {
    if (typeof path.node.source === 'string') record(path, seen, path.node.source, true);
  };
  const visitors: DefinedVisitor<Set<number>>[] = [];
  if (kinds.imports) {
    visitors.push(
      nox.defineVisitor(
        {
          route: 'ImportDeclaration',
          where: { importKind: { equals: 'value' }, specifierCount: { equals: 0 } },
        },
        { fields: ['source'] },
        recordEsm
      ),
      nox.defineVisitor(
        {
          route: 'ImportDeclaration',
          where: { importKind: { equals: 'value' } },
          children: {
            specifiers: { route: 'ImportDefaultSpecifier|ImportNamespaceSpecifier' },
          },
        },
        { fields: ['source'] },
        recordEsm
      ),
      nox.defineVisitor(
        {
          route: 'ImportDeclaration',
          where: { importKind: { equals: 'value' } },
          children: {
            specifiers: {
              route: 'ImportSpecifier',
              where: { importKind: { equals: 'value' } },
            },
          },
        },
        { fields: ['source'] },
        recordEsm
      ),
      nox.defineVisitor(
        { route: 'ExportAllDeclaration', where: { exportKind: { equals: 'value' } } },
        { fields: ['source'] },
        recordEsm
      ),
      nox.defineVisitor(
        {
          route: 'ExportNamedDeclaration',
          where: { exportKind: { equals: 'value' }, specifierCount: { equals: 0 } },
        },
        { fields: ['source'] },
        recordEsm
      ),
      nox.defineVisitor(
        {
          route: 'ExportNamedDeclaration',
          where: { exportKind: { equals: 'value' } },
          children: {
            specifiers: {
              route: 'ExportSpecifier',
              where: { exportKind: { equals: 'value' } },
            },
          },
        },
        { fields: ['source'] },
        recordEsm
      ),
      nox.defineVisitor(
        { route: 'ImportExpression', children: { source: { route: 'StringLiteral' } } },
        { fields: ['staticArgument'] },
        (path, seen: Set<number>) => {
          if (typeof path.node.staticArgument === 'string')
            record(path, seen, path.node.staticArgument, true, 'async');
        }
      )
    );
  }
  if (kinds.requires) {
    visitors.push(
      nox.defineVisitor(
        'CallExpression',
        {
          fields: ['calleePath', 'staticArgument', 'argumentCount'],
          where: {
            calleePath: {
              oneOf: [
                'require',
                'require.context',
                'require.resolveWeak',
                'require.unstable_resolveWorker',
                '__prefetchImport',
                'require.unstable_importMaybeSync',
              ],
            },
            calleeGlobal: { equals: true },
          },
        },
        (path, seen: Set<number>) => {
          const name = path.node.staticArgument;
          if (typeof name !== 'string') return;
          switch (path.node.calleePath) {
            case 'require':
              if (path.node.argumentCount === 1) record(path, seen, name, false);
              break;
            case 'require.context':
              record(path, seen, name, false);
              break;
            case 'require.resolveWeak':
              record(path, seen, name, false, 'weak');
              break;
            case 'require.unstable_resolveWorker':
              record(path, seen, name, false, 'worker');
              break;
            case '__prefetchImport':
              record(path, seen, name, true, 'prefetch');
              break;
            case 'require.unstable_importMaybeSync':
              record(path, seen, name, true, 'maybeSync');
              break;
          }
        }
      )
    );
  }
  if (kinds.workers) {
    visitors.push(
      nox.defineVisitor(workerSelector, workerContract, (path, seen: Set<number>) => {
        if (path.scope.hasBinding(String(path.node.calleeName)) || path.scope.hasBinding('URL'))
          return;
        const source = path
          .getChildList('arguments', { filter: true })[0]
          ?.getChildList('arguments', { filter: true })[0];
        if (source) record(path, seen, source.node.value, false, 'worker');
      })
    );
  }
  return nox.defineNativePlugin<Set<number>>({
    name: 'metro-source-dependency-diagnostics',
    editEffect: 'none',
    createState: () => new Set(),
    visitors,
  });
}

function registerCommonJsDependency(
  state: MetroDependencyState,
  name: string,
  location: ReturnType<NativeNodePath['getLocation']>,
  optional = false
) {
  const key = `${name}\0require`;
  let dependency = state.dependencies.get(key);
  if (!dependency) {
    dependency = {
      name,
      index: state.dependencies.size,
      imports: 0,
      data: {
        key: dependencyKeyHash(key),
        asyncType: null,
        isESMImport: false,
        ...(optional ? { isOptional: true } : {}),
        locs: [],
        exportNames: ['*'],
      },
    };
    state.dependencies.set(key, dependency);
  } else {
    dependency = reconcileDependencyOptionality(state, key, dependency, optional);
  }
  dependency.imports++;
  (dependency.data.locs as any[]).push(location);
  return dependency;
}

export function registerNativeEsmDependency(
  state: MetroDependencyState,
  name: string,
  location: ReturnType<NativeNodePath['getLocation']>,
  exportNames: readonly string[] = ['*']
) {
  const key = `${name}\0import`;
  let dependency = state.dependencies.get(key);
  if (!dependency) {
    dependency = {
      name,
      index: state.dependencies.size,
      imports: 0,
      data: {
        key: dependencyKeyHash(key),
        asyncType: null,
        isESMImport: true,
        locs: [],
        exportNames: [],
      },
      exportNameSet: new Set(exportNames),
    };
    state.dependencies.set(key, dependency);
  } else {
    for (const exportName of exportNames) {
      dependency.exportNameSet!.add(exportName);
    }
  }
  dependency.imports++;
  (dependency.data.locs as any[]).push(location);
  return dependency;
}

function dependencyKeyHash(key: string): string {
  return createHash('sha1').update(key).digest('base64');
}

export function createMetroDependencyPlugin(
  nox: Noxcturnal
): DefinedNativePlugin<MetroDependencyState> {
  return nox.defineNativePlugin<MetroDependencyState>({
    name: 'metro-collect-static-commonjs-dependencies',
    contract: {
      queries: [
        {
          globals: [{ name: '_$$_IMPORT_DEFAULT' }, { name: '_$$_IMPORT_ALL' }],
        },
      ],
      metadata: {
        writes: [
          'dependencies',
          'dependencyMapName',
          'metroRequireName',
          'metroImportDefaultName',
          'metroImportAllName',
        ],
      },
    },
    pre(context) {
      // One declared query seeds both program-level global checks. The scope
      // facade then serves hasGlobal() from the session cache instead of making
      // two synchronous native calls for every module.
      context.query({
        globals: [{ name: '_$$_IMPORT_DEFAULT' }, { name: '_$$_IMPORT_ALL' }],
      });
    },
    createState: (context) => {
      const { input, shared } = metroPluginData(context);
      shared.sawImportSyntax = false;
      return (shared.state = {
        dependencies: new Map(),
        keepRequireNames: input.options.dev,
        disableModuleWrapping: input.config.unstable_disableModuleWrapping === true,
        hasAsyncRequireShim: false,
        requireName: 'require',
        importDefaultName: '$$_IMPORT_DEFAULT',
        importAllName: '$$_IMPORT_ALL',
        dependencyMapName: 'dependencyMap',
      });
    },
    visitors: [
      nox.defineVisitor(
        'Program',
        { scope: true },
        {
          enter(program, state: MetroDependencyState) {
            const { input, normalizePseudoGlobals } = metroPluginData(program.context);
            if (normalizePseudoGlobals) {
              state.requireName = program.scope.hasBinding('r')
                ? program.scope.generateUid('r')
                : 'r';
              state.importDefaultName = program.scope.hasBinding('i')
                ? program.scope.generateUid('i')
                : 'i';
              state.importAllName = program.scope.hasBinding('a')
                ? program.scope.generateUid('a')
                : 'a';
            } else if (!state.disableModuleWrapping) {
              state.requireName = 'require';
              state.importDefaultName = program.scope.hasGlobal('_$$_IMPORT_DEFAULT')
                ? '_$$_IMPORT_DEFAULT'
                : program.scope.generateUid('$$_IMPORT_DEFAULT');
              state.importAllName = program.scope.hasGlobal('_$$_IMPORT_ALL')
                ? '_$$_IMPORT_ALL'
                : program.scope.generateUid('$$_IMPORT_ALL');
            }
            const reservedDependencyMap = input.config.unstable_dependencyMapReservedName;
            if (reservedDependencyMap && program.scope.hasBinding(reservedDependencyMap)) {
              program.unsupported('reserved-dependency-map-name-collision');
            }
            state.dependencyMapName =
              reservedDependencyMap ??
              (normalizePseudoGlobals && !program.scope.hasBinding('d')
                ? 'd'
                : program.scope.generateUid('dependencyMap'));
          },
        }
      ),
      nox.defineVisitor(
        'ImportExpression',
        {
          ancestry: OPTIONAL_DEPENDENCY_ANCESTRY,
          comments: 'inner',
          children: { source: { route: 'StringLiteral', fields: ['value'] } },
        },
        (call, state: MetroDependencyState) => {
          const { input, collectOnly } = metroPluginData(call.context);
          if (isIgnoredDynamicImport(call)) return;
          const source = call.getChild('source');
          const sourceValue = source?.node.value;
          if (source?.node.type !== 'StringLiteral' || typeof sourceValue !== 'string') {
            call.unsupported('dynamic-async-dependency');
            return;
          }
          const name = sourceValue;
          const optional = isOptionalMetroDependency(input, name, call, true);
          const targetKey = `${name}\0import\0async`;
          let target = state.dependencies.get(targetKey);
          if (!target) {
            target = {
              name,
              index: state.dependencies.size,
              imports: 0,
              data: {
                key: dependencyKeyHash(targetKey),
                asyncType: 'async',
                isESMImport: true,
                ...(optional ? { isOptional: true } : {}),
                locs: [],
                exportNames: ['*'],
              },
            };
            state.dependencies.set(targetKey, target);
          } else {
            target = reconcileDependencyOptionality(state, targetKey, target, optional);
          }
          target.imports++;
          (target.data.locs as any[]).push(call.getLocation());

          const runtimeName = input.config.asyncRequireModulePath;
          const runtimeKey = `${runtimeName}\0require`;
          let runtime = state.dependencies.get(runtimeKey);
          if (!runtime) {
            runtime = {
              name: runtimeName,
              index: state.dependencies.size,
              imports: 0,
              data: {
                key: dependencyKeyHash(runtimeKey),
                asyncType: null,
                isESMImport: false,
                locs: [],
                exportNames: ['*'],
              },
            };
            state.dependencies.set(runtimeKey, runtime);
          }
          runtime.imports++;
          (runtime.data.locs as any[]).push(call.getLocation());
          if (!collectOnly && state.disableModuleWrapping) {
            addUnwrappedAsyncRequireShim(call, state, runtimeName);
          }
          if (!collectOnly && !state.disableModuleWrapping) {
            call.replaceWith({
              code: `${nativeRequireCall(state, runtime.index, runtimeName)}(${state.dependencyMapName}[${target.index}], ${state.dependencyMapName}.paths${nativeModuleNameArgument(state, name, target.data.isOptional)})`,
              mapping: 'anchor-boundaries',
            });
          }
        }
      ),
      nox.defineVisitor(
        'NewExpression',
        {
          fields: ['calleeName', 'argumentCount'],
        },
        (worker, state: MetroDependencyState) => {
          const callee = worker.node.calleeName;
          if (callee !== 'Worker' && callee !== 'SharedWorker') return;
          const source = worker.getSource().text();
          const match = source.match(
            /^(new\s+(?:Worker|SharedWorker)\s*\(\s*new\s+URL\s*\(\s*)(['"])([^'"]+)\2/
          );
          if (!match) return;
          const name = match[3]!;

          const { input, collectOnly } = metroPluginData(worker.context);
          const targetKey = `${name}\0require\0worker`;
          let target = state.dependencies.get(targetKey);
          if (!target) {
            target = {
              name,
              index: state.dependencies.size,
              imports: 0,
              data: {
                key: dependencyKeyHash(targetKey),
                asyncType: 'worker',
                isESMImport: false,
                locs: [],
                exportNames: ['*'],
              },
            };
            state.dependencies.set(targetKey, target);
          }
          target.imports++;
          (target.data.locs as any[]).push(worker.getLocation());

          const runtimeName = input.config.asyncRequireModulePath;
          const runtimeKey = `${runtimeName}\0require`;
          let runtime = state.dependencies.get(runtimeKey);
          if (!runtime) {
            runtime = {
              name: runtimeName,
              index: state.dependencies.size,
              imports: 0,
              data: {
                key: dependencyKeyHash(runtimeKey),
                asyncType: null,
                isESMImport: false,
                locs: [],
                exportNames: ['*'],
              },
            };
            state.dependencies.set(runtimeKey, runtime);
          }
          runtime.imports++;
          (runtime.data.locs as any[]).push(worker.getLocation());
          if (collectOnly) return;

          const requireRuntime = nativeRequireCall(state, runtime.index, runtimeName);
          const resolved = `${requireRuntime}.unstable_resolve(${state.dependencyMapName}[${target.index}], ${state.dependencyMapName}.paths)`;
          const rewritten = source
            // A shared worker is keyed by its script URL, and a per-document Object URL would give
            // every document its own worker, so `new SharedWorker` keeps its constructor
            .replace(/^new\s+Worker\b/, `new (${requireRuntime}.unstable_createWorker)`)
            .replace(`${match[2]}${name}${match[2]}`, resolved);
          worker.replaceWith({
            code: rewritten,
            mapping: 'anchor-boundaries',
          });
        }
      ),
      nox.defineVisitor(
        'CallExpression',
        {
          fields: ['calleeName', 'calleePath', 'calleeGlobal', 'staticArgument', 'argumentCount'],
          comments: 'inner',
          where: {
            calleePath: {
              oneOf: [
                '__noxcturnalImport',
                'require.context',
                'require.resolveWeak',
                'require.unstable_resolveWorker',
                'import',
                '__prefetchImport',
                'require.unstable_importMaybeSync',
                'require',
              ],
            },
          },
          ancestry: OPTIONAL_DEPENDENCY_ANCESTRY,
          children: {
            arguments: {
              route: 'Expression',
              fields: ['name', 'value', 'pattern', 'flags'],
            },
          },
        },
        (call, state: MetroDependencyState) => {
          const { input, collectOnly } = metroPluginData(call.context);
          const callee = String(call.node.calleePath ?? call.node.calleeName ?? '');
          const isGlobalRequire = call.node.calleeGlobal === true;
          if (callee === '__noxcturnalImport' && call.node.calleeGlobal === true) {
            if (call.node.argumentCount !== 1 || typeof call.node.staticArgument !== 'string') {
              call.unsupported('invalid-native-esm-import');
            }
            const name = call.node.staticArgument as string;
            const dependency = registerNativeEsmDependency(state, name, call.getLocation());
            if (!collectOnly) {
              call.replaceWith({
                code: nativeRequireCall(state, dependency.index, name),
                mapping: 'anchor-boundaries',
              });
            }
            return;
          }
          if (
            callee === 'require.context' &&
            isGlobalRequire &&
            input.config.unstable_allowRequireContext === true
          ) {
            const args = call.getChildList('arguments');
            const directory = args[0]?.node.value;
            if (args.length < 1 || args.length > 4 || typeof directory !== 'string') {
              call.unsupported('unsupported-require-context-arguments');
            }
            const recursiveArg = args[1];
            const recursive =
              recursiveArg == null ||
              (recursiveArg.node.type === 'Identifier' && recursiveArg.node.name === 'undefined')
                ? true
                : recursiveArg.node.type === 'BooleanLiteral' &&
                    typeof recursiveArg.node.value === 'boolean'
                  ? recursiveArg.node.value
                  : null;
            if (recursive == null) call.unsupported('unsupported-require-context-recursive');

            let pattern = '.*';
            let flags = '';
            const filterArg = args[2];
            if (
              filterArg &&
              !(filterArg.node.type === 'Identifier' && filterArg.node.name === 'undefined')
            ) {
              if (filterArg.node.type !== 'RegExpLiteral') {
                call.unsupported('unsupported-require-context-filter');
              }
              if (
                typeof filterArg.node.pattern !== 'string' ||
                typeof filterArg.node.flags !== 'string'
              ) {
                call.unsupported('unsupported-require-context-filter');
              }
              pattern = filterArg.node.pattern as string;
              flags = filterArg.node.flags as string;
            }

            const modeArg = args[3];
            const modeValue = modeArg?.node.value;
            const mode =
              modeArg == null ||
              (modeArg.node.type === 'Identifier' && modeArg.node.name === 'undefined')
                ? 'sync'
                : typeof modeValue === 'string' &&
                    ['sync', 'eager', 'lazy', 'lazy-once'].includes(modeValue)
                  ? modeValue
                  : null;
            if (mode == null) call.unsupported('unsupported-require-context-mode');

            const optional = isOptionalMetroDependency(input, directory as string, call);
            const key = `${directory}\0require\0context\0${recursive}\0${pattern}\0${flags}\0${mode}`;
            let dependency = state.dependencies.get(key);
            if (!dependency) {
              dependency = {
                name: directory as string,
                index: state.dependencies.size,
                imports: 0,
                data: {
                  key: dependencyKeyHash(key),
                  asyncType: null,
                  isESMImport: false,
                  ...(optional ? { isOptional: true } : {}),
                  locs: [],
                  exportNames: ['*'],
                  contextParams: {
                    recursive: recursive as boolean,
                    filter: { pattern, flags },
                    mode: mode as 'sync' | 'eager' | 'lazy' | 'lazy-once',
                  },
                },
              };
              state.dependencies.set(key, dependency);
            } else {
              dependency = reconcileDependencyOptionality(state, key, dependency, optional);
            }
            dependency.imports++;
            (dependency.data.locs as any[]).push(call.getLocation());
            if (!collectOnly && state.disableModuleWrapping) {
              call.replaceWith({
                kind: 'composite',
                parts: [
                  `${state.requireName}(`,
                  ...args.flatMap((argument, index) =>
                    index === 0 ? [argument.getSource()] : [', ', argument.getSource()]
                  ),
                  ')',
                ],
              });
            } else if (!collectOnly) {
              call.replaceWith({
                code: nativeRequireCall(
                  state,
                  dependency.index,
                  directory as string,
                  dependency.data.isOptional
                ),
                mapping: 'anchor-boundaries',
              });
            }
            return;
          }
          if (callee === 'require.resolveWeak' && isGlobalRequire) {
            if (call.node.argumentCount !== 1 || typeof call.node.staticArgument !== 'string') {
              call.unsupported('invalid-require-resolve-weak');
            }
            const name = call.node.staticArgument as string;
            const optional = isOptionalMetroDependency(input, name, call);
            const key = `${name}\0require\0weak`;
            let dependency = state.dependencies.get(key);
            if (!dependency) {
              dependency = {
                name,
                index: state.dependencies.size,
                imports: 0,
                data: {
                  key: dependencyKeyHash(key),
                  asyncType: 'weak',
                  isESMImport: false,
                  ...(optional ? { isOptional: true } : {}),
                  locs: [],
                  exportNames: ['*'],
                },
              };
              state.dependencies.set(key, dependency);
            } else {
              dependency = reconcileDependencyOptionality(state, key, dependency, optional);
            }
            dependency.imports++;
            (dependency.data.locs as any[]).push(call.getLocation());
            if (!collectOnly) {
              call.replaceWith({
                code: `${state.dependencyMapName}[${dependency.index}]`,
                mapping: 'anchor-boundaries',
              });
            }
            return;
          }
          if (callee === 'require.unstable_resolveWorker' && isGlobalRequire) {
            if (call.node.argumentCount !== 1 || typeof call.node.staticArgument !== 'string') {
              call.unsupported('invalid-require-resolve-worker');
            }
            const name = call.node.staticArgument as string;
            const optional = isOptionalMetroDependency(input, name, call);
            const targetKey = `${name}\0require\0worker`;
            let target = state.dependencies.get(targetKey);
            if (!target) {
              target = {
                name,
                index: state.dependencies.size,
                imports: 0,
                data: {
                  key: dependencyKeyHash(targetKey),
                  asyncType: 'worker',
                  isESMImport: false,
                  ...(optional ? { isOptional: true } : {}),
                  locs: [],
                  exportNames: ['*'],
                },
              };
              state.dependencies.set(targetKey, target);
            } else {
              target = reconcileDependencyOptionality(state, targetKey, target, optional);
            }
            target.imports++;
            (target.data.locs as any[]).push(call.getLocation());

            const runtimeName = input.config.asyncRequireModulePath;
            const runtimeKey = `${runtimeName}\0require`;
            let runtime = state.dependencies.get(runtimeKey);
            if (!runtime) {
              runtime = {
                name: runtimeName,
                index: state.dependencies.size,
                imports: 0,
                data: {
                  key: dependencyKeyHash(runtimeKey),
                  asyncType: null,
                  isESMImport: false,
                  locs: [],
                  exportNames: ['*'],
                },
              };
              state.dependencies.set(runtimeKey, runtime);
            }
            runtime.imports++;
            (runtime.data.locs as any[]).push(call.getLocation());
            if (!collectOnly) {
              call.replaceWith({
                code: `${nativeRequireCall(state, runtime.index, runtimeName)}.unstable_resolve(${state.dependencyMapName}[${target.index}], ${state.dependencyMapName}.paths)`,
                mapping: 'anchor-boundaries',
              });
            }
            return;
          }
          const asyncType: AsyncDependencyType | null =
            callee === 'import'
              ? 'async'
              : callee === '__prefetchImport' && call.node.calleeGlobal === true
                ? 'prefetch'
                : callee === 'require.unstable_importMaybeSync' && isGlobalRequire
                  ? 'maybeSync'
                  : null;
          if (asyncType) {
            if (callee === 'import' && isIgnoredDynamicImport(call)) return;
            if (call.node.argumentCount !== 1 || typeof call.node.staticArgument !== 'string') {
              call.unsupported(`dynamic-${asyncType}-dependency`);
            }
            const name = call.node.staticArgument as string;
            const optional = isOptionalMetroDependency(input, name, call, true);
            const targetKey = `${name}\0import\0${asyncType}`;
            let target = state.dependencies.get(targetKey);
            if (!target) {
              target = {
                name,
                index: state.dependencies.size,
                imports: 0,
                data: {
                  key: dependencyKeyHash(targetKey),
                  asyncType,
                  isESMImport: true,
                  ...(optional ? { isOptional: true } : {}),
                  locs: [],
                  exportNames: ['*'],
                },
              };
              state.dependencies.set(targetKey, target);
            } else {
              target = reconcileDependencyOptionality(state, targetKey, target, optional);
            }
            target.imports++;
            (target.data.locs as any[]).push(call.getLocation());

            const runtimeName = input.config.asyncRequireModulePath;
            const runtimeKey = `${runtimeName}\0require`;
            let runtime = state.dependencies.get(runtimeKey);
            if (!runtime) {
              runtime = {
                name: runtimeName,
                index: state.dependencies.size,
                imports: 0,
                data: {
                  key: dependencyKeyHash(runtimeKey),
                  asyncType: null,
                  isESMImport: false,
                  locs: [],
                  exportNames: ['*'],
                },
              };
              state.dependencies.set(runtimeKey, runtime);
            }
            runtime.imports++;
            (runtime.data.locs as any[]).push(call.getLocation());

            const runtimeRequire = nativeRequireCall(state, runtime.index, runtimeName);
            const method =
              asyncType === 'prefetch'
                ? '.prefetch'
                : asyncType === 'maybeSync'
                  ? '.unstable_importMaybeSync'
                  : '';
            if (!collectOnly && state.disableModuleWrapping && asyncType === 'async') {
              addUnwrappedAsyncRequireShim(call, state, runtimeName);
            }
            if (!collectOnly && !state.disableModuleWrapping) {
              call.replaceWith({
                code: `${runtimeRequire}${method}(${state.dependencyMapName}[${target.index}], ${state.dependencyMapName}.paths${nativeModuleNameArgument(state, name, target.data.isOptional)})`,
                mapping: 'anchor-boundaries',
              });
            }
            return;
          }
          if (
            (callee === 'require.context' && input.config.unstable_allowRequireContext === true) ||
            (callee === '__prefetchImport' && call.node.calleeGlobal === true) ||
            (callee === 'require.unstable_importMaybeSync' && isGlobalRequire)
          ) {
            call.unsupported(`unsupported-metro-dependency-call:${callee}`);
          }
          if (callee !== 'require' || call.node.calleeGlobal !== true) return;
          if (call.node.argumentCount !== 1 || typeof call.node.staticArgument !== 'string') {
            call.unsupported('dynamic-require');
          }

          const name = call.node.staticArgument as string;
          const optional = isOptionalMetroDependency(input, name, call);
          const registered = registerCommonJsDependency(state, name, call.getLocation(), optional);
          if (!collectOnly && !state.disableModuleWrapping) {
            const replacement = /^@babel\/runtime\/helpers\/[^/]+$/.test(name)
              ? nativeRequireCall(
                  state,
                  registered.index,
                  name,
                  registered.data.isOptional,
                  state.importDefaultName
                )
              : nativeRequireCall(state, registered.index, name, registered.data.isOptional);
            call.replaceWith({
              code: replacement,
              mapping: 'anchor-boundaries',
            });
          }
        }
      ),
    ],
    post(context, state) {
      const { input, collectOnly, normalizePseudoGlobals } = metroPluginData(context);
      const dependencies = [...state.dependencies.values()].map(
        ({ index, imports, exportNameSet, ...dependency }) =>
          Object.freeze({
            ...dependency,
            data: Object.freeze({
              ...dependency.data,
              locs:
                metroPluginData(context).dependencyDiagnostics.get(
                  dependencyDiagnosticKey(
                    dependency.name,
                    dependency.data.isESMImport,
                    dependency.data.asyncType
                  )
                ) ?? [],
              ...(exportNameSet ? { exportNames: [...exportNameSet] } : {}),
              imports,
            }),
          })
      );
      context.metadata.set('dependencies', dependencies);
      context.metadata.set('dependencyMapName', state.dependencyMapName);
      context.metadata.set('metroRequireName', state.requireName);
      context.metadata.set('metroImportDefaultName', state.importDefaultName);
      context.metadata.set('metroImportAllName', state.importAllName);
      if (!collectOnly && !state.disableModuleWrapping) {
        const pseudoGlobals = metroPluginData(context).pseudoGlobals;
        const parameters = [
          normalizePseudoGlobals ? pseudoGlobals.global : 'global',
          state.requireName,
          state.importDefaultName,
          state.importAllName,
          normalizePseudoGlobals ? pseudoGlobals.module : 'module',
          normalizePseudoGlobals ? pseudoGlobals.exports : 'exports',
          state.dependencyMapName,
        ];
        context.editor.prepend(
          `${input.config.globalPrefix}__d(function (${parameters.join(', ')}) {\n`
        );
        context.editor.append('\n});');
      }
    },
  });
}
