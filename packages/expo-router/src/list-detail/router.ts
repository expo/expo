import { StackRouter } from '../layouts/stack-router';
import { extendRouter, type NavigationState } from '../react-navigation/native';

/**
 * The route that the list pane shows: the layout anchor, else `index`.
 */
export function getListRouteName(anchor: string | undefined) {
  return anchor ?? 'index';
}

/**
 * The stack router, with at most the list route and one detail route in the history.
 * Selecting another detail replaces the current detail, so Back always returns to the list.
 */
export const ListDetailRouter = extendRouter(StackRouter, ({ baseRouter, options }) => {
  const listRouteName = getListRouteName(options.initialRouteName);
  const isDetail = (state: NavigationState) =>
    state.routes[state.index] !== undefined && state.routes[state.index]!.name !== listRouteName;

  return {
    normalizeState(state) {
      const focused = state.routes[state.index];
      if (!focused) {
        return state;
      }
      const activeRoutes = state.routes.slice(0, state.index + 1);
      const list = activeRoutes.find((route) => route.name === listRouteName);
      const keptRoutes = !list
        ? [focused]
        : focused.name !== listRouteName
          ? [list, focused]
          : // A pushed list replaces the details. It keeps the first list key, so the screen stays mounted.
            [{ ...list, params: focused.params, path: focused.path }];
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
      // The new detail replaces the previous one in the state, so it also replaces its browser entry.
      if (
        isDetail(previous) &&
        isDetail(next) &&
        previous.routes[previous.index]!.key !== next.routes[next.index]!.key
      ) {
        return { type: 'replace' };
      }
      return baseRouter.getBrowserHistoryForAction?.(previous, next, action);
    },
  };
});
