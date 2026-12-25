import isEqual from '../../../vendor/react-fast-compare';
import { isArrayEqual } from '../core/isArrayEqual';
import { BaseRouter } from './BaseRouter';
import { attachRouteState, type RouteState } from './attachRouteState';
import { createRouteFromAction } from './createRouteFromAction';
import {
  extendRouter,
  type RouterExtensionContext,
  type RouterExtensionMembers,
} from './extendRouter';
import { getBrowserHistoryForHistoryChange } from './getBrowserHistoryForHistoryChange';
import { createTabRouteKey } from './stateKeys';
import {
  type CommonNavigationAction,
  type DefaultRouterOptions,
  type NavigationState,
  type ParamListBase,
  type Route,
  type RouteReplacement,
  type RouterConfigOptions,
  RouterActionHandling,
  type RouterBrowserHistoryAction,
} from './types';
import { isActionHandled } from './utils';

export type TabActionType =
  | {
      type: 'JUMP_TO';
      payload: { name: string; params?: object; state?: RouteState };
      source?: string;
      target?: string;
    }
  | {
      type: 'REPLACE';
      payload: { name: string; params?: object; state?: RouteState };
      source?: string;
      target?: string;
    }
  | {
      type: 'PUSH';
      payload: { name: string; params?: object; state?: RouteState };
      source?: string;
      target?: string;
    }
  | {
      type: 'POP_TO';
      payload: {
        name: string;
        params?: object;
        path?: string;
        merge?: boolean;
        state?: RouteState;
      };
      source?: string;
      target?: string;
    };

export type BackBehavior =
  | 'firstRoute'
  | 'initialRoute'
  | 'order'
  | 'history'
  | 'fullHistory'
  | 'none';

export type TabRouterOptions = DefaultRouterOptions & {
  /**
   * Control how going back should behave
   * - `firstRoute` - return to the first defined route
   * - `initialRoute` - return to the route from `initialRouteName`
   * - `order` - return to the route defined before the focused route
   * - `history` - return to last visited route; if the same route is visited multiple times, the older entries are dropped from the history
   * - `fullHistory` - return to last visited route; doesn't drop duplicate entries unlike `history` - matches behavior of web pages
   * - `none` - do not handle going back
   */
  backBehavior?: BackBehavior;
};

export type TabNavigationState<ParamList extends ParamListBase> = Omit<
  NavigationState<ParamList>,
  'history'
> & {
  /**
   * Type of the router, in this case, it's tab.
   */
  type?: 'tab';
  /**
   * List of previously visited route keys.
   */
  history?: { type: 'route'; key: string; params?: object | undefined }[];
};

export type TabActionHelpers<ParamList extends ParamListBase> = {
  /**
   * Replaces the current tab with another tab.
   *
   * @param screen Name of the tab that will replace the current one.
   * @param [params] Params object for the new tab.
   */
  replace<RouteName extends keyof ParamList>(
    ...args: RouteName extends unknown
      ? undefined extends ParamList[RouteName]
        ? [screen: RouteName, params?: ParamList[RouteName]]
        : [screen: RouteName, params: ParamList[RouteName]]
      : never
  ): void;

  /**
   * Jump to an existing tab.
   *
   * @param screen Name of the route to jump to.
   * @param [params] Params object for the route.
   */
  jumpTo<RouteName extends keyof ParamList>(
    ...args: RouteName extends unknown
      ? undefined extends ParamList[RouteName]
        ? [screen: RouteName, params?: ParamList[RouteName]]
        : [screen: RouteName, params: ParamList[RouteName]]
      : never
  ): void;
};

type TabNavigationStateWithHistory = TabNavigationState<ParamListBase> &
  Required<Pick<TabNavigationState<ParamListBase>, 'history'>>;

const TYPE_ROUTE = 'route' as const;

