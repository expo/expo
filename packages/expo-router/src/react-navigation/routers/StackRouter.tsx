import { matchDynamicName } from '../../matchers';
import {
  getInternalExpoRouterParams,
  getZoomTransitionSourceId,
  hasParam,
  INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME,
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME,
  INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME,
} from '../../navigationParams';
import { isArrayEqual } from '../core/isArrayEqual';
import { BaseRouter } from './BaseRouter';
import { attachRouteState, type RouteState } from './attachRouteState';
import { createRouteFromAction } from './createRouteFromAction';
import {
  extendRouter,
  type RouterExtensionContext,
  type RouterExtensionMembers,
} from './extendRouter';
import {
  type CommonNavigationAction,
  type DefaultRouterOptions,
  type NavigationState,
  type ParamListBase,
  type PartialState,
  type Route,
  type RouteReplacement,
  type RouterConfigOptions,
  RouterActionHandling,
  type RouterBrowserHistoryAction,
  type NavigationAction,
} from './types';

export type StackActionType =
  | {
      type: 'REPLACE';
      payload: {
        name: string;
        params?: object;
        state?: RouteState;
        path?: string;
        /** @hidden */
        preloadTarget?: PartialState<NavigationState>;
      };
      source?: string;
      target?: string;
    }
  | {
      type: 'PUSH';
      payload: {
        name: string;
        params?: object;
        state?: RouteState;
        path?: string;
        /** @hidden */
        preloadTarget?: PartialState<NavigationState>;
      };
      source?: string;
      target?: string;
    }
  | {
      type: 'POP';
      payload: { count: number };
      source?: string;
      target?: string;
    }
  | {
      type: 'POP_TO_TOP';
      source?: string;
      target?: string;
    }
  | {
      type: 'POP_TO';
      payload: {
        name: string;
        params?: object;
        merge?: boolean;
        state?: RouteState;
        /** @hidden */
        preloadTarget?: PartialState<NavigationState>;
      };
      source?: string;
      target?: string;
    }
  | {
      /**
       * @deprecated A failing `Protected` guard without `redirectTo`, or with a route name
       * `redirectTo`, removes its routes in the same render. This action will be removed in the future.
       */
      type: 'REMOVE_ROUTES';
      payload: { routeNames: string[] };
    };

export type StackRouterOptions = DefaultRouterOptions;

export type StackNavigationState<ParamList extends ParamListBase> = NavigationState<ParamList> & {
  /**
   * Type of the router, in this case, it's stack.
   */
  type?: 'stack';
};

export function getStackRoutes<ParamList extends ParamListBase>(
  state: StackNavigationState<ParamList>
) {
  return {
    activeRoutes: state.routes.slice(0, state.index + 1),
    preloadedRoutes: state.routes.slice(state.index + 1),
  };
}

function markPreloadedRoutes<ParamList extends ParamListBase>(
  state: StackNavigationState<ParamList>
) {
  let changed = false;
  const routes = state.routes.map((route, index) => {
    if (index > state.index) {
      if (route.isPreloaded) {
        return route;
      }
      changed = true;
      return { ...route, isPreloaded: true as const };
    }

    if (route.isPreloaded) {
      changed = true;
      const { isPreloaded, ...activeRoute } = route;
      return activeRoute;
    }

    return route;
  });

  return changed ? { ...state, routes } : state;
}

function reconcileStackRoutes<ParamList extends ParamListBase>(
  state: StackNavigationState<ParamList>,
  activeRoutes: Route<string>[],
  preloadedRoutes = getStackRoutes(state).preloadedRoutes
) {
  const activeKeys = new Set(activeRoutes.map((route) => route.key));

  return {
    ...state,
    index: activeRoutes.length - 1,
    routes: activeRoutes.concat(preloadedRoutes.filter((route) => !activeKeys.has(route.key))),
  };
}

