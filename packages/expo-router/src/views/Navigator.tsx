// Copyright © 2024 650 Industries.
'use client';

import * as React from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenErrorBoundaryContext, useContextKey, useRouteNode } from '../Route';
import { GuardContextProvider } from '../layouts/GuardContext';
import { StackRouter } from '../layouts/stack-router';
import { useFilterScreenChildren, withLayoutContext } from '../layouts/withLayoutContext';
import { useNavigationBuilder } from '../react-navigation/core/useNavigationBuilder';
import type {
  ParamListBase,
  RouterFactory,
  StackNavigationState,
  StackRouterOptions,
} from '../react-navigation/native';
import { getValidInitialRouteName } from '../routeNode';
import type { StandardRouterNavigatorProps } from '../standard-navigation/types';
import { useSortedScreens } from '../useScreens';
import { Screen } from './Screen';
import type { ErrorBoundaryProps } from './Try';

export type NavigatorContextValue = ReturnType<typeof useNavigationBuilder> & {
  contextKey: string;
  router: RouterFactory<any, any, any>;
};

export const NavigatorContext = React.createContext<NavigatorContextValue | null>(null);

if (process.env.NODE_ENV !== 'production') {
  NavigatorContext.displayName = 'NavigatorContext';
}

type UseNavigationBuilderRouter = Parameters<typeof useNavigationBuilder>[0];
type UseNavigationBuilderOptions = Parameters<typeof useNavigationBuilder>[1];

export type NavigatorProps<T extends UseNavigationBuilderRouter> = {
  screenOptions?: UseNavigationBuilderOptions['screenOptions'];
  children?: UseNavigationBuilderOptions['children'];
  activityEnabled?: UseNavigationBuilderOptions['activityEnabled'];
  /**
   * Number of screens above a route that hides its content when `activityEnabled` is `true`.
   * @default 2
   */
  activityDefaultThreshold?: number;
  router?: T;
  routerOptions?: Omit<Parameters<T>[0], 'initialRouteName'>;
  /** A component to render when an individual screen in this navigator throws an error. */
  unstable_screenErrorBoundary?: React.ComponentType<ErrorBoundaryProps>;
};

// TODO(@ubax): Update docs/pages/router/migrate/from-react-navigation.mdx:387 for the removed prop.

/**
 * An unstyled custom navigator. Good for basic web layouts.
 *
 * @hidden
 */
export function Navigator<T extends UseNavigationBuilderRouter = typeof StackRouter>({
  children,
  ...props
}: NavigatorProps<T>) {
  const contextKey = useContextKey();
  const node = useRouteNode();

  // A custom navigator can have a mix of Screen and other components (like a Slot inside a View)
  const {
    screens,
    children: nonScreenChildren,
    guardedRedirects,
  } = useFilterScreenChildren(children, {
    isCustomNavigator: true,
    contextKey,
  });

  const sortedScreens = useSortedScreens(screens ?? [], guardedRedirects);

  // useNavigationBuilder requires at least one screen to be defined otherwise it will throw.
  if (!sortedScreens.length && !guardedRedirects.size) {
    console.warn(`Navigator at "${contextKey}" has no children.`);
    return null;
  }

  return (
    <GuardContextProvider node={node} guardedRedirects={guardedRedirects}>
      {sortedScreens.length ? (
        <NavigatorContent {...props} sortedScreens={sortedScreens}>
          {nonScreenChildren}
        </NavigatorContent>
      ) : null}
    </GuardContextProvider>
  );
}

