'use client';

import { createContext, use, useEffect, useMemo, type ReactNode } from 'react';

import type { RouteNode } from '../Route';
import { LocalRouteParamsContext, sortRoutesWithInitial, useRouteNode } from '../Route';
import { RouterConfigContext } from '../global-state/routerConfigContext';
import { resolveHref } from '../link/href';
import { useIsPreview } from '../link/preview/PreviewRouteContext';
import { getContextKey } from '../matchers';
import { NavigationFocusedRouteStateContext } from '../react-navigation/core/NavigationFocusedRouteStateContext';
import { NavigationStateContext } from '../react-navigation/core/NavigationStateContext';
import {
  NavigationContext,
  NavigationRouteContext,
  type NavigationProp,
  type ParamListBase,
  StackActions,
  useIsFocused,
} from '../react-navigation/native';
import type { RouteReplacement } from '../react-navigation/routers';
import { findRouteNodeByName, getValidInitialRoute } from '../routeNode';
import type { Href } from '../types';
import type { ProtectedProps, ProtectedRedirectRoute } from '../views/Protected';
import { BlockedRoutesContext, type BlockedRoutes } from './BlockedRoutesContext';
import { resolveGuardHref } from './resolveGuardHref';

// The `redirectTo` of the outermost failing guard of each guarded route. A route without
// `redirectTo`, or with a route name of the navigator, is blocked: the navigator does not declare it.
export type GuardedRedirects = Map<string, ProtectedProps['redirectTo']>;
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

export function useResolveGuardedRedirects(guardedRedirects: GuardedRedirects): GuardedRedirects {
  const node = useRouteNode();
  const config = use(RouterConfigContext);
  const ancestry = use(NavigationFocusedRouteStateContext);
  const state = guardedRedirects.size ? use(NavigationStateContext).state : undefined;
  const focusedScreen = state?.routes[state.index ?? 0];
  useWarnLinkRedirects(node, guardedRedirects);

  return useMemo(() => {
    if (!node || !config || !ancestry || !guardedRedirects.size) {
      return guardedRedirects;
    }

    const targets = new Map<string, ProtectedRedirectRoute>();
    for (const [name, redirectTo] of guardedRedirects) {
      const href = getGuardHref(redirectTo, node);
      if (href === undefined) {
        continue;
      }

      const source = findRouteNodeByName(node, name) ?? findRouteNodeByName(node, `${name}/index`);
      if (source) {
        const target = resolveGuardHref(href, source, node, ancestry, focusedScreen, config);
        if (target) {
          targets.set(name, target);
        }
      }
    }
    if (!targets.size) {
      return guardedRedirects;
    }

    const redirects = new Map(guardedRedirects);
    for (const [name, target] of targets) {
      if (canReplaceHrefTarget(target, node, guardedRedirects, targets)) {
        redirects.set(name, target);
      }
    }
    return redirects;
  }, [node, config, ancestry, focusedScreen, guardedRedirects]);
}

// Keep href navigation when a later guard rejects the destination or needs a link of its own.
function canReplaceHrefTarget(
  target: ProtectedRedirectRoute,
  node: RouteNode,
  guards: GuardedRedirects,
  targets: Map<string, ProtectedRedirectRoute>
): boolean {
  const visited = new Set<string>();
  while (isRouteGuarded(target.name, guards)) {
    const name = guards.has(target.name) ? target.name : normalizeRouteName(target.name);
    if (visited.has(name)) {
      return false;
    }
    visited.add(name);
    const next = targets.get(name) ?? getRedirectRoute(guards.get(name), node);
    if (!next) {
      return false;
    }
    target = next;
  }
  return true;
}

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
  // A route with an href `redirectTo` stays declared and renders its redirect.
  const areAllRoutesBlocked = !!blockedRoutes && !navigatorFallback && !resolvedGuards.size;

  return (
    <GuardFallbackContext value={fallbacks}>
      <GuardContext value={resolvedGuards}>
        {areAllRoutesBlocked ? (
          <AllRoutesBlocked contextKey={blockedRoutes.contextKey} parentFallback={fallbacks[0]} />
        ) : (
          <BlockedRoutesContext value={blockedRoutes}>{children}</BlockedRoutesContext>
        )}
      </GuardContext>
    </GuardFallbackContext>
  );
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
      navigation.dispatch({
        ...StackActions.pop(),
        source: route.key,
        target: parentState.key,
      });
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
  // Drop the parent fallbacks that point at this layout. Route identity is required because
  // pathless groups can share the same visible URL.
  const inheritedFallbacks = parentFallbacks.filter(
    (fallback) => fallback.targetRouteContextKey !== node.contextKey
  );
  const fallbacks = navigatorFallback
    ? [navigatorFallback, ...inheritedFallbacks]
    : inheritedFallbacks;

  return {
    fallbacks,
    navigatorFallback,
    resolvedGuards: resolveGuardRedirects(node, guardedRedirects),
    blockedRoutes: getBlockedRoutes(node, guardedRedirects, navigatorFallback),
  };
}

function getBlockedRoutes(
  node: RouteNode,
  guardedRedirects: GuardedRedirects,
  navigatorFallback: GuardFallback | undefined
): BlockedRoutes | undefined {
  const blockedNames = Array.from(guardedRedirects.keys()).filter((name) =>
    isRouteBlocked(name, guardedRedirects, node)
  );
  if (!blockedNames.length) {
    return undefined;
  }
  const fallback: RouteReplacement | undefined = navigatorFallback && {
    name: navigatorFallback.name,
    params: navigatorFallback.params,
  };
  const replacements = new Map<string, RouteReplacement | undefined>();
  for (const name of blockedNames) {
    const replacement = resolveReplacement(name, node, guardedRedirects, fallback);
    const normalizedName = normalizeRouteName(name);
    replacements.set(normalizedName, replacement);
    replacements.set(`${normalizedName}/index`, replacement);
  }
  return { contextKey: node.contextKey, replacements };
}

