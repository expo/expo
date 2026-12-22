import type * as CommonActions from './CommonActions';

export type CommonNavigationAction =
  | CommonActions.Action
  | CommonActions.InternalRouteNamesChangedAction;

export type NavigationRoute<
  ParamList extends ParamListBase,
  RouteName extends keyof ParamList,
> = Route<Extract<RouteName, string>, ParamList[RouteName]> & {
  state?: NavigationState | PartialState<NavigationState>;
};

export type NavigationState<ParamList extends ParamListBase = ParamListBase> = Readonly<{
  /**
   * Unique key for the navigation state.
   */
  key: string;
  /**
   * Sequence used to mint route keys in this navigation state.
   */
  routeKeySeq: number;
  /**
   * Index of the currently focused route.
   */
  index: number;
  /**
   * List of valid route names as defined in the screen components.
   */
  routeNames: Extract<keyof ParamList, string>[];
  /**
   * Alternative entries for history.
   */
  history?: unknown[];
  /**
   * List of rendered routes.
   */
  routes: NavigationRoute<ParamList, keyof ParamList>[];
  /**
   * Custom type for the state, whether it's for tab, stack, drawer etc.
   * A navigator discards state whose type doesn't match its router type.
   * It can also be used to detect the type of the navigator we're dealing with.
   */
  type?: string;
  // TODO: Remove `stale` in a follow-up after partial navigation states are removed.
  stale: false;
}>;

export type InitialState = Readonly<
  Partial<Omit<NavigationState, 'stale' | 'routes'>> & {
    routes: (Omit<Route<string>, 'key'> & { state?: InitialState })[];
  }
>;

export type PartialRoute<R extends Route<string>> = Omit<R, 'key'> & {
  key?: string;
  state?: PartialState<NavigationState>;
};

// TODO: Remove `PartialState` in a follow-up once all state producers return complete states.
export type PartialState<State extends NavigationState> = Partial<Omit<State, 'stale' | 'routes'>> &
  Readonly<{
    stale?: true;
    routes: PartialRoute<Route<State['routeNames'][number]>>[];
  }>;

export type Route<
  RouteName extends string,
  Params extends object | undefined = object | undefined,
> = Readonly<{
  /**
   * Unique key for the route.
   */
  key: string;
  /**
   * User-provided name for the route.
   */
  name: RouteName;
  /**
   * Path associated with the route.
   * Usually present when the screen was opened from a deep link.
   */
  path?: string;
  /**
   * Set by the router while the route is rendered ahead of use and cleared when it becomes active.
   */
  isPreloaded?: true;
}> &
  (undefined extends Params
    ? Readonly<{
        /**
         * Params for this route
         */
        params?: Readonly<Params>;
      }>
    : Readonly<{
        /**
         * Params for this route
         */
        params: Readonly<Params>;
      }>);

export type ParamListBase = Record<string, object | undefined>;

export type NavigationAction = Readonly<{
  /**
   * Type of the action (e.g. `NAVIGATE`)
   */
  type: string;
  /**
   * Additional data for the action
   */
  payload?: object;
  /**
   * Key of the route which dispatched this action.
   */
  source?: string;
  /**
   * Key of the navigator which should handle this action.
   */
  target?: string;
}>;

export type ActionCreators<Action extends NavigationAction> = {
  [key: string]: (...args: any) => Action;
};

export type DefaultRouterOptions<RouteName extends string = string> = {
  /**
   * Name of the route to focus by on initial render.
   * If not specified, usually the first route is used.
   */
  initialRouteName?: RouteName;
};

/**
 * Two instantiations with different `State` types are not assignable to each other, because
 * `Router` requires `type` conditionally on `State`. Annotate a factory that should accept any
 * router as a function type instead, as `extendRouter` does.
 */
export type RouterFactory<
  State extends NavigationState,
  Action extends NavigationAction,
  RouterOptions extends DefaultRouterOptions,
> = (options: RouterOptions) => Router<State, Action>;

export type RouterConfigOptions = {
  routeNames: string[];
  routeGetIdList: Record<
    string,
    ((options: { params?: Record<string, any> }) => string | undefined) | undefined
  >;
  /** @internal The focused route in the last committed render, or null if none. */
  committedFocusedRouteName?: string | null;
};

/** The route that takes the place of a removed focused route. */
export type RouteReplacement = {
  name: string;
  params?: object;
  // A redirect goes on top of the remaining routes of a stack. Without it, a stack focuses the
  // route below the removed route.
  redirect?: boolean;
};

/**
 * Type of the router. Should match the `type` property in state.
 * If the type doesn't match, navigator-specific state will be discarded while preserving the
 * focused route.
 * Only routers whose state has no `type` may omit it, since a state without a `type`
 * is accepted by every router.
 */
type RouterType<State extends NavigationState> = undefined extends State['type']
  ? { type?: State['type'] }
  : { type: State['type'] };

/**
 * What a router's `getStateForAction` returns when it does not produce a result itself.
 */