// A separate component, so `useNavigationBuilder` runs inside `GuardContextProvider` and reads the
// routes that failing guards block.
function NavigatorContent<T extends UseNavigationBuilderRouter>({
  screenOptions,
  children,
  activityEnabled,
  activityDefaultThreshold = 2,
  router,
  routerOptions,
  unstable_screenErrorBoundary,
  sortedScreens,
}: Omit<NavigatorProps<T>, 'children'> & {
  children: React.ReactNode;
  sortedScreens: React.ReactNode[];
}) {
  const contextKey = useContextKey();
  const node = useRouteNode();

  router ||= StackRouter as unknown as T;

  const navigation = useNavigationBuilder(
    router,
    {
      // Used for getting the parent with navigation.getParent('/normalized/path')
      ...routerOptions,
      id: contextKey,
      children: sortedScreens,
      activityEnabled,
      screenOptions,
      initialRouteName: getValidInitialRouteName(node),
    },
    { activityDefaultThreshold }
  );

  return (
    <NavigatorContext.Provider
      value={{
        ...navigation,
        contextKey,
        router,
      }}>
      {unstable_screenErrorBoundary ? (
        <ScreenErrorBoundaryContext value={unstable_screenErrorBoundary}>
          {children}
        </ScreenErrorBoundaryContext>
      ) : (
        children
      )}
    </NavigatorContext.Provider>
  );
}

/**
 * @hidden
 */
export function useNavigatorContext() {
  const context = React.use(NavigatorContext);
  if (!context) {
    throw new Error('useNavigatorContext must be used within a <Navigator />');
  }
  return context;
}

type SlotNavigatorProps = StandardRouterNavigatorProps<
  StackNavigationState<ParamListBase>,
  Record<string, any>,
  Record<string, never>,
  object,
  StackRouterOptions
>;

function SlotNavigator({
  unstable_screenErrorBoundary,
  ref: _ref,
  ...options
}: SlotNavigatorProps & { ref?: unknown }) {
  const routeNode = useRouteNode();
  const { state, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, {
    ...options,
    initialRouteName: getValidInitialRouteName(routeNode),
  });

  const focusedRoute = state.routes[state.index];
  const content = (
    <NavigationContent>
      {focusedRoute ? descriptors[focusedRoute.key]?.render() : null}
    </NavigationContent>
  );
  return unstable_screenErrorBoundary ? (
    <ScreenErrorBoundaryContext value={unstable_screenErrorBoundary}>
      {content}
    </ScreenErrorBoundaryContext>
  ) : (
    content
  );
}

const RouterSlot = withLayoutContext(SlotNavigator);

/**
 * Renders the currently selected content.
 *
 * There are actually two different implementations of `<Slot/>`:
 *  - Used inside a `_layout` as the `Navigator`
 *  - Used inside a `Navigator` as the content
 *
 * Since a custom `Navigator` will set the `NavigatorContext.contextKey` to
 * the current `_layout`, you can use this to determine if you are inside
 * a custom navigator or not.
 */
export function Slot(
  props: Omit<NavigatorProps<any>, 'children' | 'activityEnabled' | 'activityDefaultThreshold'> & {
    activityEnabled?: boolean;
  }
) {
  const contextKey = useContextKey();
  const context = React.use(NavigatorContext);

  if (context?.contextKey !== contextKey) {
    // The _layout has changed since the last navigator
    return <RouterSlot {...props} />;
  }

  /*
   * The user has defined a custom navigator
   * <Navigator><Slot /></Navigator>
   */
  return <NavigatorSlot />;
}

/**
 * Render the current navigator content.
 */
function NavigatorSlot() {
  const context = useNavigatorContext();

  const { state, descriptors } = context;
  const focusedRouteKey = state.routes[state.index]?.key;

  return focusedRouteKey ? (descriptors[focusedRouteKey]?.render() ?? null) : null;
}

/**
 * The default navigator for the app when no root _layout is provided.
 */
export function DefaultNavigator() {
  if (process.env.EXPO_OS === 'android') {
    return <RouterSlot />;
  }
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <RouterSlot />
    </SafeAreaView>
  );
}

Navigator.Slot = NavigatorSlot;
Navigator.useContext = useNavigatorContext;

/** Used to configure route settings. */
Navigator.Screen = Screen;