export function isRouteBlocked(
  routeName: string,
  guards: GuardedRedirects,
  node: RouteNode | null
): boolean {
  const name = guards.has(routeName) ? routeName : normalizeRouteName(routeName);
  if (!guards.has(name)) {
    return false;
  }
  const redirectTo = guards.get(name);
  return redirectTo === undefined || (node !== null && !!getRedirectRoute(redirectTo, node));
}

// Follows `redirectTo` route names until it reaches a route that is not blocked.
function resolveReplacement(
  blockedName: string,
  node: RouteNode,
  guardedRedirects: GuardedRedirects,
  fallback: RouteReplacement | undefined
): RouteReplacement | undefined {
  const visited = [normalizeRouteName(blockedName)];
  let target = getRedirectRoute(getGuardRedirect(blockedName, guardedRedirects), node);
  while (target) {
    const targetName = normalizeRouteName(target.name);
    if (visited.includes(targetName)) {
      throw new Error(
        `The \`redirectTo\` route names of the \`Protected\` components in "app${getContextKey(node.contextKey)}/_layout" form a loop: ${[...visited, targetName].join(' -> ')}. ` +
          'Change one `redirectTo` to a route that is not protected.'
      );
    }
    if (!isRouteBlocked(target.name, guardedRedirects, node)) {
      return { ...target, redirect: true };
    }
    visited.push(targetName);
    target = getRedirectRoute(getGuardRedirect(target.name, guardedRedirects), node);
  }
  return fallback;
}

function getGuardRedirect(routeName: string, guardedRedirects: GuardedRedirects) {
  return guardedRedirects.get(routeName) ?? guardedRedirects.get(normalizeRouteName(routeName));
}

export function isProtectedRedirectRoute(
  redirectTo: NonNullable<ProtectedProps['redirectTo']>
): redirectTo is ProtectedRedirectRoute {
  return typeof redirectTo === 'object' && 'name' in redirectTo;
}

// The route of the navigator that `redirectTo` names. A string that is not a route name of the
// navigator is an href.
function getRedirectRoute(
  redirectTo: ProtectedProps['redirectTo'],
  node: RouteNode
): RouteReplacement | undefined {
  if (redirectTo === undefined) {
    return undefined;
  }
  const name = isProtectedRedirectRoute(redirectTo)
    ? redirectTo.name
    : typeof redirectTo === 'string'
      ? redirectTo
      : undefined;
  // An href object is a link, never a route name.
  if (name === undefined) {
    return undefined;
  }
  const route = node.children.find(
    (child) => child.route === name || child.route === `${name}/index`
  );
  if (isProtectedRedirectRoute(redirectTo) && !route) {
    throw new Error(
      `The \`redirectTo\` of a \`Protected\` component in "app${getContextKey(node.contextKey)}/_layout" names the route "${redirectTo.name}", but the navigator has no route with this name. ` +
        'Use the name of a route in the same layout, such as "index" or "profile/[id]".'
    );
  }
  return (
    route && {
      name: route.route,
      params: isProtectedRedirectRoute(redirectTo) ? redirectTo.params : undefined,
    }
  );
}

function getGuardHref(
  redirectTo: ProtectedProps['redirectTo'],
  node: RouteNode
): string | undefined {
  if (
    redirectTo === undefined ||
    isProtectedRedirectRoute(redirectTo) ||
    getRedirectRoute(redirectTo, node)
  ) {
    return undefined;
  }
  return resolveHref(redirectTo);
}

// Layout and link pairs that already printed the deprecation warning.
const warnedLinkRedirects = new Set<string>();

function useWarnLinkRedirects(node: RouteNode | null, guardedRedirects: GuardedRedirects) {
  useEffect(() => {
    if (!__DEV__ || !node) {
      return;
    }
    for (const redirectTo of guardedRedirects.values()) {
      const href = getGuardHref(redirectTo, node);
      if (href === undefined) {
        continue;
      }
      const warningKey = `${node.contextKey}\0${href}`;
      if (warnedLinkRedirects.has(warningKey)) {
        continue;
      }
      warnedLinkRedirects.add(warningKey);
      console.warn(
        `The \`redirectTo\` "${href}" of a \`Protected\` component in "app${getContextKey(node.contextKey)}/_layout" is a link. ` +
          'A link in `redirectTo` is deprecated and will be removed in the future. ' +
          'Use the name of a route in the same layout, or remove `redirectTo` to block the route.'
      );
    }
  }, [node, guardedRedirects]);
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
  navigation.dispatch({
    ...StackActions.replace(name, params),
    target: navigatorKey,
  });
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

function resolveGuardRedirects(
  node: RouteNode,
  guardedRedirects: GuardedRedirects
): ResolvedGuards {
  const resolvedGuards: ResolvedGuards = new Map();
  for (const [name, redirectTo] of guardedRedirects) {
    if (redirectTo !== undefined && !isRouteBlocked(name, guardedRedirects, node)) {
      // A blocked route is not an href, so only an href reaches this point.
      resolvedGuards.set(name, { type: 'redirect', href: redirectTo as Href });
    }
  }
  return resolvedGuards;
}

function serializeGuardedRedirects(guardedRedirects: GuardedRedirects): string {
  return JSON.stringify(Array.from(guardedRedirects.entries()));
}