function findPreloadedRoute(
  preloadedRoutes: NavigationState['routes'],
  action: {
    payload: { name: string; params?: object; preloadTarget?: PartialState<NavigationState> };
  },
  id: string | undefined,
  getId: RouterConfigOptions['routeGetIdList'][string]
) {
  const { name, params, preloadTarget } = action.payload;
  const sourceId = getZoomTransitionSourceId(action);
  return preloadedRoutes.find((route) => {
    if (route.name !== name) {
      return false;
    }

    // A prepared controller can only zoom from the source it was configured with.
    const internalParams = getInternalExpoRouterParams(route.params);
    if (
      internalParams[INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SCREEN_ID_PARAM_NAME] === route.key &&
      internalParams[INTERNAL_EXPO_ROUTER_ZOOM_TRANSITION_SOURCE_ID_PARAM_NAME] !== sourceId
    ) {
      return false;
    }

    const preloadedId = getId?.({ params: route.params });
    if (id !== undefined || preloadedId !== undefined) {
      return id === preloadedId;
    }

    return (
      matchesPreloadedPathParams(route, { name, params }) &&
      matchesPreloadedChild(route.state, preloadTarget)
    );
  });
}

function matchesPreloadedChild(
  preparedState: RouteState | undefined,
  targetState: PartialState<NavigationState> | undefined
): boolean {
  if (!targetState) {
    return true;
  }
  const prepared = preparedState?.routes[preparedState.index ?? preparedState.routes.length - 1];
  const requested = targetState.routes[targetState.index ?? targetState.routes.length - 1];
  return (
    !!prepared &&
    !!requested &&
    matchesPreloadedPathParams(prepared, requested) &&
    matchesPreloadedChild(prepared.state, requested.state)
  );
}

function matchesPreloadedPathParams(
  prepared: { name: string; params?: object },
  requested: { name: string; params?: object }
): boolean {
  if (prepared.name !== requested.name) {
    return false;
  }
  return requested.name.split('/').every((segment) => {
    const match = matchDynamicName(segment);
    if (!match) {
      return true;
    }

    // Route params are keyed by name, but values can have any type.
    const preloaded = (prepared.params as Record<string, unknown> | undefined)?.[match.name];
    const requestedParam = (requested.params as Record<string, unknown> | undefined)?.[match.name];
    const preloadedSegments: unknown[] = Array.isArray(preloaded) ? preloaded : [preloaded];
    const requestedSegments: unknown[] = Array.isArray(requestedParam)
      ? requestedParam
      : [requestedParam];
    return (
      preloadedSegments.length === requestedSegments.length &&
      preloadedSegments.every(
        (value, index) =>
          normalizePathSegment(value) === normalizePathSegment(requestedSegments[index])
      )
    );
  });
}

function normalizePathSegment(value: unknown) {
  return typeof value === 'number' ? String(value) : value;
}

/** Uses the active index change, except NAVIGATE can create a visit without growing the stack. */
export function getStackBrowserHistoryAction(
  previous: NavigationState,
  next: NavigationState,
  action: NavigationAction
): RouterBrowserHistoryAction | undefined {
  switch (action.type) {
    case 'NAVIGATE': {
      // Moving a singular route to the top is a new visit even when filtering keeps
      // the stack the same size. NAVIGATE(pop) is an explicit traversal instead.
      const isPop = action.payload && 'pop' in action.payload && action.payload.pop;
      if (!isPop) {
        return next.routes[next.index]?.key !== previous.routes[previous.index]?.key
          ? { type: 'push' }
          : undefined;
      }
      break;
    }
  }
  const delta = next.index - previous.index;
  if (delta > 0) {
    return { type: 'push' };
  }
  const focusedRoute = next.routes[next.index];
  // A stack with no route left has no entry to go back to.
  if (delta < 0 && focusedRoute) {
    return {
      type: 'pop',
      count: -delta,
      target: { navigatorKey: next.key, routeKey: focusedRoute.key },
    };
  }
  return undefined;
}

