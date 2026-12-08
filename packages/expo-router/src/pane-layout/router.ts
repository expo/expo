import { StackRouter } from '../layouts/stack-router';
import { extendRouter, type NavigationState } from '../react-navigation/native';

/**
 * The route of the primary pane (the list, or the main pane): the layout anchor, else `index`.
 */
export function getPrimaryRouteName(anchor: string | undefined) {
  return anchor ?? 'index';
}

/**
 * The stack router, with at most the primary route and one secondary route in the history.
 * Opening another secondary route replaces the current one, so Back always returns to the primary route.
 */
export const PaneLayoutRouter = extendRouter(StackRouter, ({ baseRouter, options }) => {
  const primaryRouteName = getPrimaryRouteName(options.initialRouteName);
  const isSecondary = (state: NavigationState) =>
    state.routes[state.index] !== undefined && state.routes[state.index]!.name !== primaryRouteName;

  return {
    normalizeState(state) {
      const focused = state.routes[state.index];
      if (!focused) {
        return state;
      }
      const activeRoutes = state.routes.slice(0, state.index + 1);
      const primary = activeRoutes.find((route) => route.name === primaryRouteName);
      const keptRoutes = !primary
        ? [focused]
        : focused.name !== primaryRouteName
          ? [primary, focused]
          : // A pushed primary route replaces the secondary routes. It keeps the first key, so the screen stays mounted.
            [{ ...primary, params: focused.params, path: focused.path }];
      const collapsed =
        keptRoutes.length === activeRoutes.length
          ? state
          : {
              ...state,
              index: keptRoutes.length - 1,
              routes: [...keptRoutes, ...state.routes.slice(state.index + 1)],
            };
      return baseRouter.normalizeState?.(collapsed) ?? collapsed;
    },
    getBrowserHistoryForAction(previous, next, action) {
      // The new secondary route replaces the previous one in the state, so it also replaces its browser entry.
      if (
        isSecondary(previous) &&
        isSecondary(next) &&
        previous.routes[previous.index]!.key !== next.routes[next.index]!.key
      ) {
        return { type: 'replace' };
      }
      return baseRouter.getBrowserHistoryForAction?.(previous, next, action);
    },
  };
});