export enum RouterActionHandling {
  /**
   * Lets the base router handle the action. Only an `extendRouter` extension or an
   * `extendRouterActions` reducer can return it.
   */
  Delegate = 'DELEGATE',
  /** Leaves the action unhandled, so the navigator ignores it. */
  Unhandled = 'UNHANDLED',
}

export type Router<
  State extends NavigationState,
  Action extends NavigationAction,
> = RouterType<State> & {
  /**
   * Take the current state and the route names the navigator declares, and return the state to
   * render until `ROUTE_NAMES_CHANGED` has been reconciled.
   *
   * This is a render-phase fallback, not a state change. Remove the routes that are not declared,
   * and set `index` to `-1` when the result has no route to focus. Return `state` itself when
   * nothing changes.
   *
   * The stack, tab, and drawer routers also update `routeNames` and add a fallback route when no
   * route is left. They use the same function when `ROUTE_NAMES_CHANGED` changes the route names,
   * for example when a route file is removed or a `Protected` guard removes its routes.
   *
   * @param state State object to filter.
   * @param routeNames Route names currently declared by the navigator.
   * @param replacement The route that can replace the removed focused route.
   * @param getReplacementRouteId The screen's getId function for the replacement route.
   */
  getStateForDeclaredRoutes(
    state: State,
    routeNames: string[],
    replacement?: RouteReplacement,
    getReplacementRouteId?: RouterConfigOptions['routeGetIdList'][string]
  ): State;

  /**
   * Take the current state and key of a route, and return a new state with the route focused
   *
   * @param state State object to apply the action on.
   * @param key Key of the route to focus.
   */
  getStateForRouteFocus(state: State, key: string): State;

  /**
   * Adjusts browser history when navigation inside a child also changes its parent.
   * For example, pushing Details inside an open drawer closes the drawer: return `replace`
   * to reuse the drawer's browser entry for Details. Return `undefined` to keep the child's choice.
   */
  getBrowserHistoryForRouteFocus?(
    previous: State,
    next: State,
    childAction?: RouterBrowserHistoryAction
  ): RouterBrowserHistoryAction | undefined;

  /**
   * Take the current state and action, and return a new state and the affected route key.
   * If the action cannot be handled, return `RouterActionHandling.Unhandled`. Returning `null` is
   * deprecated. Use `isActionHandled` to check a result. Custom routers must explicitly handle
   * `ROUTE_NAMES_CHANGED` to durably reconcile state when their declared routes change.
   *
   * @param state State object to apply the action on.
   * @param action Action object to apply.
   * @param options.routeNames List of valid route names as defined in the screen components.
   */
  getStateForAction(
    state: State,
    action: Action,
    options: RouterConfigOptions
  ): RouterActionResult<State> | RouterActionHandling.Unhandled | null;

  /**
   * Whether the action should also change focus in parent navigator
   *
   * @param action Action object to check.
   */
  shouldActionChangeFocus(action: NavigationAction): boolean;

  /**
   * Restores router invariants, such as preload markers, on a returned state. `extendRouter`
   * applies it to every state the router it creates returns; `useNavigationBuilder` does not
   * call it. It must be idempotent and must not change the state's `type`.
   *
   * @param state State object to normalize.
   */
  normalizeState?(state: State): State;

  /**
   * Chooses how an accepted action changes browser history. For example, Stack PUSH returns
   * `{ type: 'push' }`, so browser Back can return to the previous screen.
   * `extendRouter` calls this after `normalizeState`. Its return value replaces any instruction
   * from the base router; `undefined` updates the current browser entry without adding one.
   */
  getBrowserHistoryForAction?(
    previous: State,
    next: State,
    action: Action
  ): RouterBrowserHistoryAction | undefined;

  /**
   * Action creators for the router.
   */
  actionCreators?: ActionCreators<Action>;
};

/** A router's instruction for synchronizing an accepted action with browser history. */
export type RouterBrowserHistoryAction =
  | { type: 'push' }
  | { type: 'replace' }
  | {
      type: 'pop';
      /** Fallback count for destinations without a tracked browser entry (e.g. an initial anchor). */
      count: number;
      /** Find the destination among tracked entries, including entries made by nested navigators. */
      target?: { navigatorKey: string; routeKey: string };
    };

/**
 * The result of reducing a navigation action.
 */
export type RouterActionResult<State extends NavigationState> = {
  /**
   * The navigation state produced by the action.
   */
  state: State;
  /**
   * The key of the route affected by the action.
   */
  affectedRouteKey: string | undefined;
  /**
   * How this action changes browser history: `push` adds an entry, `pop` goes back,
   * and `replace` (or omission) updates the current entry.
   * For example, pushing Details returns `{ type: 'push' }`; Back returns `{ type: 'pop', count: 1 }`.
   * Applied only if navigation succeeds. Restoring a browser entry does not add another entry.
   */
  browserHistory?: RouterBrowserHistoryAction;
  /** @internal A development warning to emit if this navigation commits. */
  warning?: string;
};
