import type { RouteNode } from '../Route';
import { getNavigationConfig } from '../getLinkingConfig';
import type { RequireContext } from '../types';
import { DefaultNavigator } from '../views/Navigator';

type CompiledRoute = Pick<RouteNode, 'type' | 'contextKey' | 'route' | 'dynamic'> &
  Partial<Pick<RouteNode, 'groupName' | 'generated' | 'internal'>> & {
    children: CompiledRoute[];
  };

export type CompiledRouteGraph = {
  root: CompiledRoute;
  linking: ReturnType<typeof getNavigationConfig>;
};

export function compileRouteGraph(
  route: RouteNode,
  options: { sitemap: boolean; notFound: boolean }
): CompiledRouteGraph {
  function serialize(node: RouteNode): CompiledRoute {
    return {
      type: node.type,
      contextKey: node.contextKey,
      route: node.route,
      dynamic: node.dynamic,
      groupName: node.groupName,
      generated: node.generated,
      internal: node.internal,
      children: node.children.map(serialize),
    };
  }

  return { root: serialize(route), linking: getNavigationConfig(route, true, options) };
}

export function hydrateRouteGraph(node: CompiledRoute, context: RequireContext): RouteNode {
  return {
    ...node,
    children: node.children.map((child) => hydrateRouteGraph(child, context)),
    loadRoute() {
      // Generated sitemap and not-found routes are owned by ExpoRoot, outside this graph.
      if (node.generated) {
        return { default: DefaultNavigator };
      }
      const module = context(node.contextKey);
      if (
        process.env.EXPO_ROUTER_IMPORT_MODE === 'lazy' ||
        process.env.EXPO_ROUTER_IMPORT_MODE === 'lazy-once'
      ) {
        return module._result ?? module;
      }
      return module;
    },
  };
}
