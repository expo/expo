'use client';

import { createContext } from 'react';

import type { RouteReplacement } from '../react-navigation/routers';
import type { ProtectedProps } from '../views/Protected';

/**
 * The `onReject` of the outermost failing guard of each guarded route, keyed by route name without
 * the `/index` suffix.
 */
export type RejectHandlers = ReadonlyMap<string, ProtectedProps['onReject']>;

/**
 * The routes that failing `Protected` guards remove from a navigator, and the route that takes the
 * place of each one.
 */
export type BlockedRoutes = {
  // The layout that owns the navigator. A nested navigator ignores the value of its parent.
  contextKey: string;
  // Keyed by route name, with and without the `/index` suffix. `undefined` when no route can take
  // the place of the blocked route.
  replacements: ReadonlyMap<string, RouteReplacement | undefined>;
  // Returns the handlers of the last commit. The identity is stable, so a new `onReject` closure does
  // not rebuild the blocked routes.
  getRejectHandlers: () => RejectHandlers;
};

/** A blocked route that a navigation asked for, and the handlers of the navigator that blocks it. */
export type NavigationRejection = {
  rejectedRouteName: string;
  rejectHandlers: RejectHandlers;
  getRejectHandlers: BlockedRoutes['getRejectHandlers'];
};

export const BlockedRoutesContext = createContext<BlockedRoutes | undefined>(undefined);
