/**
 * Copyright © 2026 650 Industries (Expo). All rights reserved.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { traverse, types as t, type NodePath } from '@babel/core';
import type { Module, ReadOnlyGraph } from '@expo/metro/metro/DeltaBundler/types';
import { isResolvedDependency } from '@expo/metro/metro/lib/isResolvedDependency';

import type { ExpoSerializerOptions } from './fork/baseJSBundle';
import { isExpoJsOutput } from './jsOutput';

type Program = NodePath<t.Program>;

const FACTORY_BINDINGS = new Set(['global', 'require', 'module', 'exports', 'arguments']);

function getModuleAst(module: Module) {
  const output = module.output[0];
  if (module.output.length !== 1 || !isExpoJsOutput(output) || output.type !== 'js/module') {
    return;
  }
  const data = output.data;
  if (
    !data.reconcile ||
    data.ast?.program.sourceType !== 'module' ||
    data.hasCjsExports ||
    data.css ||
    data.reactServerReference ||
    data.reactClientReference ||
    data.expoDomComponentReference ||
    data.loaderReference
  ) {
    return;
  }
  return data.ast;
}

function getProgram(ast: t.File) {
  let program: Program | undefined;
  let canMerge = !ast.program.directives.some(({ value }) => value.value !== 'use strict');
  traverse(ast, {
    Program(path) {
      program = path;
    },
    MetaProperty() {
      canMerge = false;
    },
    Identifier(path) {
      if (path.node.name === 'eval' && path.isReferencedIdentifier()) {
        canMerge = false;
      }
    },
  });
  return canMerge ? program : undefined;
}

// Reading another binding, calling a function, or executing a class body can
// have effects even when the containing declaration looks unused.
function isInertInitializer(node: t.Node): boolean {
  if (
    t.isStringLiteral(node) ||
    t.isNumericLiteral(node) ||
    t.isBooleanLiteral(node) ||
    t.isNullLiteral(node) ||
    t.isBigIntLiteral(node) ||
    t.isFunctionExpression(node) ||
    t.isArrowFunctionExpression(node)
  ) {
    return true;
  }
  if (t.isArrayExpression(node)) {
    return node.elements.every((element) => element == null || isInertInitializer(element));
  }
  return (
    t.isObjectExpression(node) &&
    node.properties.every(
      (property) =>
        t.isObjectProperty(property) && !property.computed && isInertInitializer(property.value)
    )
  );
}

function getLeafDeclarations(
  program: Program
): { declarations: t.Statement[]; exports: Map<string, string> } | undefined {
  const declarations: t.Statement[] = [];
  const exports = new Map<string, string>();

  for (const statement of program.node.body) {
    let declaration: t.Node | null | undefined = statement;
    if (t.isExportNamedDeclaration(statement)) {
      if (statement.source) {
        return;
      }
      for (const specifier of statement.specifiers) {
        if (!t.isExportSpecifier(specifier) || !t.isIdentifier(specifier.exported)) {
          return;
        }
        exports.set(specifier.exported.name, specifier.local.name);
      }
      declaration = statement.declaration;
      if (!declaration) {
        continue;
      }
      for (const name of Object.keys(t.getOuterBindingIdentifiers(declaration))) {
        exports.set(name, name);
      }
    } else if (t.isExportDefaultDeclaration(statement)) {
      if (!t.isFunctionDeclaration(statement.declaration) || !statement.declaration.id) {
        return;
      }
      declaration = statement.declaration;
      exports.set('default', statement.declaration.id.name);
    }

    if (t.isFunctionDeclaration(declaration) && declaration.id) {
      declarations.push(declaration);
    } else if (
      t.isVariableDeclaration(declaration, { kind: 'const' }) &&
      declaration.declarations.every(
        ({ id, init }) => t.isIdentifier(id) && init != null && isInertInitializer(init)
      )
    ) {
      declarations.push(declaration);
    } else {
      return;
    }
  }

  if (declarations.length > 0) {
    return { declarations, exports };
  }
  return undefined;
}

function addSourceFilename<T extends t.Node>(node: T, filename: string): T {
  // Babel shallow-copies loc when cloning AST nodes. Replace it on the copy so
  // the transform cache's locations remain owned by the original module.
  const clone = t.cloneNode(node);
  t.traverseFast(clone, (child) => {
    if (child.loc) {
      child.loc = { ...child.loc, filename };
    }
  });
  return clone;
}

// A consumer in an import cycle can expose its bindings before its body
// runs. Leave its dependency's evaluation point intact.
function findCyclicModules(modules: ReadOnlyGraph['dependencies']): Set<string> {
  const cyclic = new Set<string>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const indices = new Map<string, number>();

  function visit(module: Module): number {
    const index = indices.size;
    indices.set(module.path, index);
    stack.push(module.path);
    onStack.add(module.path);

    let low = index;
    for (const edge of module.dependencies.values()) {
      const target = isResolvedDependency(edge) ? modules.get(edge.absolutePath) : undefined;
      if (!target) {
        continue;
      }
      if (target === module) {
        cyclic.add(module.path);
      } else if (!indices.has(target.path)) {
        low = Math.min(low, visit(target));
      } else if (onStack.has(target.path)) {
        low = Math.min(low, indices.get(target.path)!);
      }
    }

    if (low === index) {
      const grouped = stack[stack.length - 1] !== module.path;
      let member: string;
      do {
        member = stack.pop()!;
        onStack.delete(member);
        if (grouped) {
          cyclic.add(member);
        }
      } while (member !== module.path);
    }
    return low;
  }

  for (const module of modules.values()) {
    if (!indices.has(module.path)) {
      visit(module);
    }
  }
  return cyclic;
}

/**
 * Move effect-free ESM leaves into their sole static consumer before Metro
 * creates factories. Each merged module retains its original lexical names.
 * This also preserves inferred function names and mutable exported bindings.
 */
