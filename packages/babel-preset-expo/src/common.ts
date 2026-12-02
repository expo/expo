import type { NodePath, types as t } from '@babel/core';
// @ts-expect-error: missing types
import { addNamed as addNamedImport } from '@babel/helper-module-imports';
import type { ExpoBabelCaller } from '@expo/metro-config/build/babel-transformer';
import path from 'node:path';

/** Determine which bundler is being used. */
export function getBundler(caller?: any): 'metro' | 'webpack' | 'jest' | null {
  assertExpoBabelCaller(caller);
  if (!caller) return null;
  if (caller.bundler) return caller.bundler;
  if (
    // Known tools that use `webpack`-mode via `babel-loader`: `@expo/webpack-config`, Next.js <10
    caller.name === 'babel-loader' ||
    // NextJS 11 uses this custom caller name.
    caller.name === 'next-babel-turbo-loader'
  ) {
    return 'webpack';
  }

  // Assume anything else is Metro.
  return 'metro';
}

export function getPlatform(caller?: any): string | null {
  assertExpoBabelCaller(caller);
  if (!caller) return null;
  if (caller.platform) return caller.platform;
  const bundler = getBundler(caller);
  if (bundler === 'webpack') {
    return 'web';
  }

  // unknown
  return caller.platform ?? null;
}

export function getEngine(caller?: any): 'hermes' | 'default' | (string & {}) {
  assertExpoBabelCaller(caller);
  return caller?.engine ?? 'default';
}

export function getPossibleProjectRoot(caller?: any) {
  assertExpoBabelCaller(caller);
  if (!caller) return null;
  if (caller.projectRoot) return caller.projectRoot;
  // unknown
  return process.env.EXPO_PROJECT_ROOT;
}

/** If bundling for a react-server target. */
export function getIsReactServer(caller?: any): boolean {
  assertExpoBabelCaller(caller);
  return caller?.isReactServer ?? false;
}

function assertExpoBabelCaller(caller?: any): asserts caller is ExpoBabelCaller | undefined {}

export function getIsDev(caller?: any) {
  assertExpoBabelCaller(caller);
  if (caller?.isDev != null) return caller.isDev;

  // https://babeljs.io/docs/options#envname
  return process.env.BABEL_ENV === 'development' || process.env.NODE_ENV === 'development';
}

export function getIsFastRefreshEnabled(caller?: any) {
  assertExpoBabelCaller(caller);
  if (!caller) return false;
  // NOTE(@kitten): `isHMREnabled` is always true in `@expo/metro-config`.
  // However, we still use this option to ensure fast refresh is only enabled in supported runtimes (Metro + Expo)
  return !!caller.isHMREnabled && !caller.isServer && !caller.isNodeModule && getIsDev(caller);
}

export function getIsProd(caller?: any) {
  assertExpoBabelCaller(caller);
  if (caller?.isDev != null) return caller.isDev === false;

  // https://babeljs.io/docs/options#envname
  return process.env.BABEL_ENV === 'production' || process.env.NODE_ENV === 'production';
}

export function getIsNodeModule(caller?: any): boolean {
  return caller?.isNodeModule ?? false;
}

export function getBaseUrl(caller?: any): string {
  assertExpoBabelCaller(caller);
  return caller?.baseUrl ?? '';
}

export function getReactCompiler(caller?: any) {
  assertExpoBabelCaller(caller);
  return caller?.supportsReactCompiler ?? false;
}

export function getStaticESM(caller?: any): boolean | undefined {
  assertExpoBabelCaller(caller);
  return caller?.supportsStaticESM;
}

export function getIsServer(caller?: any) {
  assertExpoBabelCaller(caller);
  return caller?.isServer ?? false;
}

export function getIsDomComponent(caller?: any): boolean {
  assertExpoBabelCaller(caller);
  return caller?.isDomComponent ?? false;
}

export function getIsLoaderBundle(caller?: any) {
  assertExpoBabelCaller(caller);
  return caller?.isLoaderBundle ?? false;
}

export function getMetroSourceType(caller?: any) {
  assertExpoBabelCaller(caller);
  return caller?.metroSourceType;
}

export function getBabelRuntimeVersion(caller?: any) {
  assertExpoBabelCaller(caller);
  let babelRuntimeVersion: string | undefined;
  if (typeof caller?.babelRuntimeVersion === 'string') {
    babelRuntimeVersion = caller.babelRuntimeVersion;
  } else {
    try {
      babelRuntimeVersion = require('@babel/runtime/package.json').version;
    } catch (error: any) {
      if (error.code !== 'MODULE_NOT_FOUND') throw error;
    }
  }
  // NOTE(@kitten): The default shouldn't be higher than `expo/package.json`'s `@babel/runtime` version
  // or `babel-preset-expo/package.json`'s peer dependency range for `@babel/runtime`
  return babelRuntimeVersion ?? '^7.20.0';
}

