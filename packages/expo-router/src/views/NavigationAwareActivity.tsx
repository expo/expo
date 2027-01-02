'use client';
import { use, type ReactNode } from 'react';

import { useRouteNode, type RouteNode } from '../Route';
import { CompositionActivityScope } from '../fork/native-stack/composition-options';
import { useNavigationState, useRoute } from '../react-navigation/native';
import { ActivityContents } from './ActivityContents';
import {
  AncestorHiddenContext,
  countScreensAbove,
  IsUncoveredContext,
  OverlayRouteKeysContext,
  useActivityThreshold,
} from './NavigationActivityContext';

export type ActivityMode = 'visible' | 'hidden';

/**
 * @internal
 */
export function useActivityMode(hideWhenNestedAtLevel = 2): ActivityMode {
  const route = useRoute();
  const isUncovered = use(IsUncoveredContext);
  const overlayRouteKeys = use(OverlayRouteKeysContext);
  const screensAbove = useNavigationState((state) =>
    countScreensAbove(state, route.key, overlayRouteKeys)
  );

  return hideWhenNestedAtLevel <= 1
    ? isUncovered
      ? 'visible'
      : 'hidden'
    : screensAbove >= hideWhenNestedAtLevel
      ? 'hidden'
      : 'visible';
}

/**
 * Wraps the screen contents in a React `Activity` that hides once the screen is buried deep enough
 * in the stack. Modals and sheets that leave the screen visible do not count. Hiding runs effect
 * cleanups and releases resources, but keeps React state, so the screen looks unchanged when the
 * user navigates back to it.
 *
 * Must be rendered inside a screen component.
 *
 * @param hideWhenNestedAtLevel How many screens must sit above this one before it hides. `1` hides
 * the screen as soon as another screen covers it, which also works in tabs and drawers. Defaults
 * to `2`.
 *
 * > **Note:** This API is unstable and may change or be removed in any release.
 */
export function NavigationAwareActivity({
  hideWhenNestedAtLevel = 2,
  children,
}: {
  hideWhenNestedAtLevel?: number;
  children: ReactNode;
}) {
  const routeNode = useRouteNode();

  if (routeNode?.type !== 'route') {
    throw new Error('NavigationAwareActivity must be rendered inside a screen component.');
  }

  return (
    <NavigationAwareScreenActivity hideWhenNestedAtLevel={hideWhenNestedAtLevel}>
      {children}
    </NavigationAwareScreenActivity>
  );
}

function NavigationAwareScreenActivity({
  hideWhenNestedAtLevel,
  forceHidden,
  children,
}: {
  hideWhenNestedAtLevel: number | undefined;
  forceHidden?: boolean;
  children: ReactNode;
}) {
  // `Infinity` never hides the route by depth, so only `forceHidden` applies.
  const mode = useActivityMode(hideWhenNestedAtLevel ?? Infinity);
  const hidden = forceHidden === true || mode === 'hidden';

  return (
    <ActivityContents mode={hidden ? 'hidden' : 'visible'}>
      <CompositionActivityScope>{children}</CompositionActivityScope>
    </ActivityContents>
  );
}

function LayoutAncestorHiddenProvider({
  hideWhenNestedAtLevel,
  ancestorHidden,
  children,
}: {
  hideWhenNestedAtLevel: number | undefined;
  ancestorHidden: boolean | undefined;
  children: ReactNode;
}) {
  const mode = useActivityMode(hideWhenNestedAtLevel ?? Infinity);
  const hidden = ancestorHidden === true || mode === 'hidden';

  return (
    // Keep `undefined` when nothing can hide this subtree, so routes below skip the Activity wrapper.
    <AncestorHiddenContext value={hideWhenNestedAtLevel === undefined ? ancestorHidden : hidden}>
      {children}
    </AncestorHiddenContext>
  );
}

/**
 * @internal
 * Hides a route when its navigator or an ancestor navigator hides it.
 */
export function RouteActivity({
  type,
  children,
}: {
  type: RouteNode['type'];
  children: ReactNode;
}) {
  const activityThreshold = useActivityThreshold();
  const ancestorHidden = use(AncestorHiddenContext);

  if (type === 'layout') {
    return (
      <LayoutAncestorHiddenProvider
        hideWhenNestedAtLevel={activityThreshold}
        ancestorHidden={ancestorHidden}>
        {children}
      </LayoutAncestorHiddenProvider>
    );
  }

  if (type === 'route' && (activityThreshold !== undefined || ancestorHidden !== undefined)) {
    return (
      <NavigationAwareScreenActivity
        hideWhenNestedAtLevel={activityThreshold}
        forceHidden={ancestorHidden}>
        {children}
      </NavigationAwareScreenActivity>
    );
  }

  return children;
}
