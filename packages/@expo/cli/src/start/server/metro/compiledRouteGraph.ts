import type Bundler from '@expo/metro/metro/Bundler';
import { createHash } from 'node:crypto';

import { getMetroBundlerWithVirtualModules } from './metroVirtualModules';

const moduleIds = new WeakMap<Bundler, string>();

export function registerCompiledRouteGraph(bundler: Bundler, graph: object) {
  const serialized = JSON.stringify(graph);
  const hash = createHash('sha256').update(serialized).digest('hex');
  const id = `\0expo-router:compiled-route-graph:${hash}`;
  getMetroBundlerWithVirtualModules(bundler).setVirtualModule(
    id,
    `exports.compiledRouteGraph = JSON.parse(${JSON.stringify(serialized)});`
  );
  moduleIds.set(bundler, id);
}

export function getCompiledRouteGraphModuleId(bundler: Bundler) {
  return moduleIds.get(bundler);
}
