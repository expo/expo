'use client';

import { type PropsWithChildren, Fragment, type ComponentType, useEffect, useMemo } from 'react';

import { SafeAreaProvider } from './SafeAreaProvider';
import { INTERNAL_SLOT_NAME, NOT_FOUND_ROUTE_NAME, SITEMAP_ROUTE_NAME } from './constants';
import { useDomComponentNavigation } from './domComponents/useDomComponentNavigation';
import { NavigationContainer as UpstreamNavigationContainer } from './fork/NavigationContainer';
import type { ExpoLinkingOptions } from './getLinkingConfig';
import { RemovalPreventionProvider } from './global-state/removalPrevention';
import { RouterConfigContext } from './global-state/routerConfigContext';
import { RoutingQueueProvider } from './global-state/routingQueueContext';
import { useRouterConfig } from './global-state/useStore';
import { shouldAppendNotFound, shouldAppendSitemap } from './global-state/utils';
import { DevReloadStateRecorder } from './link/devReload';
import { LinkPreviewContextProvider } from './link/preview/LinkPreviewContext';
import { LoaderContextProvider } from './loaders/LoaderContextProvider';
import { Screen } from './primitives';
import type { LinkingOptions } from './react-navigation/native';
import { StackRouter, useNavigationBuilder } from './react-navigation/native';
import {
  extendRouterActions,
  isActionHandled,
  RouterActionHandling,
} from './react-navigation/routers';
import { initScreensFeatureFlags } from './screensFeatureFlags';
import type { RequireContext } from './types';
import { maybeHideSplashScreen } from './utils/splash';
import { parseUrlUsingCustomBase } from './utils/url';
import { RootUnmatched } from './views/RootUnmatched';
import { Sitemap } from './views/Sitemap';
import * as SplashScreen from './views/Splash';

export type ExpoRootProps = {
  context: RequireContext;
  location?: URL | string;
  wrapper?: ComponentType<PropsWithChildren>;
  linking?: Partial<ExpoLinkingOptions>;
};

export type NativeIntent = {
  redirectSystemPath?: (event: {
    path: string | null;
    initial: boolean;
  }) => Promise<string | null | undefined> | string | null | undefined;
};

const isTestEnv = process.env.NODE_ENV === 'test';

const INITIAL_METRICS =
  process.env.EXPO_OS === 'web' || isTestEnv
    ? {
        frame: { x: 0, y: 0, width: 0, height: 0 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }
    : undefined;

/**
 * @hidden
 */
export function ExpoRoot({ wrapper: ParentWrapper = Fragment, ...props }: ExpoRootProps) {
  initScreensFeatureFlags();
  // On the server, the parent wrapper renders the HTML document and `<div id="root">`. It stays
  // outside the navigation container, so the container's Suspense boundary is inside `#root`
  // like in the browser.
  return (
    <ParentWrapper>
      <LoaderContextProvider>
        <RoutingQueueProvider>
          <ContextNavigator {...props} wrapper={AppWrapper} />
        </RoutingQueueProvider>
      </LoaderContextProvider>
    </ParentWrapper>
  );
}

function AppWrapper({ children }: PropsWithChildren) {
  return (
    <LinkPreviewContextProvider>
      <SafeAreaProvider
        // SSR support
        initialMetrics={INITIAL_METRICS}>
        {children}
      </SafeAreaProvider>
    </LinkPreviewContextProvider>
  );
}

const initialUrl =
  process.env.EXPO_OS === 'web' && typeof window !== 'undefined'
    ? new URL(window.location.href)
    : undefined;

function ContextNavigator({
  context,
  location: initialLocation = initialUrl,
  wrapper: WrapperComponent = Fragment,
  linking = {},
}: ExpoRootProps) {
  // location and linking.getInitialURL are both used to initialize the router state
  //  - location is used on web and during static rendering
  //  - linking.getInitialURL is used on native
  const serverUrl = useMemo(() => {
    const url =
      typeof initialLocation === 'string'
        ? parseUrlUsingCustomBase(initialLocation)
        : initialLocation;

    if (url && url instanceof URL) {
      return `${url.pathname}${url.search}${url.hash}`;
    }

    return undefined;
  }, []);

  const { routerConfig, rootComponent } = useRouterConfig(context, linking, serverUrl);
  const { linking: linkingConfig, routeNode } = routerConfig;

  useDomComponentNavigation();

  // TODO(@ubax): Revisit onboarding once route creation is React-owned.
  if (process.env.NODE_ENV === 'development' && !routeNode) {
    SplashScreen.hideAsync();
    if (process.env.NODE_ENV === 'development') {
      const Tutorial = require('./onboard/Tutorial').Tutorial;
      return (
        <WrapperComponent>
          <Tutorial />
        </WrapperComponent>
      );
    } else {
      // Ensure tutorial styles are stripped in production.
      return null;
    }
  }

  return (
    <RouterConfigContext.Provider value={routerConfig}>
      <RemovalPreventionProvider>
        <UpstreamNavigationContainer linking={linkingConfig as LinkingOptions<any>}>
          <WrapperComponent>
            <Content rootComponent={rootComponent} />
          </WrapperComponent>
          {process.env.NODE_ENV === 'development' && <DevReloadStateRecorder />}
        </UpstreamNavigationContainer>
      </RemovalPreventionProvider>
    </RouterConfigContext.Provider>
  );
}

const RootStackRouter = extendRouterActions(StackRouter, (state, action, { baseRouter }) => {
  if (
    (action.type !== 'PUSH' && action.type !== 'REPLACE') ||
    action.payload.name !== NOT_FOUND_ROUTE_NAME ||
    action.payload.path === undefined
  ) {
    return RouterActionHandling.Delegate;
  }

  const { path } = action.payload;
  const result = baseRouter.getStateForAction(state, action);
  if (!isActionHandled(result)) {
    return result;
  }

  // The generated fallback reads the original URL from `route.path`.
  return {
    ...result,
    state: {
      ...result.state,
      routes: result.state.routes.map((route) =>
        route.key === result.affectedRouteKey ? { ...route, path } : route
      ),
    },
  };
});

function Content({ rootComponent }: { rootComponent: ComponentType<any> }) {
  const children = [<Screen key="SLOT" name={INTERNAL_SLOT_NAME} component={rootComponent} />];
  if (shouldAppendNotFound()) {
    children.push(<Screen key="NOT-FOUND" name={NOT_FOUND_ROUTE_NAME} component={RootUnmatched} />);
  }
  if (shouldAppendSitemap()) {
    children.push(<Screen key="SITEMAP" name={SITEMAP_ROUTE_NAME} component={Sitemap} />);
  }
  const { state, descriptors, NavigationContent } = useNavigationBuilder(RootStackRouter, {
    children,
    id: INTERNAL_SLOT_NAME,
  });

  useEffect(() => {
    maybeHideSplashScreen();
  }, []);

  return (
    <NavigationContent>{descriptors[state.routes[state.index]!.key]!.render()}</NavigationContent>
  );
}
