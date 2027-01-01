'use client';

import * as React from 'react';
import { createContext, use, useMemo, useState, type PropsWithChildren } from 'react';

import { IsPreloadedContext } from '../react-navigation/core/IsPreloadedContext';
import { useClientLayoutEffect } from '../react-navigation/core/useClientLayoutEffect';
import type { NavigationAction } from '../react-navigation/routers';

type RemovalEventType = 'removePrevented' | 'removed';
type RemovalEventEmitter = (type: RemovalEventType, action: NavigationAction) => void;
type RouteRemovalEventEmitter = (
  routeKey: string,
  type: RemovalEventType,
  action: NavigationAction
) => void;
type RemovalEventEmitterRegistry = {
  registerRouteEmitter: (routeKey: string, emitter: RemovalEventEmitter) => void;
  unregisterRouteEmitter: (routeKey: string, emitter: RemovalEventEmitter) => void;
  emitRemovalEvent: (routeKey: string, type: RemovalEventType, action: NavigationAction) => void;
};

/** Provides the route keys that currently prevent removal across the navigation tree. */
export const GlobalRoutesWithRemovalPreventedContext = createContext<
  ReadonlySet<string> | undefined
>(undefined);

/** Publishes whether a route currently prevents removal. */
const GlobalRouteRemovalPreventionSetterContext = createContext<
  ((routeKey: string, id: string, isPrevented: boolean) => void) | null
>(null);

/** Registers route emitters and delivers their post-commit removal events. */
export const GlobalRemovalEventEmitterRegistryContext =
  createContext<RemovalEventEmitterRegistry | null>(null);

/** Registers independent prevention requests with the nearest route provider. */
export const ScreenRemovalPreventionSetterContext = createContext<
  ((id: string, isPrevented: boolean, preventInPreloadedRoutes?: boolean) => void) | undefined
>(undefined);

function RemovalEventEmitterRegistryProvider({ children }: PropsWithChildren) {
  const registrations = React.useRef(new Map<string, { emitter: RemovalEventEmitter }>());
  const emitterRegistry = useMemo<RemovalEventEmitterRegistry>(
    () => ({
      registerRouteEmitter(routeKey, emitter) {
        registrations.current.set(routeKey, { emitter });
      },
      unregisterRouteEmitter(routeKey, emitter) {
        // Route providers unmount before post-commit `removed` delivery. Keep this emitter through
        // the current task, unless the route has been registered again. Compare registrations, not
        // only emitters, because StrictMode effect replay registers the same emitter again.
        const registration = registrations.current.get(routeKey);
        if (registration?.emitter !== emitter) {
          return;
        }
        queueMicrotask(() => {
          if (registrations.current.get(routeKey) === registration) {
            registrations.current.delete(routeKey);
          }
        });
      },
      emitRemovalEvent(routeKey, type, action) {
        registrations.current.get(routeKey)?.emitter(type, action);
      },
    }),
    []
  );

  return (
    <GlobalRemovalEventEmitterRegistryContext.Provider value={emitterRegistry}>
      {children}
    </GlobalRemovalEventEmitterRegistryContext.Provider>
  );
}

function RoutesWithRemovalPreventedProvider({ children }: PropsWithChildren) {
  const [preventedRoutes, setPreventedRoutes] = useState<ReadonlyMap<string, ReadonlySet<string>>>(
    () => new Map()
  );
  const preventionSetter = React.useCallback(
    (routeKey: string, id: string, isPrevented: boolean) => {
      setPreventedRoutes((previous) => {
        const previousIds = previous.get(routeKey) ?? new Set();
        if (previousIds.has(id) === isPrevented) {
          return previous;
        }
        const nextIds = new Set(previousIds);
        if (isPrevented) {
          nextIds.add(id);
        } else {
          nextIds.delete(id);
        }
        const next = new Map(previous);
        if (nextIds.size > 0) {
          next.set(routeKey, nextIds);
        } else {
          next.delete(routeKey);
        }
        return next;
      });
    },
    []
  );
  const preventedRouteKeys = useMemo(() => new Set(preventedRoutes.keys()), [preventedRoutes]);

  return (
    <GlobalRouteRemovalPreventionSetterContext.Provider value={preventionSetter}>
      <GlobalRoutesWithRemovalPreventedContext.Provider value={preventedRouteKeys}>
        {children}
      </GlobalRoutesWithRemovalPreventedContext.Provider>
    </GlobalRouteRemovalPreventionSetterContext.Provider>
  );
}

/** Owns the global prevented-route list and route removal-event registry. */
export function RemovalPreventionProvider({ children }: PropsWithChildren) {
  return (
    <RemovalEventEmitterRegistryProvider>
      <RoutesWithRemovalPreventedProvider>{children}</RoutesWithRemovalPreventedProvider>
    </RemovalEventEmitterRegistryProvider>
  );
}

function useRegisterRouteEmitter(routeKey: string, emitRemovalEvent?: RouteRemovalEventEmitter) {
  const emitterRegistry = use(GlobalRemovalEventEmitterRegistryContext);
  const routeEmitter = React.useCallback<RemovalEventEmitter>(
    (type, action) => emitRemovalEvent?.(routeKey, type, action),
    [emitRemovalEvent, routeKey]
  );

  useClientLayoutEffect(() => {
    if (!emitRemovalEvent || !emitterRegistry) {
      return;
    }
    emitterRegistry.registerRouteEmitter(routeKey, routeEmitter);
    return () => emitterRegistry.unregisterRouteEmitter(routeKey, routeEmitter);
  }, [emitRemovalEvent, emitterRegistry, routeEmitter, routeKey]);
}

function useRouteRemovalPreventionSetter(routeKey: string) {
  const preventionSetter = use(GlobalRouteRemovalPreventionSetterContext);
  const parentPreventionSetter = use(ScreenRemovalPreventionSetterContext);
  const isPreloaded = use(IsPreloadedContext);
  return React.useCallback(
    (id: string, isPrevented: boolean, preventInPreloadedRoutes = false) => {
      if (isPreloaded && !preventInPreloadedRoutes) {
        return;
      }
      preventionSetter?.(routeKey, id, isPrevented);
      parentPreventionSetter?.(`${routeKey}:${id}`, isPrevented, preventInPreloadedRoutes);
    },
    [isPreloaded, parentPreventionSetter, preventionSetter, routeKey]
  );
}

/** Binds prevention requests and removal events to one route. */
export function PreventRemovalProvider({
  routeKey,
  emitRemovalEvent,
  children,
}: PropsWithChildren<{
  routeKey: string;
  emitRemovalEvent?: RouteRemovalEventEmitter;
}>) {
  useRegisterRouteEmitter(routeKey, emitRemovalEvent);
  const setPrevented = useRouteRemovalPreventionSetter(routeKey);

  return (
    <ScreenRemovalPreventionSetterContext.Provider value={setPrevented}>
      {children}
    </ScreenRemovalPreventionSetterContext.Provider>
  );
}

export function useRoutesWithRemovalPrevented() {
  return use(GlobalRoutesWithRemovalPreventedContext) ?? EMPTY_SET;
}

const EMPTY_SET: ReadonlySet<string> = new Set();
