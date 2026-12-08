import type Bundler from '@expo/metro/metro/Bundler';
import { createHash } from 'node:crypto';

import { getMetroBundlerWithVirtualModules } from './metroVirtualModules';

const moduleIds = new WeakMap<Bundler, string>();
const deferredRouteBuilderId = '\0expo-router:runtime-route-graph-deferred';

export function registerCompiledRouteGraph(bundler: Bundler, graph: object) {
  const serialized = JSON.stringify(graph);
  const hash = createHash('sha256').update(serialized).digest('hex');
  const id = `\0expo-router:compiled-route-graph:${hash}`;
  const virtualModules = getMetroBundlerWithVirtualModules(bundler);
  virtualModules.setVirtualModule(
    id,
    `exports.compiledRouteGraph = JSON.parse(${JSON.stringify(serialized)});`
  );
  virtualModules.setVirtualModule(deferredRouteBuilderId, 'exports.runtimeRouteBuilder = null;');
  moduleIds.set(bundler, id);
}

export function getCompiledRouteGraphModuleId(bundler: Bundler, moduleName: string) {
  const graphId = moduleIds.get(bundler);
  if (graphId) {
    if (moduleName === 'expo-router/internal/compiled-route-data') return graphId;
    if (moduleName === 'expo-router/internal/runtime-route-graph') return deferredRouteBuilderId;
  }
  return undefined;
}