function clearFocusedPreloadedRoute<ParamList extends ParamListBase>(
  state: TabNavigationState<ParamList>
) {
  const route = state.routes[state.index];
  if (!route?.isPreloaded) {
    return state;
  }

  const { isPreloaded, ...focusedRoute } = route;
  const routes = [...state.routes];
  // Removing an optional field preserves the route's conditional params type, which TypeScript
  // cannot infer through the `Route` intersection.
  routes[state.index] = focusedRoute as typeof route;
  return { ...state, routes };
}

// A route that `getId` re-keys is a new route instance, so it must not keep the nested navigator
// state of the previous ID.
function withoutStaleState<T extends Route<string> & { state?: unknown }>(route: T, key: string) {
  if (key === route.key) {
    return route;
  }

  const { state, ...routeWithoutState } = route;
  return routeWithoutState;
}

const addFallbackRouteIfEmpty = (
  routes: Route<string>[],
  routeNames: string[],
  initialRouteName: string | undefined,
  mintRouteKey: (name: string) => string
) => {
  if (routes.length > 0 || routeNames.length === 0) {
    return routes;
  }

  const name =
    initialRouteName !== undefined && routeNames.includes(initialRouteName)
      ? initialRouteName
      : routeNames[0]!;
  return [{ name, key: mintRouteKey(name) }];
};

const addRouteIfMissing = (
  routes: Route<string>[],
  name: string,
  createRoute: () => Route<string>
) => {
  const existingIndex = routes.findIndex((route) => route.name === name);
  if (existingIndex !== -1) {
    return { routes, index: existingIndex };
  }

  return { routes: [...routes, createRoute()], index: routes.length };
};

export const TabActions = {
  jumpTo(name: string, params?: object) {
    return {
      type: 'JUMP_TO',
      payload: { name, params },
    } as const satisfies TabActionType;
  },
  replace(name: string, params?: object) {
    return {
      type: 'REPLACE',
      payload: { name, params },
    } as const satisfies TabActionType;
  },
};

const getRouteHistory = (
  routes: Route<string>[],
  index: number,
  backBehavior: BackBehavior,
  initialRouteName: string | undefined
): NonNullable<TabNavigationState<ParamListBase>['history']> => {
  if (routes.length === 0) {
    return [];
  }
  const history = [
    {
      type: TYPE_ROUTE,
      key: routes[index]!.key,
    },
  ];

  let initialRouteIndex;

  switch (backBehavior) {
    case 'order':
      for (let i = index; i > 0; i--) {
        history.unshift({
          type: TYPE_ROUTE,
          key: routes[i - 1]!.key,
        });
      }
      break;
    case 'firstRoute':
      if (index !== 0) {
        history.unshift({
          type: TYPE_ROUTE,
          key: routes[0]!.key,
        });
      }
      break;
    case 'initialRoute':
      initialRouteIndex = routes.findIndex((route) => route.name === initialRouteName);
      initialRouteIndex = initialRouteIndex === -1 ? 0 : initialRouteIndex;

      if (index !== initialRouteIndex) {
        history.unshift({
          type: TYPE_ROUTE,
          key: routes[initialRouteIndex]!.key,
        });
      }
      break;
    case 'history':
    case 'fullHistory':
      // The history will fill up on navigation
      break;
  }

  return history;
};

// Unvisited tabs use the same placeholder keys as their descriptors until navigation creates a route.
const getHistoryRoutes = (routes: Route<string>[], routeNames: string[]) =>
  routeNames.map((name) => routes.find((route) => route.name === name) ?? { name, key: name });