export function getExpoRouterAbsoluteAppRoot(caller?: any): string | null {
  assertExpoBabelCaller(caller);
  const rootModuleId = caller?.routerRoot ?? './app';
  const projectRoot = getPossibleProjectRoot(caller);
  if (!projectRoot && !caller?.routerRoot) {
    return null;
  }
  const resolved = path.isAbsolute(rootModuleId)
    ? rootModuleId
    : path.join(projectRoot || '/', rootModuleId);
  // Silently fall back to the default if the configured router root escapes the project root, as a safety net
  if (projectRoot && !isPathInside(resolved, projectRoot)) {
    return path.join(projectRoot, 'app');
  }
  return resolved;
}

function isPathInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative);
}

export function getInlineEnvVarsEnabled(caller?: any): boolean {
  assertExpoBabelCaller(caller);
  const isWebpack = getBundler(caller) === 'webpack';
  const isServer = getIsServer(caller);
  const isNodeModule = getIsNodeModule(caller);
  const preserveEnvVars = caller?.preserveEnvVars;
  // Development env vars are added using references to enable HMR in development.
  // Servers have env vars left as-is to read from the environment.
  return !isNodeModule && !isWebpack && !isServer && !preserveEnvVars;
}

export function getAsyncRoutes(caller?: any): boolean {
  assertExpoBabelCaller(caller);
  const isServer = getIsServer(caller);
  if (isServer) {
    return false;
  }
  const isProd = getIsProd(caller);
  const platform = getPlatform(caller);
  if (platform !== 'web' && isProd) {
    return false;
  }
  return caller?.asyncRoutes ?? false;
}

const getOrCreateInMap = <K, V>(
  map: Map<K, V>,
  key: K,
  create: () => V
): [value: V, didCreate: boolean] => {
  if (!map.has(key)) {
    const result = create();
    map.set(key, result);
    return [result, true];
  }
  return [map.get(key)!, false];
};

export function createAddNamedImportOnce(t: typeof import('@babel/core').types) {
  const addedImportsCache = new Map<string, Map<string, t.Identifier>>();
  return function addNamedImportOnce(path: NodePath<t.Node>, name: string, source: string) {
    const [sourceCache] = getOrCreateInMap(
      addedImportsCache,
      source,
      () => new Map<string, t.Identifier>()
    );
    const [identifier, didCreate] = getOrCreateInMap(sourceCache, name, () =>
      addNamedImport(path, name, source)
    );
    // for cached imports, we need to clone the resulting identifier, because otherwise
    // '@babel/plugin-transform-modules-commonjs' won't replace the references to the import for some reason.
    // this is a helper for that.
    return didCreate ? identifier : t.cloneNode(identifier);
  };
}

const REGEXP_REPLACE_SLASHES = /\\/g;

/**
 * Convert any platform-specific path to a POSIX path.
 */
export function toPosixPath(filePath: string): string {
  return filePath.replace(REGEXP_REPLACE_SLASHES, '/');
}

const isTypeImportKind = (kind?: string | null) => kind === 'type' || kind === 'typeof';

const TYPE_DECLARATIONS = new Set([
  'TSTypeAliasDeclaration',
  'TSInterfaceDeclaration',
  'TypeAlias',
  'InterfaceDeclaration',
  'OpaqueType',
]);

/**
 * Whether the local of `export { local }` or `export default local` in a "use server" file may be a
 * React Server Function. Module namespace objects and types never are.
 */
export function isServerFunctionLocal(
  program: NodePath<t.Program>,
  name: string,
  { isDefault = false }: { isDefault?: boolean } = {}
): boolean {
  let isAmbient = false;
  let isType = false;
  for (const statement of program.get('body')) {
    const declaration = statement.isExportNamedDeclaration()
      ? (statement.get('declaration') as NodePath<t.Declaration | null | undefined>)
      : statement;
    const { node } = declaration;
    if (!node) {
      continue;
    } else if (TYPE_DECLARATIONS.has(node.type)) {
      isType ||= (node as { id?: t.Identifier }).id?.name === name;
    } else if (node.type === 'ImportDeclaration') {
      const specifier = node.specifiers.find(({ local }) => local.name === name);
      if (specifier) {
        return !(
          specifier.type === 'ImportNamespaceSpecifier' ||
          isTypeImportKind(node.importKind) ||
          (specifier.type === 'ImportSpecifier' && isTypeImportKind(specifier.importKind))
        );
      }
    } else if (
      'id' in node && node.id?.type === 'Identifier'
        ? node.id.name === name
        : Object.hasOwn(declaration.getBindingIdentifiers(), name)
    ) {
      // An ambient declaration has no value at runtime, but it may merge with one that does.
      if (!('declare' in node && node.declare)) {
        return true;
      }
      isAmbient = true;
    }
  }
  // Types have no value declaration, and TypeScript may already have removed a type-only import.
  const binding = program.scope.getBinding(name);
  if (!binding) {
    // An undeclared global, such as `export default fetch`, may hold a function.
    return isDefault && !isAmbient && !isType && program.scope.hasGlobal(name);
  }
  return !isAmbient && !TYPE_DECLARATIONS.has(binding.path.node.type);
}
