'use client';

import { createContext, use, useEffect, useMemo, type ReactNode } from 'react';

import type { RouteNode } from '../Route';
import { LocalRouteParamsContext, sortRoutesWithInitial } from '../Route';
import { useIsPreview } from '../link/preview/PreviewRouteContext';
import { getContextKey } from '../matchers';
import {
  NavigationContext,
  NavigationRouteContext,
  type NavigationProp,
  type ParamListBase,
  StackActions,
  useIsFocused,
} from '../react-navigation/native';
import type { RouteReplacement } from '../react-navigation/routers';
import { getValidInitialRoute } from '../routeNode';
import type { Href } from '../types';
import { BlockedRoutesContext, type BlockedRoutes } from './BlockedRoutesContext';

// A guarded route without `redirectTo` maps to `undefined`. It is blocked: the navigator does not
// declare it.
export type GuardedRedirects = Map<string, Href | undefined>;
// The route that replaces a blocked route.
export type GuardFallback = {
  name: string;
  params: object | undefined;
  // Id of the navigator that owns the route.
  navigatorId: string;
  targetRouteContextKey: string;
};
export type ResolvedGuard = { type: 'redirect'; href: Href };
// Per route name; a missing entry means the route is unguarded or blocked.
export type ResolvedGuards = Map<string, ResolvedGuard>;

export const GuardContext = createContext<ResolvedGuards | null>(null);
const GuardFallbackContext = createContext<GuardFallback[]>([]);

export function GuardContextProvider({
  node,
  guardedRedirects,
  children,
}: {
  node: RouteNode | null;
  guardedRedirects: GuardedRedirects;
  children: ReactNode;
}) {
  const parentFallbacks = use(GuardFallbackContext);
  const params = use(LocalRouteParamsContext);
  const guardConfigurationKey = serializeGuardedRedirects(guardedRedirects);
  const { fallbacks, navigatorFallback, resolvedGuards, blockedRoutes } = useMemo(
    () => computeGuardState(node, guardedRedirects, params, parentFallbacks),
    [node, node?.children, node?.contextKey, params, parentFallbacks, guardConfigurationKey]
  );

  return (
    <GuardFallbackContext value={fallbacks}>
      <GuardContext value={resolvedGuards}>
        {/* A route with an href `redirectTo` stays declared and renders its redirect. */}
        {blockedRoutes && !navigatorFallback && !resolvedGuards.size ? (
          <AllRoutesBlocked contextKey={blockedRoutes.contextKey} parentFallback={fallbacks[0]} />
        ) : (
          <BlockedRoutesContext value={blockedRoutes}>{children}</BlockedRoutesContext>
        )}
      </GuardContext>
    </GuardFallbackContext>
  );
}

function computeGuardState(
  node: RouteNode | null,
  guardedRedirects: GuardedRedirects,
  params: object | undefined,
  parentFallbacks: GuardFallback[]
) {
  if (!node) {
    throw new Error(
      'Expo Router could not find the route of this navigator, so it cannot choose a fallback for protected routes. ' +
        'Render the navigator in a `_layout` file. If it is already in a `_layout` file, report this as a bug in Expo Router.'
    );
  }

  const navigatorFallback = getNavigatorFallback(node, guardedRedirects, params);
  const inheritedFallbacks = removeFallbacksTargetingNavigator(parentFallbacks, node);
  const fallbacks = navigatorFallback
    ? [navigatorFallback, ...inheritedFallbacks]
    : inheritedFallbacks;

  return {
    fallbacks,
    navigatorFallback,
    resolvedGuards: resolveGuardRedirects(guardedRedirects),
    blockedRoutes: getBlockedRoutes(node, guardedRedirects, navigatorFallback),
  };
}

function getBlockedRoutes(
  node: RouteNode,
  guardedRedirects: GuardedRedirects,
  navigatorFallback: GuardFallback | undefined
): BlockedRoutes | undefined {
  const blockedNames = Array.from(guardedRedirects)
    .filter(([, redirectTo]) => redirectTo === undefined)
    .map(([name]) => normalizeRouteName(name));
  if (!blockedNames.length) {
    return undefined;
  }
  const fallback: RouteReplacement | undefined = navigatorFallback && {
    name: navigatorFallback.name,
    params: navigatorFallback.params,
  };
  const replacements = new Map<string, RouteReplacement | undefined>();
  for (const name of blockedNames) {
    replacements.set(name, fallback);
    replacements.set(`${name}/index`, fallback);
  }
  return { contextKey: node.contextKey, replacements };
}

