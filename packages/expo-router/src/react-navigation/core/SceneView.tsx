'use client';
import * as React from 'react';
import { use } from 'react';

import { PreventRemovalProvider } from '../../global-state/removalPrevention';
import type {
  NavigationAction,
  NavigationState,
  ParamListBase,
  PartialState,
  Route,
} from '../routers';
import { EnsureSingleNavigator } from './EnsureSingleNavigator';
import { IsPreloadedContext } from './IsPreloadedContext';
import {
  type FocusedRouteState,
  NavigationFocusedRouteStateContext,
} from './NavigationFocusedRouteStateContext';
import { NavigationStateContext } from './NavigationStateContext';
import { PreloadedNavigatorTypesContext } from './PreloadedNavigatorTypesContext';
import { StaticContainer } from './StaticContainer';
import type { NavigationProp, RouteConfigComponent } from './types';
import { useOptionsGetters } from './useOptionsGetters';

type Props<State extends NavigationState, ScreenOptions extends object> = {
  screen: RouteConfigComponent<ParamListBase, string> & { name: string };
  navigation: NavigationProp<ParamListBase, string, string | undefined, State, ScreenOptions>;
  route: Route<string>;
  navigatorType: State['type'];
  routeState: NavigationState | PartialState<NavigationState> | undefined;
  options: object;
  clearOptions: () => void;
  emitRemovalEvent: (
    routeKey: string,
    type: 'removePrevented' | 'removed',
    action: NavigationAction
  ) => void;
};

/**
 * Component which takes care of rendering the screen for a route.
 * It provides all required contexts and applies optimizations when applicable.
 */
export function SceneView<State extends NavigationState, ScreenOptions extends object>({
  screen,
  route,
  navigatorType,
  navigation,
  routeState,
  options,
  clearOptions,
  emitRemovalEvent,
}: Props<State, ScreenOptions>) {
  const { addOptionsGetter } = useOptionsGetters({
    key: route.key,
    options,
  });

  // Clear options set by this screen when it is unmounted
  React.useEffect(() => {
    return clearOptions;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parentFocusedRouteState = use(NavigationFocusedRouteStateContext);
  const isPreloaded = use(IsPreloadedContext) || route.isPreloaded === true;
  const parentPreloadedTypes = use(PreloadedNavigatorTypesContext);
  const preloadedTypes = React.useMemo(
    () =>
      route.isPreloaded === true && navigatorType
        ? [...parentPreloadedTypes, navigatorType]
        : parentPreloadedTypes,
    [navigatorType, parentPreloadedTypes, route.isPreloaded]
  );

  const focusedRouteState = React.useMemo(() => {
    const state: FocusedRouteState = {
      routes: [
        {
          key: route.key,
          name: route.name,
          params: route.params,
          path: route.path,
        },
      ],
    };

    // Add our state to the innermost route of the parent state
    const addState = (parent: FocusedRouteState | undefined): FocusedRouteState => {
      const parentRoute = parent?.routes[0];

      if (parentRoute) {
        return {
          routes: [
            {
              ...parentRoute,
              state: addState(parentRoute.state),
            },
          ],
        };
      }

      return state;
    };

    return addState(parentFocusedRouteState);
  }, [parentFocusedRouteState, route.key, route.name, route.params, route.path]);

  const context = React.useMemo(
    () => ({
      state: routeState,
      addOptionsGetter,
    }),
    [routeState, addOptionsGetter]
  );

  const ScreenComponent = screen.getComponent ? screen.getComponent() : screen.component;
  return (
    <IsPreloadedContext value={isPreloaded}>
      <PreventRemovalProvider routeKey={route.key} emitRemovalEvent={emitRemovalEvent}>
        <NavigationStateContext.Provider value={context}>
          <NavigationFocusedRouteStateContext.Provider value={focusedRouteState}>
            <EnsureSingleNavigator>
              <PreloadedNavigatorTypesContext value={preloadedTypes}>
                <StaticContainer
                  name={screen.name}
                  render={ScreenComponent || screen.children}
                  navigation={navigation}
                  route={route}>
                  {ScreenComponent !== undefined ? (
                    <ScreenComponent navigation={navigation} route={route} />
                  ) : screen.children !== undefined ? (
                    screen.children({ navigation, route })
                  ) : null}
                </StaticContainer>
              </PreloadedNavigatorTypesContext>
            </EnsureSingleNavigator>
          </NavigationFocusedRouteStateContext.Provider>
        </NavigationStateContext.Provider>
      </PreventRemovalProvider>
    </IsPreloadedContext>
  );
}