export const ensureStateHistory = (
  state: TabNavigationState<ParamListBase>,
  backBehavior: BackBehavior,
  initialRouteName: string | undefined
): TabNavigationStateWithHistory => {
  if (state.history != null) {
    // The null check narrows the optional property, but TypeScript doesn't narrow the object type.
    return state as TabNavigationStateWithHistory;
  }

  const routes = getHistoryRoutes(state.routes, state.routeNames);
  const focusedRoute = state.routes[state.index];
  const index = routes.findIndex((route) => route.key === focusedRoute?.key);

  // The declared routes can omit the focused route, so it can be missing from
  // `routes`. Keep it in history anyway, so the current route is always the last entry.
  const history =
    index === -1
      ? focusedRoute === undefined
        ? []
        : [{ type: TYPE_ROUTE, key: focusedRoute.key }]
      : getRouteHistory(routes, index, backBehavior, initialRouteName);

  if (backBehavior === 'fullHistory' && focusedRoute !== undefined) {
    history[history.length - 1] = {
      ...history[history.length - 1]!,
      params: focusedRoute.params,
    };
  }

  return { ...state, history };
};

const changeIndex = (
  state: TabNavigationStateWithHistory,
  index: number,
  backBehavior: BackBehavior,
  initialRouteName: string | undefined
) => {
  if (state.routes.length === 0) {
    return { ...state, index: -1, history: [] };
  }
  let history = state.history;

  if (backBehavior === 'history' || backBehavior === 'fullHistory') {
    const currentRoute = state.routes[index]!;

    if (backBehavior === 'history') {
      // Remove the existing key from the history to de-duplicate it
      history = history.filter((it) => (it.type === 'route' ? it.key !== currentRoute.key : false));
    } else if (backBehavior === 'fullHistory') {
      const lastHistoryRouteItemIndex = history.findLastIndex((item) => item.type === 'route');

      if (currentRoute.key === history[lastHistoryRouteItemIndex]?.key) {
        // For full-history, only remove if it matches the last route
        // Useful for drawer, if current route was in history, then drawer state changed
        // Then we only need to move the route to the front
        history = [
          ...history.slice(0, lastHistoryRouteItemIndex),
          ...history.slice(lastHistoryRouteItemIndex + 1),
        ];
      }
    }

    history = history.concat({
      type: TYPE_ROUTE,
      key: currentRoute.key,
      params: backBehavior === 'fullHistory' ? currentRoute.params : undefined,
    });
  } else {
    const routes = getHistoryRoutes(state.routes, state.routeNames);
    const orderedIndex = routes.findIndex((route) => route.key === state.routes[index]!.key);
    history = getRouteHistory(routes, orderedIndex, backBehavior, initialRouteName);
  }

  return {
    ...state,
    index,
    history,
  };
};