export type StackActionHelpers<ParamList extends ParamListBase> = {
  /**
   * Replace the current route with a new one.
   *
   * @param screen Name of the new route that will replace the current one.
   * @param [params] Params object for the new route.
   */
  replace<RouteName extends keyof ParamList>(
    ...args: RouteName extends unknown
      ? undefined extends ParamList[RouteName]
        ? [screen: RouteName, params?: ParamList[RouteName]]
        : [screen: RouteName, params: ParamList[RouteName]]
      : never
  ): void;

  /**
   * Push a new screen onto the stack.
   *
   * @param screen Name of the route to push onto the stack.
   * @param [params] Params object for the route.
   */
  push<RouteName extends keyof ParamList>(
    ...args: RouteName extends unknown
      ? undefined extends ParamList[RouteName]
        ? [screen: RouteName, params?: ParamList[RouteName]]
        : [screen: RouteName, params: ParamList[RouteName]]
      : never
  ): void;

  /**
   * Pop a screen from the stack.
   */
  pop(count?: number): void;

  /**
   * Pop to the first route in the stack, dismissing all other screens.
   */
  popToTop(): void;

  /**
   * Pop any screens to go back to the specified screen.
   * If the specified screen doesn't exist, it'll be added to the stack.
   *
   * @param screen Name of the route to pop to.
   * @param [params] Params object for the route.
   * @param [options.merge] Whether to merge the params onto the route. Defaults to `false`.
   */
  popTo<RouteName extends keyof ParamList>(
    ...args: RouteName extends unknown
      ? undefined extends ParamList[RouteName]
        ? [screen: RouteName, params?: ParamList[RouteName], options?: { merge?: boolean }]
        : [screen: RouteName, params: ParamList[RouteName], options?: { merge?: boolean }]
      : never
  ): void;
};

export const StackActions = {
  replace(name: string, params?: object) {
    return {
      type: 'REPLACE',
      payload: { name, params },
    } as const satisfies StackActionType;
  },
  push(name: string, params?: object) {
    return {
      type: 'PUSH',
      payload: { name, params },
    } as const satisfies StackActionType;
  },
  pop(count: number = 1) {
    return {
      type: 'POP',
      payload: { count },
    } as const satisfies StackActionType;
  },
  popToTop() {
    return { type: 'POP_TO_TOP' } as const satisfies StackActionType;
  },
  popTo(name: string, params?: object, options?: { merge?: boolean }) {
    if (typeof options === 'boolean') {
      console.warn(
        `Passing a boolean as the third argument to 'popTo' is deprecated. Pass '{ merge: true }' instead.`
      );
    }

    return {
      type: 'POP_TO',
      payload: {
        name,
        params,
        merge: typeof options === 'boolean' ? options : options?.merge,
      },
    } as const satisfies StackActionType;
  },
};

