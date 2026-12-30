'use client';

import type { GenerateMetadataFunction, LoaderFunction } from 'expo-server';
import { createContext, use, useMemo, type ComponentType, type PropsWithChildren } from 'react';

import { getContextKey } from './matchers';
import { sortRoutesWithInitial, sortRoutes } from './sortRoutes';
import type { SuspenseFallbackProps } from './views/SuspenseFallback';
import type { ErrorBoundaryProps } from './views/Try';

export type DynamicConvention = { name: string; deep: boolean; notFound?: boolean };

type Params = Record<string, string | string[]>;

export type LoadedRoute = {
  ErrorBoundary?: ComponentType<ErrorBoundaryProps>;
  SuspenseFallback?: ComponentType<SuspenseFallbackProps>;
  default?: ComponentType<any>;
  unstable_settings?: Record<string, any>;
  getNavOptions?: (args: any) => any;
  generateStaticParams?: (props: { params?: Params }) => Params[];
  loader?: LoaderFunction;
  generateMetadata?: GenerateMetadataFunction;
};

export type LoadedMiddleware = Pick<LoadedRoute, 'default' | 'unstable_settings'>;

export type MiddlewareNode = {
  /** Context Module ID. Used to resolve the middleware module */
  contextKey: string;
  /** Loads middleware into memory. Returns the exports from +middleware.ts */
  loadRoute: () => Partial<LoadedMiddleware>;
};

export type RouteNode = {
  /** The type of RouteNode */
  type: 'route' | 'api' | 'layout' | 'redirect' | 'rewrite';
  /** Load a route into memory. Returns the exports from a route. */
  loadRoute: () => LoadedRoute;
  /** Last group in the layout path. Selects group-specific `unstable_settings` and the default anchor. */
  groupName?: string;
  /** Nested routes */
  children: RouteNode[];
  /** Is the route a dynamic path */
  dynamic: null | DynamicConvention[];
  /** `index`, `error-boundary`, etc. Relative to the nearest `_layout.tsx` */
  route: string;
  /** Context Module ID, used for matching children. */
  contextKey: string;
  /** Redirect Context Module ID, used for matching children. */
  destinationContextKey?: string;
  /** Parent Context Module ID, used for matching static routes to their parent dynamic route. */
  parentContextKey?: string;
  /** Is the redirect permanent. */
  permanent?: boolean;
  /** Added in-memory */
  generated?: boolean;
  /** Internal screens like the directory or the auto 404 should be marked as internal. */
  internal?: boolean;
  /** File paths for async entry modules that should be included in the initial chunk request to ensure the runtime JavaScript matches the statically rendered HTML representation. */
  entryPoints?: string[];
  /** HTTP methods for this route. If undefined, assumed to be ['GET'] */
  methods?: string[];
  /** Middleware function for server-side request processing. Only present on the root route node. */
  middleware?: MiddlewareNode;
};

const CurrentRouteContext = createContext<RouteNode | null>(null);
/** This context allows a `_layout.tsx` to provide a Suspense fallback for its child routes. */
export const SuspenseFallbackContext = createContext<
  ComponentType<SuspenseFallbackProps> | undefined
>(undefined);
/** This context carries the error boundary configured by the current layout or navigator. */
export const ScreenErrorBoundaryContext = createContext<
  ComponentType<ErrorBoundaryProps> | undefined
>(undefined);
export const LocalRouteParamsContext = createContext<object | undefined>({});
// Route segments from the root to the current route. Unlike the context key, a shared group such as
// `(one,two)` appears as the group this copy of the route belongs to, e.g. `(two)`.
const RouteSegmentsContext = createContext<string[]>([]);

if (process.env.NODE_ENV !== 'production') {
  CurrentRouteContext.displayName = 'RouteNode';
}

/** Return the RouteNode at the current contextual boundary. */
export function useRouteNode(): RouteNode | null {
  return use(CurrentRouteContext);
}

export function useContextKey(): string {
  const node = useRouteNode();
  if (node == null) {
    throw new Error('No filename found. This is likely a bug in expo-router.');
  }
  return getContextKey(node.contextKey);
}

export type RouteProps = PropsWithChildren<{
  node: RouteNode;
  params: object | undefined;
}>;

export function useRouteSegments(): string[] {
  return use(RouteSegmentsContext);
}

/** Provides the matching routes and filename to the children. */
export function Route({ children, node, params }: RouteProps) {
  const parentSegments = use(RouteSegmentsContext);
  const segments = useMemo(
    () => [...parentSegments, ...node.route.split('/').filter(Boolean)],
    [parentSegments, node.route]
  );
  return (
    <LocalRouteParamsContext.Provider value={params}>
      <RouteSegmentsContext.Provider value={segments}>
        <CurrentRouteContext.Provider value={node}>{children}</CurrentRouteContext.Provider>
      </RouteSegmentsContext.Provider>
    </LocalRouteParamsContext.Provider>
  );
}

export { sortRoutesWithInitial, sortRoutes };