export function scopeHoistWebModules(
  entryPoint: string,
  preModules: readonly Module[],
  graph: ReadOnlyGraph,
  options: ExpoSerializerOptions
): { graph: ReadOnlyGraph; sources: ReadonlyMap<string, readonly Module[]> } {
  const sources = new Map<string, Module[]>();
  const { platform, customTransformOptions } = graph.transformOptions;
  if (
    platform !== 'web' ||
    (customTransformOptions?.environment ?? 'client') !== 'client' ||
    customTransformOptions?.dom != null ||
    options.dev ||
    options.modulesOnly ||
    options.includeAsyncPaths ||
    options.serializerOptions?.output !== 'static' ||
    !options.serializerOptions.exporting
  ) {
    return { graph, sources };
  }

  const referenced = new Set<string>();
  const shared = new Set([
    entryPoint,
    ...graph.entryPoints,
    ...options.runBeforeMainModule,
    ...preModules.map(({ path }) => path),
  ]);
  for (const module of [...preModules, ...graph.dependencies.values()]) {
    for (const dependency of module.dependencies.values()) {
      if (isResolvedDependency(dependency)) {
        if (referenced.has(dependency.absolutePath)) {
          shared.add(dependency.absolutePath);
        }
        referenced.add(dependency.absolutePath);
      }
    }
  }

  const cyclic = findCyclicModules(graph.dependencies);
  const modules = new Map(graph.dependencies);
  for (const [path, owner] of graph.dependencies) {
    if (cyclic.has(path) || !options.processModuleFilter(owner)) {
      continue;
    }
    let ownerAst: t.File | undefined;
    let ownerProgram: Program | undefined;
    const dependencies = new Map(owner.dependencies);
    for (const [key, dependency] of owner.dependencies) {
      if (
        !isResolvedDependency(dependency) ||
        !dependency.data.data.isESMImport ||
        dependency.data.data.asyncType != null ||
        shared.has(dependency.absolutePath)
      ) {
        continue;
      }
      const leaf = modules.get(dependency.absolutePath);
      if (!leaf || leaf.dependencies.size !== 0 || !options.processModuleFilter(leaf)) {
        continue;
      }

      const leafAst = getModuleAst(leaf);
      ownerAst ??= getModuleAst(owner);
      if (!leafAst || !ownerAst) {
        continue;
      }
      ownerProgram ??= getProgram(ownerAst);
      const leafProgram = getProgram(leafAst);
      const leafBody = leafProgram && getLeafDeclarations(leafProgram);
      if (!ownerProgram || !leafProgram || !leafBody) {
        continue;
      }

      // A graph edge is indexed by specifier. Keep edges that also represent
      // re-exports or additional import declarations for the same specifier.
      const references = ownerProgram
        .get('body')
        .filter(
          (statement) =>
            (statement.isImportDeclaration() ||
              statement.isExportAllDeclaration() ||
              statement.isExportNamedDeclaration()) &&
            statement.node.source?.value === dependency.data.name
        );
      const [importPath] = references;
      if (references.length !== 1 || !importPath?.isImportDeclaration()) {
        continue;
      }
      const imported = new Set<string>();
      const safeImports =
        importPath.node.specifiers.length > 0 &&
        importPath.node.specifiers.every((specifier) => {
          const name = specifier.local.name;
          const exported = t.isImportDefaultSpecifier(specifier)
            ? 'default'
            : t.isImportSpecifier(specifier) && t.isIdentifier(specifier.imported)
              ? specifier.imported.name
              : undefined;
          if (
            exported == null ||
            leafBody.exports.get(exported) !== name ||
            ownerProgram!.scope.getOwnBinding(name)?.constantViolations.length !== 0
          ) {
            return false;
          }
          imported.add(name);
          return true;
        });

      const localNames = Object.keys(leafProgram.scope.bindings);
      if (
        !safeImports ||
        localNames.some(
          (name) =>
            (!imported.has(name) && ownerProgram!.scope.hasOwnBinding(name)) ||
            ownerProgram!.scope.hasGlobal(name) ||
            FACTORY_BINDINGS.has(name)
        ) ||
        Object.keys(leafProgram.scope.globals).some(
          (name) => ownerProgram!.scope.hasOwnBinding(name) || FACTORY_BINDINGS.has(name)
        )
      ) {
        continue;
      }

      // Replace the import and its bindings together. Inserting via NodePath
      // checks for duplicate bindings while the import is still in scope.
      ownerProgram.node.body.splice(Number(importPath.key), 1);
      // ESM imports are initialized before the consumer's executable body,
      // including statements written above the import declaration.
      ownerProgram.node.body.unshift(
        ...leafBody.declarations.map((declaration) => addSourceFilename(declaration, leaf.path))
      );
      // Check subsequent leaves against the declarations just added.
      ownerProgram.scope.crawl();
      dependencies.delete(key);
      modules.delete(leaf.path);
      const existing = sources.get(path);
      if (existing) {
        existing.push(leaf);
      } else {
        sources.set(path, [leaf]);
      }
    }
    if (sources.has(path)) {
      modules.set(path, { ...owner, dependencies });
    }
  }

  return { graph: sources.size ? { ...graph, dependencies: modules } : graph, sources };
}
