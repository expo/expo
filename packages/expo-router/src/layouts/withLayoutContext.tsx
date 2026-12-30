import type {
  ComponentProps,
  ComponentType,
  ForwardRefExoticComponent,
  PropsWithoutRef,
  ReactNode,
  RefAttributes,
} from 'react';
import { Children, forwardRef, useMemo } from 'react';

import { useContextKey, useRouteNode } from '../Route';
import { resolveHref } from '../link/href';
import { isNativeTabTrigger, convertTabPropsToOptions } from '../native-tabs/NativeTabTrigger';
import type { EventMapBase, NavigationState } from '../react-navigation/native';
import type { PickPartial } from '../types';
import type { ScreenProps } from '../useScreens';
import { useSortedScreens } from '../useScreens';
import { shouldLinkExternally } from '../utils/url';
import { isProtectedReactElement, Protected, type ProtectedProps } from '../views/Protected';
import { isScreen, Screen } from '../views/Screen';
import {
  GuardContextProvider,
  isProtectedRedirectRoute,
  normalizeRouteName,
  type GuardedRedirects,
} from './GuardContext';

export function useFilterScreenChildren<
  TOptions extends object = Record<string, any>,
  TState extends NavigationState = NavigationState,
  TEventMap extends EventMapBase = EventMapBase,
>(
  children: ReactNode,
  {
    isCustomNavigator,
    contextKey,
  }: {
    isCustomNavigator?: boolean;
    /** Used for sending developer hints */
    contextKey?: string;
  } = {}
) {
  return useMemo(() => {
    const customChildren: any[] = [];

    const screens: (ScreenProps<TOptions, TState, TEventMap> & { name: string })[] = [];
    const guardedRedirects: GuardedRedirects = new Map();
    const rejectHandlers = new Map<string, ProtectedProps['onReject']>();

    function flattenChild(
      child: ReactNode,
      exclude = false,
      redirectTo?: ProtectedProps['redirectTo'],
      onReject?: ProtectedProps['onReject']
    ) {
      if (isScreen(child, contextKey)) {
        screens.push(child.props as ScreenProps<TOptions, TState, TEventMap> & { name: string });
        if (exclude) {
          guardedRedirects.set(child.props.name, redirectTo);
          rejectHandlers.set(normalizeRouteName(child.props.name), onReject);
        }
        return;
      }

      if (isNativeTabTrigger(child, contextKey)) {
        const options = convertTabPropsToOptions(child.props);
        screens.push({
          ...child.props,
          options: exclude ? { ...options, hidden: true } : options,
        } as ScreenProps<TOptions, TState, TEventMap> & { name: string });
        if (exclude) {
          guardedRedirects.set(child.props.name, redirectTo);
          rejectHandlers.set(normalizeRouteName(child.props.name), onReject);
        }
        return;
      }

      if (isProtectedReactElement(child)) {
        const protectedRedirectTo = child.props.redirectTo;
        if (
          protectedRedirectTo !== undefined &&
          !isProtectedRedirectRoute(protectedRedirectTo) &&
          shouldLinkExternally(resolveHref(protectedRedirectTo))
        ) {
          throw new Error(
            `\`Protected\` in "app${contextKey}/_layout" requires an app route for \`redirectTo\`. ` +
              'Open external URLs with `Linking.openURL`.'
          );
        }
        // The outermost failing guard decides the redirect and the callback, so inner guards are
        // not read.
        const guardFails = !exclude && !child.props.guard;
        const excludeChildren = exclude || guardFails;
        const childRedirectTo = guardFails ? child.props.redirectTo : redirectTo;
        const childOnReject = guardFails ? child.props.onReject : onReject;
        Children.forEach(child.props.children, (protectedChild) => {
          flattenChild(protectedChild, excludeChildren, childRedirectTo, childOnReject);
        });
        return;
      }

      if (isCustomNavigator) {
        customChildren.push(child);
        return null;
      }

      console.warn(
        `Layout children must be of type Screen, all other children are ignored. To use custom children, create a custom <Layout />. Update Layout Route at: "app${contextKey}/_layout"`
      );

      return null;
    }

    Children.forEach(children, (child) => flattenChild(child));

    // Add an assertion for development
    if (process.env.NODE_ENV !== 'production') {
      // Assert if names are not unique
      const screenNames =
        screens?.map(
          (screen) => screen && typeof screen === 'object' && 'name' in screen && screen.name
        ) ?? [];
      const allNames = screenNames.map((name) =>
        typeof name === 'string' ? normalizeRouteName(name) : name
      );
      if (new Set(allNames).size !== allNames.length) {
        throw new Error('Screen names must be unique: ' + allNames);
      }
    }

    return {
      screens,
      children: customChildren,
      guardedRedirects,
      rejectHandlers,
    };
  }, [children]);
}

