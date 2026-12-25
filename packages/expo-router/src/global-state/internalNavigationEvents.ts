import type { NavigationAction, NavigationState } from '../react-navigation';

export interface ActionDispatchedEvent {
  actionType: NavigationAction['type'];
  payload: NavigationAction['payload'];
  identity: object;
  /** The result of this action, before any subsequent actions in the batch. */
  state: NavigationState;
  previousCommittedState: NavigationState;
  /** The root state that React committed after processing the batch. */
  committedState: NavigationState;
}

/** Fires after navigation state commits for each `PRELOAD` action that changes it. */
export interface RoutePreloadedEvent {
  routeKey: string;
  state: NavigationState;
}

interface InternalNavigationEventMap {
  actionDispatched: ActionDispatchedEvent;
  routePreloaded: RoutePreloadedEvent;
}

type EventName = keyof InternalNavigationEventMap;

const subscribers: {
  [Name in EventName]: Set<(event: InternalNavigationEventMap[Name]) => void>;
} = {
  actionDispatched: new Set(),
  routePreloaded: new Set(),
};

// Navigation events used by Expo Router itself. They fire whether or not
// the performance integration is enabled.
// TODO(ENG-27842): Unify with the other Expo Router event listeners.
export const internalNavigationEvents = {
  addListener<Name extends EventName>(
    name: Name,
    callback: (event: InternalNavigationEventMap[Name]) => void
  ) {
    subscribers[name].add(callback);
    return () => {
      subscribers[name].delete(callback);
    };
  },
  emit<Name extends EventName>(name: Name, event: InternalNavigationEventMap[Name]) {
    for (const callback of subscribers[name]) {
      callback(event);
    }
  },
};