// Every route of the navigator is blocked, so the navigator does not render. Its stored state is
// reset when it unmounts. A parent stack pops this layout to the screen below it; otherwise the
// owner of the fallback replaces this layout with the fallback.
function AllRoutesBlocked({
  contextKey,
  parentFallback,
}: {
  contextKey: string;
  parentFallback: GuardFallback | undefined;
}) {
  const navigation = use(NavigationContext);
  const route = use(NavigationRouteContext);
  const isFocused = useIsFocused();
  const isPreview = useIsPreview();
  useEffect(() => {
    if (!isFocused || isPreview) {
      return;
    }
    const parentState = navigation?.getState();
    const routeIndex = parentState?.routes.findIndex((item) => item.key === route?.key) ?? -1;
    if (navigation && route && parentState?.type === 'stack' && routeIndex > 0) {
      navigation.dispatch({ ...StackActions.pop(), source: route.key, target: parentState.key });
    } else if (parentFallback && navigation) {
      dispatchReplaceWithGuardFallback(navigation, parentFallback);
    } else if (__DEV__) {
      console.warn(
        `Every route of the navigator in "app${getContextKey(contextKey)}/_layout" is protected, so the navigator renders nothing. ` +
          'Make at least one route accessible, or protect the layout in its parent layout.'
      );
    }
  }, [contextKey, isFocused, isPreview, navigation, parentFallback, route?.key]);
  return null;
}

export function useResolvedGuard({
  routeName,
}: {
  routeName: string | undefined;
}): ResolvedGuard | undefined {
  const guards = use(GuardContext);
  if (!guards || routeName === undefined) {
    return undefined;
  }

  if (guards.has(routeName)) {
    return guards.get(routeName);
  }

  const normalizedRouteName = normalizeRouteName(routeName);
  return guards.get(normalizedRouteName);
}

// Replaces by route name, not by URL, because a guarded group can share its URL with the fallback.
export function dispatchReplaceWithGuardFallback(
  navigation: Pick<NavigationProp<ParamListBase>, 'getParent'>,
  fallback: GuardFallback
) {
  const owner = navigation.getParent(fallback.navigatorId);
  if (owner) {
    dispatchReplaceInNavigator(owner, owner.getState().key, fallback.name, fallback.params);
  }
}

export function dispatchReplaceInNavigator(
  navigation: Pick<NavigationProp<ParamListBase>, 'dispatch'>,
  navigatorKey: string,
  name: string,
  params: object | undefined
) {
  // Stack, tab, and drawer routers handle `REPLACE`. The target stops other navigators that have
  // a route with the same name from handling it.
  navigation.dispatch({ ...StackActions.replace(name, params), target: navigatorKey });
}

export function normalizeRouteName(routeName: string): string {
  return routeName.replace(/\/index$/, '');
}

function getNavigatorFallback(
  node: RouteNode,
  guardedRedirects: GuardedRedirects,
  params: object | undefined
): GuardFallback | undefined {
  const route = findDefaultRedirectRouteInNavigator(node, guardedRedirects);
  if (!route) {
    return undefined;
  }

  return {
    name: route.route,
    params: Object.keys(params ?? {}).length ? params : undefined,
    navigatorId: getContextKey(node.contextKey),
    targetRouteContextKey: route.contextKey,
  };
}

function removeFallbacksTargetingNavigator(
  fallbacks: GuardFallback[],
  node: RouteNode
): GuardFallback[] {
  // Route identity is required because pathless groups can share the same visible URL.
  return fallbacks.filter((fallback) => fallback.targetRouteContextKey !== node.contextKey);
}

function findDefaultRedirectRouteInNavigator(
  node: RouteNode,
  guardedRedirects: GuardedRedirects
): RouteNode | undefined {
  const anchor = getValidInitialRoute(node);
  const children = [...node.children].sort(sortRoutesWithInitial(anchor?.route));

  if (anchor && !isRouteGuarded(anchor.route, guardedRedirects)) {
    return anchor;
  }

  // A redirect route has no screen to show, so it cannot be the fallback.
  return children.find(
    (child) => child.type !== 'redirect' && !isRouteGuarded(child.route, guardedRedirects)
  );
}

export function isRouteGuarded(routeName: string, guards: ReadonlyMap<string, unknown>): boolean {
  return guards.has(routeName) || guards.has(normalizeRouteName(routeName));
}

export function isRouteBlocked(routeName: string, guards: GuardedRedirects): boolean {
  const name = guards.has(routeName) ? routeName : normalizeRouteName(routeName);
  return guards.has(name) && guards.get(name) === undefined;
}

function resolveGuardRedirects(guardedRedirects: GuardedRedirects): ResolvedGuards {
  const resolvedGuards: ResolvedGuards = new Map();
  for (const [name, redirectTo] of guardedRedirects) {
    if (redirectTo !== undefined) {
      resolvedGuards.set(name, { type: 'redirect', href: redirectTo });
    }
  }
  return resolvedGuards;
}

function serializeGuardedRedirects(guardedRedirects: GuardedRedirects): string {
  return JSON.stringify(Array.from(guardedRedirects.entries()));
}