function tabRouterExtension({
  baseRouter,
  nextKey,
  options: { initialRouteName, backBehavior = 'firstRoute' },
}: RouterExtensionContext<
  TabNavigationState<ParamListBase>,
  TabActionType | CommonNavigationAction,
  TabRouterOptions
>) {
  const normalizeHistory = (state: TabNavigationState<ParamListBase>) => {
    if (backBehavior === 'history' || backBehavior === 'fullHistory') {
      return ensureStateHistory(state, backBehavior, initialRouteName);
    }
    const normalized = ensureStateHistory(
      { ...state, history: undefined },
      backBehavior,
      initialRouteName
    );
    const history = [
      ...normalized.history,
      ...(state.history?.filter((item) => item.type !== 'route') ?? []),
    ];
    return isEqual(history, state.history) ? state : { ...state, history };
  };

  const getBrowserHistoryForAction = (
    previous: TabNavigationState<ParamListBase>,
    next: TabNavigationState<ParamListBase>,
    action: Pick<TabActionType | CommonNavigationAction, 'type'>
  ): RouterBrowserHistoryAction | undefined => {
    switch (action.type) {
      case 'PUSH':
      case 'POP_TO':
      case 'NAVIGATE':
      case 'JUMP_TO':
        // Selecting another tab is a new browser visit even if tab history removes a duplicate.
        // For example, Home -> Search -> Home still needs three browser entries.
        if (
          (backBehavior === 'history' || backBehavior === 'fullHistory') &&
          previous.routes[previous.index]?.key !== next.routes[next.index]?.key
        ) {
          return { type: 'push' };
        }
        break;
      case 'GO_BACK':
        break;
      default:
        return undefined;
    }
    // URL-derived state may have no history yet. Action/focus handling already fills in `next`.
    // Reconstruct `previous` too, so that initialization is not counted as a new browser visit.
    return getBrowserHistoryForHistoryChange(
      ensureStateHistory(previous, backBehavior, initialRouteName),
      next
    );
  };

  // Render and `ROUTE_NAMES_CHANGED` both use this, so the shown state and the stored state agree.
  const getStateForDeclaredRoutes = (
    inputState: TabNavigationState<ParamListBase>,
    routeNames: string[],
    replacement?: RouteReplacement,
    getReplacementRouteId?: RouterConfigOptions['routeGetIdList'][string]
  ): TabNavigationState<ParamListBase> => {
    const declaredRouteNames = new Set(routeNames);
    // A navigator without routes still needs its fallback route.
    const hasFallback = inputState.routes.length > 0 || routeNames.length === 0;
    if (hasFallback && inputState.routes.every((route) => declaredRouteNames.has(route.name))) {
      if (inputState.history != null && isArrayEqual(inputState.routeNames, routeNames)) {
        return inputState;
      }
      return normalizeHistory(
        isArrayEqual(inputState.routeNames, routeNames) ? inputState : { ...inputState, routeNames }
      );
    }
    const state = ensureStateHistory(inputState, backBehavior, initialRouteName);
    const survivingRoutes = state.routes.filter((route) => routeNames.includes(route.name));
    const focusedKey = state.routes[state.index]?.key;
    const focusedRouteRemoved = !survivingRoutes.some((route) => route.key === focusedKey);
    const replacementTab =
      focusedRouteRemoved && replacement && routeNames.includes(replacement.name)
        ? addRouteIfMissing(survivingRoutes, replacement.name, () => ({
            key: nextKey(replacement.name),
            name: replacement.name,
            params: replacement.params,
          }))
        : undefined;
    const redirectParams = replacement?.redirect ? replacement.params : undefined;
    const replacementRoutes =
      replacementTab?.routes === survivingRoutes && redirectParams !== undefined
        ? survivingRoutes.map((route, index) => {
            if (index !== replacementTab.index) {
              return route;
            }

            const currentId = getReplacementRouteId?.({ params: route.params });
            const nextId = getReplacementRouteId?.({ params: redirectParams });
            const key = currentId === nextId ? route.key : nextKey(route.name);
            return { ...withoutStaleState(route, key), key, params: redirectParams };
          })
        : replacementTab?.routes;
    const routes =
      replacementRoutes ??
      addFallbackRouteIfEmpty(survivingRoutes, routeNames, initialRouteName, nextKey);

    if (routes.length === 0) {
      return { ...state, routeNames, routes, index: -1, history: [] };
    }

    const focusedIndex = routes.findIndex((route) => route.key === focusedKey);
    const index = replacementTab?.index ?? Math.max(focusedIndex, 0);
    const routeKeys = routes.map((route) => route.key);
    let history = state.history.filter(
      (item) => item.type !== 'route' || routeKeys.includes(item.key)
    );

    if (focusedIndex === -1 && (backBehavior === 'history' || backBehavior === 'fullHistory')) {
      const currentRoute = routes[index]!;
      const nonRouteHistory = history.filter((item) => item.type !== 'route');
      let routeHistory = history.filter((item) => item.type === 'route');

      if (backBehavior === 'history') {
        routeHistory = routeHistory.filter((item) => item.key !== currentRoute.key);
      } else if (routeHistory[routeHistory.length - 1]?.key === currentRoute.key) {
        routeHistory = routeHistory.slice(0, -1);
      }

      history = [
        ...routeHistory,
        {
          type: TYPE_ROUTE,
          key: currentRoute.key,
          params: backBehavior === 'fullHistory' ? currentRoute.params : undefined,
        },
        ...nonRouteHistory,
      ];
    }

    if (
      backBehavior === 'firstRoute' ||
      backBehavior === 'initialRoute' ||
      backBehavior === 'order'
    ) {
      const orderedRoutes = getHistoryRoutes(routes, routeNames);
      const orderedIndex = orderedRoutes.findIndex((route) => route.key === routes[index]!.key);
      history = [
        ...getRouteHistory(orderedRoutes, orderedIndex, backBehavior, initialRouteName),
        ...history.filter((item) => item.type !== 'route'),
      ];
    } else if (!history.some((item) => item.type === 'route')) {
      history = [
        ...getRouteHistory(routes, index, backBehavior, initialRouteName),
        ...history.filter((item) => item.type !== 'route'),
      ];
    }

    return normalizeHistory({ ...state, history, routeNames, routes, index });
  };

  // TODO: Simplify the action handling in this router.
  const router: RouterExtensionMembers<
    TabNavigationState<ParamListBase>,
    TabActionType | CommonNavigationAction
  > = {
    normalizeState: clearFocusedPreloadedRoute,

    shouldActionChangeFocus: (action) =>
      action.type === 'POP_TO' || baseRouter.shouldActionChangeFocus(action),

    getStateForDeclaredRoutes,

    getBrowserHistoryForAction,

    getBrowserHistoryForRouteFocus: (previous, next) =>
      getBrowserHistoryForAction(previous, next, { type: 'JUMP_TO' }),

    getStateForRouteFocus(inputState, key) {
      const state = ensureStateHistory(inputState, backBehavior, initialRouteName);
      const index = state.routes.findIndex((r) => r.key === key);

      if (index === -1 || index === state.index) {
        return state;
      }

      return changeIndex(state, index, backBehavior, initialRouteName);
    },

    getStateForAction(inputState, action, options) {
      const { routeGetIdList } = options;
      const state = ensureStateHistory(inputState, backBehavior, initialRouteName);

      if (action.target && action.target !== state.key) {
        return RouterActionHandling.Unhandled;
      }

      switch (action.type) {
        case 'ROUTE_NAMES_CHANGED': {
          const routeNames = action.payload.routeNames;

          if (isArrayEqual(state.routeNames, routeNames)) {
            return {
              state: normalizeHistory(state),
              affectedRouteKey: state.routes[state.index]?.key,
            };
          }

          const replacement = action.payload.replacement;
          const result = getStateForDeclaredRoutes(
            state,
            routeNames,
            replacement,
            replacement ? routeGetIdList[replacement.name] : undefined
          );
          return { state: result, affectedRouteKey: result.routes[result.index]?.key };
        }

        case 'PUSH':
        case 'POP_TO':
        case 'REPLACE':
        case 'JUMP_TO':
        case 'NAVIGATE': {
          if (!state.routeNames.includes(action.payload.name)) {
            return RouterActionHandling.Unhandled;
          }

          const navigationPayload =
            action.type === 'NAVIGATE' || action.type === 'POP_TO' ? action.payload : undefined;
          const path = navigationPayload?.path;
          const { routes, index } = addRouteIfMissing(state.routes, action.payload.name, () => {
            const route = createRouteFromAction({
              action,
              key: createTabRouteKey(state, action.payload.name),
            });
            return path != null ? { ...route, path } : route;
          });

          const updatedState = changeIndex(
            {
              ...state,
              routes: routes.map((route) => {
                if (route.name !== action.payload.name) {
                  return route;
                }

                const getId = routeGetIdList[route.name];

                const currentId = getId?.({ params: route.params });
                const nextId = getId?.({ params: action.payload.params });

                // TODO(@ubax): Rewrite `history` when `getId` re-keys a route, as `PRELOAD` does with `replacedKey`.
                const key = currentId === nextId ? route.key : nextKey(route.name);

                let params;

                if (navigationPayload?.merge && currentId === nextId) {
                  params =
                    action.payload.params !== undefined
                      ? {
                          ...route.params,
                          ...action.payload.params,
                        }
                      : route.params;
                } else {
                  params = action.payload.params;
                }

                const nextPath = path ?? route.path;

                const updatedRoute =
                  params !== route.params || nextPath !== route.path
                    ? { ...withoutStaleState(route, key), key, path: nextPath, params }
                    : route;
                return attachRouteState(updatedRoute, action);
              }),
            },
            index,
            backBehavior,
            initialRouteName
          );

          const result =
            action.type === 'REPLACE'
              ? removeReplacedRouteFromHistory(state, updatedState)
              : updatedState;
          return { state: result, affectedRouteKey: result.routes[result.index]?.key };
        }

        case 'SET_PARAMS':
        case 'REPLACE_PARAMS': {
          const actionResult = baseRouter.getStateForAction(state, action, options);

          if (isActionHandled(actionResult)) {
            const nextState = actionResult.state;
            const index = nextState.index;

            if (index != null) {
              const focusedRoute = nextState.routes[index]!;
              const historyItemIndex = state.history.findLastIndex(
                (item) => item.key === focusedRoute.key
              );

              let updatedHistory = state.history;

              if (historyItemIndex !== -1) {
                updatedHistory = [...state.history];
                updatedHistory[historyItemIndex] = {
                  ...updatedHistory[historyItemIndex]!,
                  params: focusedRoute.params,
                };
              }

              return {
                ...actionResult,
                state: {
                  ...nextState,
                  history: updatedHistory,
                },
              };
            }
          }

          return actionResult;
        }

        case 'GO_BACK': {
          if (backBehavior === 'none') {
            return RouterActionHandling.Unhandled;
          }

          const focusedRoute = state.routes[state.index];
          if (!focusedRoute) {
            return RouterActionHandling.Unhandled;
          }
          let backTargetName: string | undefined;

          if (backBehavior === 'firstRoute') {
            backTargetName = state.routeNames[0];
          } else if (backBehavior === 'initialRoute') {
            backTargetName =
              initialRouteName !== undefined && state.routeNames.includes(initialRouteName)
                ? initialRouteName
                : state.routeNames[0];
          } else if (backBehavior === 'order') {
            const declaredIndex = state.routeNames.indexOf(focusedRoute.name);
            backTargetName = declaredIndex > 0 ? state.routeNames[declaredIndex - 1] : undefined;
          }

          if (backTargetName !== undefined && backTargetName !== focusedRoute.name) {
            const { routes, index } = addRouteIfMissing(state.routes, backTargetName, () => ({
              name: backTargetName,
              key: createTabRouteKey(state, backTargetName),
            }));

            if (routes !== state.routes) {
              const result = changeIndex(
                { ...state, routes },
                index,
                backBehavior,
                initialRouteName
              );
              return { state: result, affectedRouteKey: result.routes[result.index]?.key };
            }
          }

          if (state.history.length === 1) {
            return RouterActionHandling.Unhandled;
          }

          const previousHistoryItem = state.history[state.history.length - 2];
          const previousKey = previousHistoryItem?.key;
          const index = state.routes.findLastIndex((route) => route.key === previousKey);

          if (index === -1) {
            return RouterActionHandling.Unhandled;
          }

          let routes = state.routes;

          if (
            backBehavior === 'fullHistory' &&
            routes[index]!.params !== previousHistoryItem!.params
          ) {
            routes = [...state.routes];
            routes[index] = {
              ...routes[index]!,
              params: previousHistoryItem!.params,
            };
          }

          return {
            state: {
              ...state,
              routes,
              history: state.history.slice(0, -1),
              index,
            },
            affectedRouteKey: routes[index]!.key,
          };
        }

        case 'PRELOAD': {
          if (!state.routeNames.includes(action.payload.name)) {
            return RouterActionHandling.Unhandled;
          }

          const routeIndex = state.routes.findIndex((route) => route.name === action.payload.name);
          let affectedRouteKey: string;
          let replacedKey: string | undefined;
          let routes: Route<string>[];

          if (routeIndex === -1) {
            const route = attachRouteState(
              {
                ...createRouteFromAction({
                  action,
                  key: createTabRouteKey(state, action.payload.name),
                }),
                isPreloaded: true,
              },
              action
            );
            routes = [...state.routes, route];
            affectedRouteKey = route.key;
          } else {
            const route = state.routes[routeIndex]!;
            const getId = routeGetIdList[route.name];
            const currentId = getId?.({ params: route.params });
            const nextId = getId?.({ params: action.payload.params });
            const key = currentId === nextId ? route.key : nextKey(route.name);
            const params = action.payload.params;
            const newRoute = attachRouteState(
              params !== route.params
                ? {
                    ...withoutStaleState(route, key),
                    key,
                    params,
                    ...(key !== route.key && { isPreloaded: true }),
                  }
                : route,
              action
            );

            replacedKey = key === route.key ? undefined : route.key;
            routes = state.routes.map((route, index) => (index === routeIndex ? newRoute : route));
            affectedRouteKey = newRoute.key;
          }

          let history = state.history;

          if (backBehavior === 'history' || backBehavior === 'fullHistory') {
            if (replacedKey !== undefined) {
              // Re-key in place, so the focused route stays the last history entry for `goBack`.
              // Only the newest entry takes the new params - `fullHistory` keeps duplicate entries
              // and each older one still holds the params of its own visit.
              const newRoute = routes[routeIndex]!;
              const newestIndex = history.findLastIndex(
                (record) => record.type === TYPE_ROUTE && record.key === replacedKey
              );

              history = history.map((record, index) =>
                record.type === TYPE_ROUTE && record.key === replacedKey
                  ? {
                      ...record,
                      key: newRoute.key,
                      params:
                        backBehavior === 'fullHistory' && index === newestIndex
                          ? newRoute.params
                          : record.params,
                    }
                  : record
              );
            }
          } else {
            const orderedRoutes = getHistoryRoutes(routes, state.routeNames);
            const focusedKey = routes[state.index]?.key;
            const focusedIndex = orderedRoutes.findIndex((route) => route.key === focusedKey);
            const routeHistory =
              focusedIndex === -1
                ? []
                : getRouteHistory(orderedRoutes, focusedIndex, backBehavior, initialRouteName);

            // TODO: Refactor history handling together with web state synchronization.
            history = [...routeHistory, ...history.filter((item) => item.type !== 'route')];
          }

          return {
            state: {
              ...state,
              routes,
              history,
            },
            affectedRouteKey,
          };
        }

        default: {
          const result = baseRouter.getStateForAction(state, action, options);

          if (!isActionHandled(result)) {
            return result;
          }

          return {
            ...result,
            state: ensureStateHistory(result.state, backBehavior, initialRouteName),
          };
        }
      }
    },

    actionCreators: TabActions,
  };

  return router;
}

/**
 * TabRouter is considered an internal implementation and its behavior may change without a notice between expo-router's version
 */
export const TabRouter = extendRouter(BaseRouter, tabRouterExtension, { type: 'tab' });

function removeReplacedRouteFromHistory(
  previousState: TabNavigationStateWithHistory,
  nextState: TabNavigationStateWithHistory
) {
  const replacedRouteKey = previousState.routes[previousState.index]?.key;
  const focusedRouteKey = nextState.routes[nextState.index]?.key;
  if (!replacedRouteKey || replacedRouteKey === focusedRouteKey) {
    return nextState;
  }

  const replacedIndex = nextState.history.findLastIndex((item) => item.key === replacedRouteKey);
  if (replacedIndex === -1) {
    return nextState;
  }

  return {
    ...nextState,
    history: nextState.history.filter((_, index) => index !== replacedIndex),
  };
}