function stackRouterExtension({
  baseRouter,
  nextKey,
  options: { initialRouteName },
}: RouterExtensionContext<
  StackNavigationState<ParamListBase>,
  CommonNavigationAction | StackActionType,
  StackRouterOptions
>) {
  // Render and `ROUTE_NAMES_CHANGED` both use this, so the shown state and the stored state agree.
  const getStateForDeclaredRoutes = (
    state: StackNavigationState<ParamListBase>,
    routeNames: string[],
    replacement?: RouteReplacement,
    getReplacementRouteId?: RouterConfigOptions['routeGetIdList'][string]
  ): StackNavigationState<ParamListBase> => {
    const declaredRouteNames = new Set(routeNames);
    const { activeRoutes, preloadedRoutes } = getStackRoutes(state);
    // A navigator without an active route still needs its fallback route.
    const hasFallback = activeRoutes.length > 0 || routeNames.length === 0;
    if (hasFallback && state.routes.every((route) => declaredRouteNames.has(route.name))) {
      return isArrayEqual(state.routeNames, routeNames) ? state : { ...state, routeNames };
    }
    const routes = activeRoutes.filter((route) => routeNames.includes(route.name));
    const filteredPreloadedRoutes = preloadedRoutes.filter((route) =>
      routeNames.includes(route.name)
    );

    const focusedRouteRemoved = !routeNames.includes(activeRoutes[state.index]?.name ?? '');
    // The redirect goes back to its route when that route is the entry below the removed routes.
    const isRedirectBelow =
      replacement?.params === undefined && routes.at(-1)?.name === replacement?.name;
    if (
      replacement &&
      routeNames.includes(replacement.name) &&
      (routes.length === 0 || (replacement.redirect && focusedRouteRemoved && !isRedirectBelow))
    ) {
      const id = getReplacementRouteId?.({ params: replacement.params });
      // Like a push, the replacement takes over a preloaded route of the same name and ID.
      const preloadedRoute = filteredPreloadedRoutes.find(
        (route) =>
          route.name === replacement.name &&
          id === getReplacementRouteId?.({ params: route.params })
      );
      routes.push({
        ...(preloadedRoute ?? { key: nextKey(replacement.name), name: replacement.name }),
        params: replacement.params,
      });
    } else if (routes.length === 0 && routeNames.length > 0) {
      const fallbackName =
        initialRouteName !== undefined && routeNames.includes(initialRouteName)
          ? initialRouteName
          : routeNames[0]!;
      const preloadedRoute = filteredPreloadedRoutes.find((route) => route.name === fallbackName);
      routes.push(preloadedRoute ?? { key: nextKey(fallbackName), name: fallbackName });
    }

    return { ...reconcileStackRoutes(state, routes, filteredPreloadedRoutes), routeNames };
  };

  const router: Omit<
    RouterExtensionMembers<
      StackNavigationState<ParamListBase>,
      CommonNavigationAction | StackActionType
    >,
    'shouldActionChangeFocus'
  > = {
    normalizeState: markPreloadedRoutes,
    getBrowserHistoryForAction: getStackBrowserHistoryAction,

    getBrowserHistoryForRouteFocus(previous, next) {
      return getStackBrowserHistoryAction(previous, next, { type: 'POP' });
    },

    getStateForDeclaredRoutes,

    getStateForRouteFocus(state, key) {
      const { activeRoutes } = getStackRoutes(state);
      const index = activeRoutes.findIndex((r) => r.key === key);

      if (index === -1 || index === state.index) {
        return state;
      }

      return {
        ...state,
        index,
        routes: activeRoutes.slice(0, index + 1).concat(state.routes.slice(state.index + 1)),
      };
    },

    getStateForAction(state, action, options) {
      const { activeRoutes, preloadedRoutes } = getStackRoutes(state);

      switch (action.type) {
        case 'ROUTE_NAMES_CHANGED': {
          const routeNames = action.payload.routeNames;

          if (isArrayEqual(state.routeNames, routeNames)) {
            return { state, affectedRouteKey: activeRoutes[state.index]?.key };
          }

          const replacement = action.payload.replacement;
          const result = getStateForDeclaredRoutes(
            state,
            routeNames,
            replacement,
            replacement ? options.routeGetIdList[replacement.name] : undefined
          );
          return { state: result, affectedRouteKey: result.routes[result.index]?.key };
        }

        case 'REPLACE': {
          const currentIndex =
            action.target === state.key && action.source
              ? activeRoutes.findIndex((r) => r.key === action.source)
              : state.index;

          if (currentIndex === -1) {
            return RouterActionHandling.Unhandled;
          }

          if (!state.routeNames.includes(action.payload.name)) {
            return RouterActionHandling.Unhandled;
          }

          const getId = options.routeGetIdList[action.payload.name];
          const id = getId?.({ params: action.payload.params });

          // Re-use preloaded route if available
          let route = findPreloadedRoute(preloadedRoutes, action, id, getId);

          if (!route) {
            route = createRouteFromAction({ action, key: nextKey(action.payload.name) });
          } else if (action.payload.params !== undefined) {
            route = { ...route, params: action.payload.params };
          }
          route = attachRouteState(route, action);

          return {
            state: {
              ...reconcileStackRoutes(
                state,
                activeRoutes.map((r, i) => (i === currentIndex ? route : r)),
                preloadedRoutes.filter((r) => r.key !== route.key)
              ),
            },
            affectedRouteKey: route.key,
          };
        }

        case 'PUSH':
        case 'NAVIGATE': {
          if (!state.routeNames.includes(action.payload.name)) {
            return RouterActionHandling.Unhandled;
          }

          const getId = options.routeGetIdList[action.payload.name];
          const id = getId?.({ params: action.payload.params });

          let route: Route<string> | undefined;

          if (id !== undefined) {
            route = activeRoutes.findLast(
              (route) =>
                route.name === action.payload.name && id === getId?.({ params: route.params })
            );
          } else if (action.type === 'NAVIGATE') {
            const currentRoute = activeRoutes[state.index]!;

            // If the route matches the current one, then navigate to it
            if (action.payload.name === currentRoute.name) {
              route = currentRoute;
            } else if (action.payload.pop) {
              route = activeRoutes.findLast((route) => route.name === action.payload.name);
            }
          }

          if (!route) {
            route = findPreloadedRoute(preloadedRoutes, action, id, getId);
          }

          if (route) {
            route = attachRouteState(route, action);
          }

          let params;

          if (action.type === 'NAVIGATE' && action.payload.merge && route) {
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

          let routes: Route<string>[];

          if (route) {
            if (action.type === 'NAVIGATE' && action.payload.pop) {
              routes = [];

              // Get all routes until the matching one
              for (const r of activeRoutes) {
                if (r.key === route.key) {
                  routes.push({
                    ...route,
                    path: action.payload.path !== undefined ? action.payload.path : route.path,
                    params,
                  });
                  break;
                }

                routes.push(r);
              }

              // Promote the route when it is preloaded and therefore absent from the active routes.
              if (!routes.some((r) => r.key === route.key)) {
                routes.push({
                  ...route,
                  path: action.payload.path !== undefined ? action.payload.path : route.path,
                  params,
                });
              }
            } else {
              routes = activeRoutes.filter((r) => r.key !== route.key);
              routes.push({
                ...route,
                path:
                  action.type === 'NAVIGATE' && action.payload.path !== undefined
                    ? action.payload.path
                    : route.path,
                params,
              });
            }
          } else {
            routes = [
              ...activeRoutes,
              attachRouteState(
                {
                  key: nextKey(action.payload.name),
                  name: action.payload.name,
                  path: action.type === 'NAVIGATE' ? action.payload.path : undefined,
                  params,
                },
                action
              ),
            ];
          }

          const affectedRouteKey = routes[routes.length - 1]!.key;
          return {
            state: {
              ...reconcileStackRoutes(
                state,
                routes,
                preloadedRoutes.filter((route) => affectedRouteKey !== route.key)
              ),
            },
            affectedRouteKey,
          };
        }

        case 'REMOVE_ROUTES': {
          const focusedRoute = activeRoutes[state.index]!;
          const routes = activeRoutes.filter(
            (route) =>
              route.key === focusedRoute.key || !action.payload.routeNames.includes(route.name)
          );
          const nextPreloadedRoutes = preloadedRoutes.filter(
            (route) => !action.payload.routeNames.includes(route.name)
          );

          if (
            routes.length === activeRoutes.length &&
            nextPreloadedRoutes.length === preloadedRoutes.length
          ) {
            return { state, affectedRouteKey: focusedRoute.key };
          }

          return {
            state: reconcileStackRoutes(state, routes, nextPreloadedRoutes),
            affectedRouteKey: focusedRoute.key,
          };
        }

        case 'POP': {
          const currentIndex =
            action.target === state.key && action.source
              ? activeRoutes.findIndex((r) => r.key === action.source)
              : state.index;

          if (currentIndex > 0) {
            const count = Math.max(currentIndex - action.payload.count + 1, 1);
            const routes = activeRoutes
              .slice(0, count)
              .concat(activeRoutes.slice(currentIndex + 1));

            const result = reconcileStackRoutes(state, routes);
            return { state: result, affectedRouteKey: result.routes[result.index]?.key };
          }

          return RouterActionHandling.Unhandled;
        }

        case 'POP_TO_TOP':
          return router.getStateForAction(
            state,
            {
              type: 'POP',
              payload: { count: state.index },
            },
            options
          );

        case 'POP_TO': {
          const currentIndex =
            action.target === state.key && action.source
              ? activeRoutes.findLastIndex((r) => r.key === action.source)
              : state.index;

          if (currentIndex === -1) {
            return RouterActionHandling.Unhandled;
          }

          if (!state.routeNames.includes(action.payload.name)) {
            return RouterActionHandling.Unhandled;
          }

          // If the route already exists, navigate to it
          let index = -1;

          const getId = options.routeGetIdList[action.payload.name];
          const id = getId?.({ params: action.payload.params });

          if (id !== undefined) {
            index = activeRoutes.findIndex(
              (route) =>
                route.name === action.payload.name && id === getId?.({ params: route.params })
            );
          } else if (activeRoutes[currentIndex]!.name === action.payload.name) {
            index = currentIndex;
          } else {
            for (let i = currentIndex; i >= 0; i--) {
              if (activeRoutes[i]!.name === action.payload.name) {
                index = i;
                break;
              }
            }
          }

          // If the route doesn't exist, remove the current route and add the new one
          if (index === -1) {
            // Re-use preloaded route if available
            let route = findPreloadedRoute(preloadedRoutes, action, id, getId);

            if (!route) {
              route = createRouteFromAction({ action, key: nextKey(action.payload.name) });
            } else if (action.payload.params !== undefined) {
              const params = action.payload.merge
                ? { ...route.params, ...action.payload.params }
                : action.payload.params;
              route = { ...route, params };
            }
            route = attachRouteState(route, action);

            const routes = activeRoutes.slice(0, currentIndex).concat(route);

            return {
              state: {
                ...reconcileStackRoutes(
                  state,
                  routes,
                  preloadedRoutes.filter((r) => r.key !== route.key)
                ),
              },
              affectedRouteKey: route.key,
            };
          }

          const route = attachRouteState(activeRoutes[index]!, action);

          let params;

          if (action.payload.merge) {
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

          return {
            state: reconcileStackRoutes(state, [
              ...activeRoutes.slice(0, index),
              params !== route.params ? { ...route, params } : route,
            ]),
            affectedRouteKey: route.key,
          };
        }

        case 'GO_BACK':
          if (state.index > 0) {
            return router.getStateForAction(
              state,
              {
                type: 'POP',
                payload: { count: 1 },
                target: action.target,
                source: action.source,
              },
              options
            );
          }

          return RouterActionHandling.Unhandled;

        case 'PRELOAD': {
          const getId = options.routeGetIdList[action.payload.name];
          const id = getId?.({ params: action.payload.params });

          const isPreview = hasParam(
            action.payload.params,
            INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME
          );
          const route =
            id === undefined || isPreview
              ? undefined
              : activeRoutes.findLast(
                  (route) =>
                    route.name === action.payload.name && id === getId?.({ params: route.params })
                );

          if (route) {
            return { state, affectedRouteKey: route.key };
          } else {
            const preloadedRoute = attachRouteState(
              createRouteFromAction({ action, key: nextKey(action.payload.name) }),
              action
            );
            return {
              state: {
                ...reconcileStackRoutes(
                  state,
                  activeRoutes,
                  preloadedRoutes
                    .filter(
                      (r) => r.name !== action.payload.name || id !== getId?.({ params: r.params })
                    )
                    .concat(preloadedRoute)
                ),
              },
              affectedRouteKey: preloadedRoute.key,
            };
          }
        }

        default:
          return RouterActionHandling.Delegate;
      }
    },

    actionCreators: StackActions,
  };

  return router;
}

/**
 * StackRouter is considered an internal implementation and its behavior may change without a notice between expo-router's version
 */
export const StackRouter = extendRouter(BaseRouter, stackRouterExtension, { type: 'stack' });
