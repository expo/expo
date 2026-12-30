/**
 * Copyright © 2026 650 Industries.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type {
  Dependency,
  MixedOutput,
  Module,
  ReadOnlyGraph,
} from '@expo/metro/metro/DeltaBundler/types';
import CountingSet from '@expo/metro/metro/lib/CountingSet';

import { isExpoJsOutput } from './jsOutput';

const forkedGraphs = new WeakSet<ReadOnlyGraph>();

/**
 * Returns a copy of `graph` that tree shaking and the reconcile pass may write to.
 *
 * Metro keeps the graph after serializing it, and can share a module's `output` and dependency
 * data with other graphs that have equal transform options. These passes edit ASTs and dependency
 * data in place and remove modules and dependencies, so they work on a fork.
 *
 * Forking a graph that is already a fork returns it unchanged, so passes that run in sequence copy
 * each AST once.
 */
export function forkGraph(graph: ReadOnlyGraph): ReadOnlyGraph {
  if (forkedGraphs.has(graph)) {
    return graph;
  }
  const dependencies = new Map<string, Module<MixedOutput>>();
  for (const [path, module] of graph.dependencies) {
    dependencies.set(path, forkModule(module));
  }
  const fork = { ...graph, dependencies };
  forkedGraphs.add(fork);
  return fork;
}

function forkModule(module: Module<MixedOutput>): Module<MixedOutput> {
  return {
    ...module,
    dependencies: new Map(
      [...module.dependencies].map(([key, dependency]) => [key, forkDependency(dependency)])
    ),
    inverseDependencies: copyCountingSet(module.inverseDependencies),
    output: module.output.map((output) => {
      if (!isExpoJsOutput(output) || output.data.ast == null) {
        return output;
      }
      return { ...output, data: { ...output.data, ast: cloneAst(output.data.ast) } };
    }),
  };
}

function forkDependency(dependency: Dependency): Dependency {
  return { ...dependency, data: { ...dependency.data, data: { ...dependency.data.data } } };
}

// `new CountingSet(set)` keeps the counts only when `set` is an instance of the same class, which a
// graph built by another copy of Metro is not.
function copyCountingSet<T>(set: CountingSet<T>): CountingSet<T> {
  const copy = new CountingSet<T>();
  for (const item of set) {
    for (let count = set.count(item); count > 0; count--) {
      copy.add(item);
    }
  }
  return copy;
}

// Deep copies a Babel AST as `@babel/core`'s internal `cloneDeep` does for `cloneInputAst`.
// `t.cloneNode` is not equivalent, as it drops `start`, `end` and `comment.ignore`. Every object is
// copied once, so nodes that share an object (e.g. a comment that is trailing for one node and
// leading for the next) still share it in the copy.
function cloneAst<T extends object>(ast: T): T {
  const copies = new Map<object, unknown>();
  const clone = (value: unknown): unknown => {
    if (typeof value !== 'object' || value === null) {
      return value;
    }
    const existing = copies.get(value);
    if (existing !== undefined) {
      return existing;
    }
    if (Array.isArray(value)) {
      const copy: unknown[] = new Array(value.length);
      copies.set(value, copy);
      for (let i = 0; i < value.length; i++) {
        copy[i] = clone(value[i]);
      }
      return copy;
    }
    const copy: Record<string, unknown> = {};
    copies.set(value, copy);
    for (const key of Object.keys(value)) {
      copy[key] = clone((value as Record<string, unknown>)[key]);
    }
    return copy;
  };
  return clone(ast) as T;
}
