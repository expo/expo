import { parseSync, traverse, types as t } from '@babel/core';
import type { CompiledRouteGraph } from 'expo-router/build/internal/compiled-routing';
import fs from 'node:fs/promises';
import path from 'node:path';

const browserImports = new Set(['react', 'react/jsx-runtime', 'react-dom']);
const routerImports = new Set([
  'Link',
  'router',
  'useRouter',
  'usePathname',
  'useSegments',
  'useGlobalSearchParams',
  'useLocalSearchParams',
  'useLoaderData',
  'useCanGoBack',
  'useCanDismiss',
  'useCurrentRouteInfo',
  'useUnstableGlobalHref',
  'useIsFocused',
  'unstable_useIsNavigating',
]);

function parse(source: string) {
  return parseSync(source, {
    babelrc: false,
    configFile: false,
    sourceType: 'module',
    parserOpts: { plugins: ['jsx', 'typescript'] },
  });
}

export function isPlainSlotLayout(source: string): boolean {
  let file;
  try {
    file = parse(source);
  } catch {
    return false;
  }
  let slot: string | undefined;
  let layout: t.ExportDefaultDeclaration | undefined;
  for (const statement of file?.program.body ?? []) {
    if (
      t.isImportDeclaration(statement) &&
      statement.specifiers.length === 0 &&
      /^\.{1,2}\/.+\.css$/.test(statement.source.value)
    ) {
      continue;
    }
    if (
      !slot &&
      t.isImportDeclaration(statement) &&
      statement.source.value === 'expo-router' &&
      statement.specifiers.length === 1
    ) {
      const [specifier] = statement.specifiers;
      if (t.isImportSpecifier(specifier) && t.isIdentifier(specifier.imported, { name: 'Slot' })) {
        slot = specifier.local.name;
        continue;
      }
    }
    if (!layout && t.isExportDefaultDeclaration(statement)) {
      layout = statement;
      continue;
    }
    return false;
  }
  let body;
  const component = layout?.declaration;
  if (t.isFunctionDeclaration(component) || t.isArrowFunctionExpression(component)) {
    if (component.async || component.params.length) return false;
    body = component.body;
  }
  if (t.isBlockStatement(body) && body.body.length === 1 && t.isReturnStatement(body.body[0])) {
    body = body.body[0].argument;
  }
  return (
    slot !== undefined &&
    t.isJSXElement(body) &&
    t.isJSXIdentifier(body.openingElement.name, { name: slot }) &&
    body.openingElement.selfClosing &&
    body.openingElement.attributes.length === 0
  );
}

async function resolveLocalModule(from: string, specifier: string) {
  const target = path.resolve(path.dirname(from), specifier);
  const extension = path.extname(target);
  if (/^\.[jt]sx?$/.test(extension)) return target;
  for (const prefix of [target, path.join(target, 'index')]) {
    // If resolution can differ by platform or by a project resolver, leave the route on
    // the compatibility path. Only approve a local dependency with one source candidate.
    const candidates = await Promise.all(
      ['.tsx', '.ts', '.jsx', '.js'].flatMap((ext) =>
        ['.web', '.native', ''].map(async (platform) => {
          const file = prefix + platform + ext;
          return (await fs.stat(file).catch(() => null))?.isFile() ? file : null;
        })
      )
    );
    const existing = candidates.filter((candidate) => candidate != null);
    if (existing.length) return existing.length === 1 ? existing[0] : undefined;
  }
  return undefined;
}

