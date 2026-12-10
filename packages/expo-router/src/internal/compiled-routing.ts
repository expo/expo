import type { RouteNode } from '../Route';
import type { CompiledPathConfig } from '../fork/getStateFromCompiledPath';
import { compilePathConfig } from '../fork/getStateFromPath';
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
  matcher?: CompiledPathConfig;
  browserSlot?: {
    layouts: string[];
    pages: Record<string, { loader: boolean; nativeHost?: boolean }>;
    compatibilityLoaders?: string[];
  };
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

  const linking = getNavigationConfig(route, true, options);
  return { root: serialize(route), linking, matcher: compilePathConfig(linking) };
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
      return typeof module?.then === 'function' ? (module._result ?? module) : module;
    },
  };
}