/**
 * Returns a navigator that automatically injects matched routes and renders nothing when there are no children.
 * Return type with `children` prop optional.
 * 
 * Enables use of other built-in React Navigation navigators and other navigators built with the React Navigation custom navigator API.
 *
 * @deprecated Use `integrateWithRouter` instead.
 *
 * @param Nav - The navigator component to wrap.
 * @param processScreens - A function that processes the screens before passing them to the navigator.
 * It must preserve every screen name exactly once because guards are associated with the original
 * screen names.
 *
 *  @example
 * ```tsx app/_layout.tsx
 * import { ParamListBase, TabNavigationState } from "@react-navigation/native";
 * import {
 *   createMaterialTopTabNavigator,
 *   MaterialTopTabNavigationOptions,
 *   MaterialTopTabNavigationEventMap,
 * } from "@react-navigation/material-top-tabs";
 * import { withLayoutContext } from "expo-router";
 * 
 * const MaterialTopTabs = createMaterialTopTabNavigator();
 * 
 * const ExpoRouterMaterialTopTabs = withLayoutContext<
 *   MaterialTopTabNavigationOptions,
 *   typeof MaterialTopTabs.Navigator,
 *   TabNavigationState<ParamListBase>,
 *   MaterialTopTabNavigationEventMap
 * >(MaterialTopTabs.Navigator);

 * export default function TabLayout() {
 *   return <ExpoRouterMaterialTopTabs />;
 * }
 * ```
 */
export function withLayoutContext<
  TOptions extends object = Record<string, any>,
  T extends ComponentType<any> = ComponentType<any>,
  TState extends NavigationState = NavigationState,
  TEventMap extends EventMapBase = EventMapBase,
>(
  Nav: T,
  processScreens?: (
    screens: (ScreenProps<TOptions, TState, TEventMap> & { name: string })[]
  ) => (ScreenProps<TOptions, TState, TEventMap> & { name: string })[]
) {
  return Object.assign(
    forwardRef(({ children: userDefinedChildren, ...props }: any, ref) => {
      const contextKey = useContextKey();
      const node = useRouteNode();

      const { screens, guardedRedirects, rejectHandlers } = useFilterScreenChildren<
        TOptions,
        TState,
        TEventMap
      >(userDefinedChildren, { contextKey });

      const screenNames =
        processScreens && process.env.NODE_ENV !== 'production'
          ? new Set(screens.map(({ name }) => name))
          : undefined;

      const processed = processScreens ? processScreens(screens ?? []) : screens;

      if (screenNames && processed) {
        const processedNames = processed.map(({ name }) => name);
        if (
          processedNames.length !== screenNames.size ||
          new Set(processedNames).size !== screenNames.size ||
          !processedNames.every((name) => screenNames.has(name))
        ) {
          throw new Error(
            '`processScreens` must not add, remove, rename, or duplicate screens. ' +
              `Received: ${JSON.stringify(processedNames)}. ` +
              `Expected: ${JSON.stringify([...screenNames])}.`
          );
        }
      }

      const sorted = useSortedScreens(processed ?? [], guardedRedirects);

      return (
        <GuardContextProvider
          node={node}
          guardedRedirects={guardedRedirects}
          rejectHandlers={rejectHandlers}>
          {/* The navigator throws when it has no screens. */}
          {sorted.length ? <Nav {...props} id={contextKey} ref={ref} children={sorted} /> : null}
        </GuardContextProvider>
      );
    }),
    {
      Screen,
      Protected,
    }
  ) as ForwardRefExoticComponent<
    PropsWithoutRef<PickPartial<ComponentProps<T>, 'children'>> & RefAttributes<unknown>
  > & {
    Screen: (props: ScreenProps<TOptions, TState, TEventMap>) => null;
    Protected: typeof Protected;
  };
}