/** Recognize routes whose navigation requirements fit the browser Slot renderer. */
export async function classifyBrowserSlotRoutes(
  graph: CompiledRouteGraph,
  appDir: string,
  projectRoot: string
) {
  const realProjectRoot = await fs.realpath(projectRoot);
  const layouts: string[] = [];
  const origins = new Set<string>();
  const linkOrigins = new Set<string>();
  const pages: NonNullable<CompiledRouteGraph['browserSlot']>['pages'] = {};
  const parsed = new Map<string, Promise<ReturnType<typeof parse>>>();
  const readModule = (name: string) => {
    let result = parsed.get(name);
    if (!result) {
      result = fs
        .readFile(name, 'utf8')
        .then(parse)
        .catch(() => null);
      parsed.set(name, result);
    }
    return result;
  };

  async function supportsPage(
    name: string,
    visited: Set<string>,
    host: { native: boolean; linkOrigins: Set<string> }
  ): Promise<boolean> {
    const file = await fs.realpath(name).catch(() => null);
    if (
      !file ||
      path.relative(realProjectRoot, file).startsWith('..') ||
      !/\.[jt]sx?$/.test(file)
    ) {
      return false;
    }
    if (visited.has(file)) return true;
    visited.add(file);
    const ast = await readModule(file);
    if (!ast || ast.program.directives.some(({ value }) => value.value === 'use dom')) return false;
    const local: string[] = [];
    let compatible = true;
    traverse(ast, {
      ImportDeclaration({ node }) {
        if (node.importKind === 'type' || node.importKind === 'typeof') return;
        const specifiers = node.specifiers.filter(
          (specifier) => !t.isImportSpecifier(specifier, { importKind: 'type' })
        );
        if (node.specifiers.length && !specifiers.length) return;
        const source = node.source.value;
        if (source === 'expo-router') {
          const hasLink = specifiers.some(
            (specifier) =>
              t.isImportSpecifier(specifier) && t.isIdentifier(specifier.imported, { name: 'Link' })
          );
          if (hasLink) {
            host.native = true;
            host.linkOrigins.add(file);
          }
          compatible &&=
            specifiers.length > 0 &&
            specifiers.every(
              (specifier) =>
                t.isImportSpecifier(specifier) &&
                t.isIdentifier(specifier.imported) &&
                routerImports.has(specifier.imported.name)
            );
        } else if (source === 'react-native') {
          host.native = true;
        } else if (!browserImports.has(source) && source !== 'expo-router/head') {
          if (/^\.{1,2}\//.test(source)) {
            if (!source.endsWith('.css')) local.push(source);
          } else {
            compatible = false;
          }
        }
      },
      ExportNamedDeclaration({ node }) {
        if (node.exportKind !== 'type' && node.source) compatible = false;
        if (
          t.isVariableDeclaration(node.declaration) &&
          node.declaration.declarations.some(({ id }) =>
            t.isIdentifier(id, { name: 'unstable_settings' })
          )
        )
          compatible = false;
      },
      ExportAllDeclaration({ node }) {
        if (node.exportKind !== 'type') compatible = false;
      },
      ImportExpression() {
        compatible = false;
      },
      CallExpression({ node }) {
        if (t.isIdentifier(node.callee, { name: 'require' }) || t.isImport(node.callee)) {
          compatible = false;
        }
      },
    });
    if (!compatible) return false;
    for (const specifier of local) {
      const dependency = await resolveLocalModule(file, specifier);
      if (!dependency || !(await supportsPage(dependency, visited, host))) return false;
    }
    return true;
  }

  async function visit(node: CompiledRouteGraph['root']) {
    const file = path.resolve(appDir, node.contextKey);
    if (node.type === 'layout') {
      const source = !node.generated && (await fs.readFile(file, 'utf8').catch(() => null));
      if (!source || !isPlainSlotLayout(source)) return;
      layouts.push(node.contextKey);
      origins.add(file);
      origins.add(await fs.realpath(file));
      for (const child of node.children) await visit(child);
    } else if (node.type === 'route' && !node.generated) {
      const visited = new Set<string>();
      const host = { native: false, linkOrigins: new Set<string>() };
      if (!(await supportsPage(file, visited, host))) return;
      for (const origin of visited) origins.add(origin);
      for (const origin of host.linkOrigins) linkOrigins.add(origin);
      origins.add(file);
      const ast = await readModule(await fs.realpath(file));
      const loader = (ast?.program.body ?? []).some((statement) => {
        if (!t.isExportNamedDeclaration(statement)) return false;
        const declaration = statement.declaration;
        return (
          (t.isFunctionDeclaration(declaration) && declaration.id?.name === 'loader') ||
          (t.isVariableDeclaration(declaration) &&
            declaration.declarations.some(({ id }) => t.isIdentifier(id, { name: 'loader' })))
        );
      });
      pages[node.contextKey] = host.native ? { loader, nativeHost: true } : { loader };
    }
  }

  await visit(graph.root);
  return Object.keys(pages).length
    ? { browserSlot: { layouts, pages }, origins, linkOrigins }
    : undefined;
}
