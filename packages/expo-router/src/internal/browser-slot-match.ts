import { INTERNAL_SLOT_NAME } from '../constants';
import { getStateFromCompiledPath } from '../fork/getStateFromCompiledPath';
import type { ResultState } from '../fork/getStateFromPath';
import { getRouteInfoFromState } from '../global-state/getRouteInfoFromState';
import type { FocusedRouteState } from '../react-navigation/core/NavigationFocusedRouteStateContext';
import type { CompiledRouteGraph } from './compiled-routing';

type CompiledRoute = CompiledRouteGraph['root'];
type SlotFrame = { node: CompiledRoute; params?: object; loader?: boolean };

function focusedState(state: ResultState): FocusedRouteState {
  const { state: child, ...route } = state.routes[state.index ?? 0]!;
  return { routes: [{ ...route, state: child && focusedState(child) }] };
}

export function matchCompiledBrowserRoute(
  graph: CompiledRouteGraph,
  path: string,
  segments?: string[]
) {
  if (!graph.matcher) return null;
  const parsed = getStateFromCompiledPath(path, graph.linking, graph.matcher, segments);
  if (!parsed) return null;

  const state = focusedState(parsed);
  let route = state.routes[0];
  if (route.name !== INTERNAL_SLOT_NAME) return null;

  const frames: SlotFrame[] = [];
  let node = graph.root;
  while (node.type === 'layout') {
    frames.push({ node, params: route.params });
    const child = route.state?.routes[0];
    const childNode = child && node.children.find((candidate) => candidate.route === child.name);
    if (!child || !childNode) return null;
    route = child;
    node = childNode;
  }

  if (node.type !== 'route' || node.generated) return null;
  const page = graph.browserSlot?.pages[node.contextKey];
  const loader = page?.loader ?? graph.browserSlot?.compatibilityLoaders?.includes(node.contextKey);
  frames.push({ node, params: route.params, loader });
  return { frames, state, info: getRouteInfoFromState(state), nativeHost: page?.nativeHost };
}

export function matchBrowserSlot(graph: CompiledRouteGraph, path: string, segments?: string[]) {
  const eligibility = graph.browserSlot;
  if (!eligibility) return null;
  const match = matchCompiledBrowserRoute(graph, path, segments);
  if (
    !match ||
    !match.frames.every(({ node }) =>
      node.type === 'layout'
        ? eligibility.layouts.includes(node.contextKey)
        : !!eligibility.pages[node.contextKey]
    )
  )
    return null;
  return match;
}

export type BrowserSlotMatch = NonNullable<ReturnType<typeof matchBrowserSlot>>;
