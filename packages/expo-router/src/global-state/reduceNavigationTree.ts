import type {
  NavigationAction,
  NavigationState,
  PartialState,
  RouterBrowserHistoryAction,
} from '../react-navigation/routers';
import { isActionHandled } from '../react-navigation/routers/utils';
import type { RouterRegistry } from './routerRegistry';

export type TreeNode = {
  state: NavigationState;
  parent?: TreeNode;
  parentRouteIndex?: number;
};

export type NavigationTreeIndex = {
  nodes: Map<string, TreeNode>;
  rootNode: TreeNode;
};

type Handler = {
  node: TreeNode;
  nextSlice: NavigationState;
  shouldFocus: boolean;
  browserHistory?: RouterBrowserHistoryAction;
  warning?: string;
  affectedRouteKey: string | undefined;
};

export type NavigationTreeReduction =
  | { handled: false }
  | {
      handled: true;
      nextState: NavigationState;
      browserHistory?: RouterBrowserHistoryAction;
      warning?: string;
      affectedRouteKey: string | undefined;
    };

export function indexNavigationTree(root: NavigationState): NavigationTreeIndex {
  // Index parent links once so finding a handler and rebuilding its ancestors don't rescan the tree.
  assertCompleteState(root);
  const nodes = new Map<string, TreeNode>();
  const indexState = (
    state: NavigationState,
    parent?: TreeNode,
    parentRouteIndex?: number
  ): TreeNode => {
    const node = { state, parent, parentRouteIndex };
    nodes.set(state.key, node);
    state.routes.forEach((route, index) => {
      if (route.state) {
        assertCompleteState(route.state);
        indexState(route.state, node, index);
      }
    });
    return node;
  };

  return { nodes, rootNode: indexState(root) };
}

/**
 * The origin is the navigator where action handling starts before bubbling through its ancestors.
 * An explicit origin comes from the dispatching navigator; otherwise it is the deepest focused
 * navigator that has registered its router.
 */
export function resolveOrigin(
  rootNode: TreeNode,
  nodes: Map<string, TreeNode>,
  registry: RouterRegistry,
  originKey?: string
): TreeNode | undefined {
  if (originKey !== undefined) {
    const origin = nodes.get(originKey);
    return origin && registry.has(origin.state.key) ? origin : undefined;
  }

  let origin: TreeNode | undefined;
  let current: TreeNode | undefined = rootNode;
  while (current) {
    if (registry.has(current.state.key)) {
      origin = current;
    }
    // `indexNavigationTree` already proved every nested state is complete.
    const focusedState = current.state.routes[current.state.index]?.state as
      | NavigationState
      | undefined;
    current = focusedState ? nodes.get(focusedState.key) : undefined;
  }
  return origin;
}

function findActionHandler(
  origin: TreeNode,
  nodes: Map<string, TreeNode>,
  action: NavigationAction,
  registry: RouterRegistry
): Handler | undefined {
  let handler: Handler | undefined;
  const attempt = (node: TreeNode): boolean => {
    const entry = registry.get(node.state.key);
    if (!entry) {
      return false;
    }

    const reduced = entry.reduce(node.state, action);
    const result = isActionHandled(reduced) ? reduced : undefined;
    // Unsupported untargeted actions bubble. An action explicitly addressed to this navigator
    // stops here as a handled no-op instead of escaping to another navigator.
    if (!result && action.target !== node.state.key) {
      return false;
    }

    const nextSlice = result?.state ?? node.state;
    handler = {
      node,
      nextSlice,
      browserHistory: result?.browserHistory,
      warning: result?.warning,
      shouldFocus: entry.shouldActionChangeFocus?.(action) ?? false,
      affectedRouteKey: result?.affectedRouteKey,
    };
    return true;
  };

  if (typeof action.target === 'string') {
    const target = nodes.get(action.target);
    return target && attempt(target) ? handler : undefined;
  }

  for (let node: TreeNode | undefined = origin; node; node = node.parent) {
    if (attempt(node)) {
      return handler;
    }
  }

  return undefined;
}

function rebuildTreeWithSlice(handler: Handler, registry: RouterRegistry) {
  let browserHistory = handler.browserHistory;
  let nextState = handler.nextSlice;
  let child = handler.node;
  while (child.parent) {
    const parent = child.parent;
    const routeIndex = child.parentRouteIndex!;
    const route = parent.state.routes[routeIndex]!;
    let nextParent =
      route.state === nextState
        ? parent.state
        : {
            ...parent.state,
            routes: parent.state.routes.map((item, index) =>
              index === routeIndex ? { ...item, state: nextState } : item
            ),
          };

    if (handler.shouldFocus) {
      const entry = registry.get(parent.state.key);
      if (entry?.getStateForRouteFocus) {
        const previousParent = nextParent;
        nextParent = entry.getStateForRouteFocus(nextParent, route.key);
        const focusHistory = entry.getBrowserHistoryForRouteFocus?.(
          previousParent,
          nextParent,
          browserHistory
        );
        browserHistory = focusHistory ?? browserHistory;
      }
    }
    nextState = nextParent;
    child = parent;
  }
  return { nextState, ...(browserHistory && { browserHistory }) };
}

export function reduceNavigationTree(
  action: NavigationAction,
  registry: RouterRegistry,
  { origin, tree }: { origin: TreeNode; tree: NavigationTreeIndex }
): NavigationTreeReduction {
  const handler = findActionHandler(origin, tree.nodes, action, registry);
  if (!handler) {
    return { handled: false };
  }

  return {
    handled: true,
    ...rebuildTreeWithSlice(handler, registry),
    affectedRouteKey: handler.affectedRouteKey,
    ...(handler.warning && { warning: handler.warning }),
  };
}

function assertCompleteState(
  state: NavigationState | PartialState<NavigationState>
): asserts state is NavigationState {
  if (state.stale !== false) {
    throw new Error(
      'Cannot reduce a stale navigation state. Expo Router requires a complete state tree before handling actions, so this is most likely a bug in expo-router. Please report it at https://github.com/expo/expo/issues.'
    );
  }
}
