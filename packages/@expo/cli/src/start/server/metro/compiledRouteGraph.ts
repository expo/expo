import type Bundler from '@expo/metro/metro/Bundler';
import type { CompiledRouteGraph } from 'expo-router/build/internal/compiled-routing';
import { createHash } from 'node:crypto';
import path from 'node:path';

import { getMetroBundlerWithVirtualModules } from './metroVirtualModules';

const moduleIds = new WeakMap<
  Bundler,
  {
    graph: string;
    slotOrigins?: Set<string>;
    slotLinkOrigins?: Set<string>;
    slotDirectories?: Set<string>;
  }
>();
const browserLauncherId = '\0expo-router:compiled-browser-launcher';
const browserRootId = '\0expo-router:compiled-browser-root';
const deferredRouteBuilderId = '\0expo-router:runtime-route-graph-deferred';

export function registerCompiledRouteGraph(
  bundler: Bundler,
  graph: CompiledRouteGraph,
  slotOrigins?: Set<string>,
  slotLinkOrigins?: Set<string>
) {
  const serialized = JSON.stringify(graph);
  const hash = createHash('sha256').update(serialized).digest('hex');
  const id = `\0expo-router:compiled-route-graph:${hash}`;
  const virtualModules = getMetroBundlerWithVirtualModules(bundler);
  virtualModules.setVirtualModule(
    id,
    `exports.compiledRouteGraph = JSON.parse(${JSON.stringify(serialized)});`
  );
  virtualModules.setVirtualModule(deferredRouteBuilderId, 'exports.runtimeRouteBuilder = null;');
  if (graph.browserSlot) {
    virtualModules.setVirtualModule(
      browserLauncherId,
      'exports.renderRootComponent = require("expo-router/internal/browser-launcher").renderRootComponent;'
    );
    virtualModules.setVirtualModule(
      browserRootId,
      'exports.BrowserRoot = require("expo-router/internal/compiled-browser-root").BrowserRoot;'
    );
  }
  moduleIds.set(bundler, {
    graph: id,
    slotOrigins,
    slotLinkOrigins,
    slotDirectories: slotOrigins && new Set([...slotOrigins].map((file) => path.dirname(file))),
  });
}

export function getCompiledRouteGraphModuleId(bundler: Bundler, moduleName: string) {
  const graph = moduleIds.get(bundler);
  if (graph) {
    if (moduleName === 'expo-router/internal/compiled-route-data') return graph.graph;
    if (graph.slotOrigins && moduleName === 'expo-router/internal/browser-root')
      return browserRootId;
    if (graph.slotOrigins && moduleName === 'expo-router/internal/root-launcher')
      return browserLauncherId;
    if (moduleName === 'expo-router/internal/runtime-route-graph') return deferredRouteBuilderId;
  }
  return undefined;
}

export function getBrowserSlotImport(bundler: Bundler, origin: string) {
  const graph = moduleIds.get(bundler);
  if (!graph?.slotDirectories?.has(path.dirname(origin))) return undefined;
  if (!graph.slotOrigins?.has(origin)) return 'expo-router';
  return graph.slotLinkOrigins?.has(origin)
    ? 'expo-router/internal/browser-slot-exports'
    : 'expo-router/internal/browser-slot-dom-exports';
}
