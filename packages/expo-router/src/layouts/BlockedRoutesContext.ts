'use client';

import { createContext } from 'react';

import type { RouteReplacement } from '../react-navigation/routers';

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
};

export const BlockedRoutesContext = createContext<BlockedRoutes | undefined>(undefined);
