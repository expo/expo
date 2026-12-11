import { useCallback, useEffect, useEffectEvent, useId, useState, useRef } from 'react';

import {
  internalNavigationEvents,
  type RoutePreloadedEvent,
} from '../../global-state/internalNavigationEvents';
import { useEnqueueRoutingIntent } from '../../global-state/routingQueueContext';
import { useRouter } from '../../hooks';
import {
  DISCARD_PRELOADED_ROUTE,
  type DiscardPreloadedRoutePayload,
} from '../../layouts/stack-router';
import type { Href } from '../../types';
import type { PreviewActivationRoute } from './native';
import { findNavigatorKeyOfRoute, findPreviewActivationPath } from './utils';

export function usePreviewActivationPath(): [
  PreviewActivationRoute[] | undefined,
  (href: Href) => void,
  () => void,
  () => void,
] {
  const router = useRouter();
  const enqueue = useEnqueueRoutingIntent();
  const linkId = useId();
  const attempt = useRef(0);
  const previewId = useRef<string | undefined>(undefined);
  const preloadedRoute = useRef<{ navigatorKey: string; routeKey: string } | undefined>(undefined);
  const [activationPath, setActivationPath] = useState<PreviewActivationRoute[] | undefined>();

  const onRoutePreloaded = useEffectEvent(({ routeKey, state }: RoutePreloadedEvent) => {
    const id = previewId.current;
    if (id === undefined) return;
    const nextActivationPath = findPreviewActivationPath(state, routeKey, id);
    if (nextActivationPath) {
      const navigatorKey = findNavigatorKeyOfRoute(state, routeKey);
      preloadedRoute.current = navigatorKey ? { navigatorKey, routeKey } : undefined;
      // Give react-native-screens time to mount the preloaded route before native code
      // walks the view hierarchy to resolve this path.
      setTimeout(() => {
        if (previewId.current === id) {
          setActivationPath(nextActivationPath);
        }
      });
    }
  });

  useEffect(() => internalNavigationEvents.addListener('routePreloaded', onRoutePreloaded), []);

  const cancel = useCallback(() => {
    previewId.current = undefined;
    setActivationPath(undefined);
  }, []);

  const prefetch = useCallback(
    (href: Href) => {
      setActivationPath(undefined);
      preloadedRoute.current = undefined;
      const id = `${linkId}:${++attempt.current}`;
      previewId.current = id;
      router.prefetch(href, { __internal__previewId: id });
    },
    [linkId, router.prefetch]
  );

  const discard = useCallback(() => {
    const route = preloadedRoute.current;
    preloadedRoute.current = undefined;
    if (!route) {
      return;
    }
    const payload: DiscardPreloadedRoutePayload = { routeKey: route.routeKey };
    enqueue({
      type: 'ACTION',
      payload: {
        action: { type: DISCARD_PRELOADED_ROUTE, payload, target: route.navigatorKey },
        originKey: route.navigatorKey,
      },
    });
  }, [enqueue]);

  return [activationPath, prefetch, cancel, discard];
}
