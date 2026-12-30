import { type RefObject, use, useCallback, useEffect, useEffectEvent } from 'react';
import { Linking } from 'react-native';

import {
  completeNavigationState,
  completeParsedState,
  createSeededRootState,
} from '../global-state/createSeededNavigationState';
import { getRouteSegmentsFromState } from '../global-state/getRouteInfoFromState';
import { RouterConfigContext } from '../global-state/routerConfigContext';
import { useEnqueueRoutingIntent } from '../global-state/routingQueueContext';
import { withLoadedLayouts } from '../layoutAnchor';
import { getDevReloadNavigationState } from '../link/devReload';
import {
  type LinkingOptions,
  getStateFromPath as getStateFromPathDefault,
  type NavigationContainerRef,
  type ParamListBase,
} from '../react-navigation/native';
import { ROOT_CHAIN } from '../react-navigation/routers/stateKeys';
import { extractExpoPathFromURL } from './extractPathFromURL';
import { getInitialURLWithTimeout } from './getInitialURLWithTimeout';

type Options = LinkingOptions<ParamListBase>;

const linkingHandlers: symbol[] = [];

function getInitialPath(prefixes: string[], url: string) {
  const path = extractExpoPathFromURL(prefixes, url);
  return path.startsWith('/') ? path : `/${path}`;
}

export function useLinking(
  ref: RefObject<NavigationContainerRef<ParamListBase>>,
  {
    prefixes,
    filter,
    config,
    getInitialURL = () => getInitialURLWithTimeout(),
    subscribe = (listener) => {
      const callback = ({ url }: { url: string }) => listener(url);

      const subscription = Linking.addEventListener('url', callback) as
        | { remove(): void }
        | undefined;

      // Storing this in a local variable stops Jest from complaining about import after teardown
      // @ts-expect-error: removeEventListener is not present in newer RN versions
      const removeEventListener = Linking.removeEventListener?.bind(Linking);

      return () => {
        // https://github.com/facebook/react-native/commit/6d1aca806cee86ad76de771ed3a1cc62982ebcd7
        if (subscription?.remove) {
          subscription.remove();
        } else {
          removeEventListener?.('url', callback);
        }
      };
    },
    getStateFromPath = getStateFromPathDefault,
  }: Options
) {
  const routerConfig = use(RouterConfigContext);
  const enqueue = useEnqueueRoutingIntent();

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') {
      return undefined;
    }

    if (linkingHandlers.length) {
      console.warn(
        'Your app mounted a second time while the first instance was still handling deep links. This can happen during an Android Activity relaunch when a configuration change is not listed in `android:configChanges`. Expo Router keeps working, but the app state may reset.'
      );
    }

    const handler = Symbol();

    linkingHandlers.push(handler);

    return () => {
      const index = linkingHandlers.indexOf(handler);

      if (index > -1) {
        linkingHandlers.splice(index, 1);
      }
    };
  }, []);

  const getStateFromURL = useEffectEvent((url: string | null | undefined) => {
    if (!url || (filter && !filter(url))) {
      return undefined;
    }

    const path = extractExpoPathFromURL(prefixes, url);
    if (path !== undefined) {
      // TODO(@ubax): check if ref.current?.getRootState() can be replaced with the context read
      const segments = getRouteSegmentsFromState(ref.current?.getRootState());
      return getStateFromPath(path, config, segments);
    }
    return undefined;
  });

  const getInitialState = useCallback(() => {
    const routeNode = routerConfig?.routeNode;
    if (process.env.NODE_ENV === 'development') {
      const devReloadState = getDevReloadNavigationState();
      if (devReloadState && routeNode) {
        return withLoadedLayouts(() => completeNavigationState(devReloadState, routeNode));
      }
    }

    const url = getInitialURL();
    const createInitialState = (url: string | null | undefined) => {
      const shouldParseURL = url && (!filter || filter(url));
      const parsedState = shouldParseURL
        ? getStateFromPath(getInitialPath(prefixes, url), config)
        : undefined;

      return routeNode
        ? withLoadedLayouts(() => createSeededRootState(parsedState, routeNode))
        : completeParsedState(parsedState, ROOT_CHAIN);
    };

    if (url != null && typeof url !== 'string') {
      return url.then(createInitialState);
    }

    return createInitialState(url);
  }, [config, filter, getInitialURL, getStateFromPath, prefixes, routerConfig]);

  useEffect(() => {
    const listener = (url: string) => {
      const navigation = ref.current;
      const path = getInitialPath(prefixes, url);
      const state = navigation ? getStateFromURL(url) : undefined;

      if (navigation && state) {
        const rootState = navigation.getRootState();
        if (state.routes.some((r) => !rootState?.routeNames.includes(r.name))) {
          return;
        }

        enqueue({
          type: 'NAVIGATE_TO_HREF',
          payload: {
            href: path,
            originalHref: url,
            options: { event: 'NAVIGATE', __internal__popToNavigator: true },
          },
        });
      }
    };

    return subscribe(listener);
  }, [enqueue, prefixes, ref, subscribe]);

  return {
    getInitialState,
  };
}
