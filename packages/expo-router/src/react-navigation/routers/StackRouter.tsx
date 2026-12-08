import { matchDynamicName } from '../../matchers';
import { hasParam, INTERNAL_EXPO_ROUTER_PREVIEW_ID_PARAM_NAME } from '../../navigationParams';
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
  type Route,
  type RouterConfigOptions,
  RouterActionHandling,
  type RouterBrowserHistoryAction,
  type NavigationAction,
} from './types';

export type StackActionType =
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
      };
      source?: string;
      target?: string;
    }
  | {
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
  preloadedRoutes: Route<string>[],
  { name, params }: { name: string; params?: object },
  id: string | undefined,
  getId: RouterConfigOptions['routeGetIdList'][string]
) {
  return preloadedRoutes.find((route) => {
    if (route.name !== name) {
      return false;
    }

    const preloadedId = getId?.({ params: route.params });
    if (id !== undefined || preloadedId !== undefined) {
      return id === preloadedId;
    }

    return name.split('/').every((segment) => {
      const match = matchDynamicName(segment);
      if (!match) {
        return true;
      }

      // Route params are keyed by name, but values can have any type.
      const preloaded = (route.params as Record<string, unknown> | undefined)?.[match.name];
      const requested = (params as Record<string, unknown> | undefined)?.[match.name];
      const preloadedSegments: unknown[] = Array.isArray(preloaded) ? preloaded : [preloaded];
      const requestedSegments: unknown[] = Array.isArray(requested) ? requested : [requested];
      return (
        preloadedSegments.length === requestedSegments.length &&
        preloadedSegments.every(
          (value, index) =>
            normalizePathSegment(value) === normalizePathSegment(requestedSegments[index])
        )
      );
    });
  });
}

function normalizePathSegment(value: unknown) {
  return typeof value === 'number' ? String(value) : value;
}

export function getStackBrowserHistoryAction(
  previous: NavigationState,
  next: NavigationState,
  action: NavigationAction
): RouterBrowserHistoryAction | undefined {
  switch (action.type) {
    case 'PUSH':
      // A push can move a matching route to the top without growing the stack. Keep the
      // previous browser entry so Back can restore its saved stack, including any pruned routes.
      if (next.routes[next.index]?.key !== previous.routes[previous.index]?.key) {
        return { type: 'push' };
      }
      break;
    case 'NAVIGATE': {
      // NAVIGATE(pop) is an explicit traversal.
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
  if (delta < 0) {
    return {
      type: 'pop',
      count: -delta,
      target: { navigatorKey: next.key, routeKey: next.routes[next.index]!.key },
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

    getStateForDeclaredRoutes(state, routeNames) {
      const filteredState = baseRouter.getStateForDeclaredRoutes(state, routeNames);

      if (filteredState === state || filteredState.routes.length === 0) {
        return filteredState;
      }

      // Routes after `index` are preloaded, so the surviving prefix is the new active stack and its
      // last entry is the top. The default rule would focus the bottom of the stack instead.
      const declaredRouteNames = new Set(routeNames);
      const survivingActiveCount = getStackRoutes(state).activeRoutes.filter((route) =>
        declaredRouteNames.has(route.name)
      ).length;

      return { ...filteredState, index: Math.max(0, survivingActiveCount - 1) };
    },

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

          const routes = activeRoutes.filter((route) => routeNames.includes(route.name));
          const filteredPreloadedRoutes = preloadedRoutes.filter((route) =>
            routeNames.includes(route.name)
          );

          if (routes.length === 0) {
            const fallbackName =
              initialRouteName !== undefined && routeNames.includes(initialRouteName)
                ? initialRouteName
                : routeNames[0]!;

            const preloadedIndex = filteredPreloadedRoutes.findIndex(
              (route) => route.name === fallbackName
            );
            const fallbackRoute =
              preloadedIndex === -1
                ? {
                    key: nextKey(fallbackName),
                    name: fallbackName,
                  }
                : filteredPreloadedRoutes[preloadedIndex]!;

            routes.push(fallbackRoute);
          }

          const result = {
            ...reconcileStackRoutes(state, routes, filteredPreloadedRoutes),
            routeNames,
          };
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
          let route = findPreloadedRoute(preloadedRoutes, action.payload, id, getId);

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
            route = findPreloadedRoute(preloadedRoutes, action.payload, id, getId);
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
            let route = findPreloadedRoute(preloadedRoutes, action.payload, id, getId);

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
