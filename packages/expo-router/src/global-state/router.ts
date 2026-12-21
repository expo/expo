import * as Linking from 'expo-linking';
import { IS_DOM } from 'expo/dom';

import {
  emitDomDismiss,
  emitDomDismissAll,
  emitDomGoBack,
  emitDomLinkEvent,
  emitDomSetParams,
} from '../domComponents/emitDomEvent';
import { resolveHref } from '../link/href';
import { getCanDismiss } from '../react-navigation/core/CanDismissContext';
import { withWarnOnceIfCalledDuringRender } from '../react-navigation/core/isRenderingComponent';
import type { Href, RoutePath, RouteInputParams } from '../types';
import { assertSafeExternalHref, shouldLinkExternally } from '../utils/url';
import { navigationRef } from './navigationRef';
import type { RedirectAttempt, RoutingIntent } from './routingQueue';
import type {
  LinkToOptions,
  NavigationOptions,
  NavigationTransitionMode,
  TransitionOptions,
} from './types';

export const throwMissingRoutingQueue = () => {
  throw new Error(
    'Attempted to navigate from a component rendered outside the Expo Router root. Render the component inside `ExpoRoot`. If this happened inside `ExpoRoot`, please report a bug at https://github.com/expo/expo/issues.'
  );
};

function assertIsMounted() {
  if (navigationRef.current == null) {
    throw new Error(
      'Attempted to navigate before mounting the Root Layout component. Ensure the Root Layout component is rendering a Slot, or other navigator on the first render.'
    );
  }
}

function navigateImpl(
  enqueue: (intent: RoutingIntent) => void,
  url: Href,
  options?: NavigationOptions
) {
  return linkToImpl(enqueue, resolveHref(url), { ...options, event: 'NAVIGATE' });
}

export function reload() {
  // TODO(EvanBacon): add `reload` support.
  throw new Error('The reload method is not implemented in the client-side router yet.');
}

function prefetchImpl(
  enqueue: (intent: RoutingIntent) => void,
  href: Href,
  options?: NavigationOptions
) {
  return linkToImpl(enqueue, resolveHref(href), { ...options, event: 'PRELOAD' });
}

function pushImpl(
  enqueue: (intent: RoutingIntent) => void,
  url: Href,
  options?: NavigationOptions
) {
  return linkToImpl(enqueue, resolveHref(url), { ...options, event: 'PUSH' });
}

function enqueueAction(
  enqueue: (intent: RoutingIntent) => void,
  action: Extract<RoutingIntent, { type: 'ACTION' }>['payload']['action'],
  inTransition?: boolean
) {
  enqueue({ type: 'ACTION', payload: { action }, inTransition });
}

// `GO_BACK` follows focused back handling; `POP` explicitly removes stack routes.
function dismissImpl(
  enqueue: (intent: RoutingIntent) => void,
  count: number = 1,
  options?: TransitionOptions
) {
  if (emitDomDismiss(count, options)) {
    return;
  }

  enqueueAction(enqueue, { type: 'POP', payload: { count } }, options?.inTransition);
}

function dismissToImpl(
  enqueue: (intent: RoutingIntent) => void,
  href: Href,
  options?: NavigationOptions
) {
  return linkToImpl(enqueue, resolveHref(href), { ...options, event: 'POP_TO' });
}

function replaceImpl(
  enqueue: (intent: RoutingIntent) => void,
  url: Href,
  options?: NavigationOptions
) {
  return linkToImpl(enqueue, resolveHref(url), { ...options, event: 'REPLACE' });
}

function dismissAllImpl(enqueue: (intent: RoutingIntent) => void, options?: TransitionOptions) {
  if (emitDomDismissAll(options)) {
    return;
  }
  enqueueAction(enqueue, { type: 'POP_TO_TOP' }, options?.inTransition);
}

// `GO_BACK` follows focused back handling; `POP` (used by `dismiss`) explicitly removes stack routes.
function goBackImpl(enqueue: (intent: RoutingIntent) => void, options?: TransitionOptions) {
  if (emitDomGoBack(options)) {
    return;
  }
  enqueueAction(enqueue, { type: 'GO_BACK' }, options?.inTransition);
}

export function canGoBack(): boolean {
  if (IS_DOM) {
    throw new Error(
      'canGoBack imperative method is not supported. Pass the property to the DOM component instead.'
    );
  }
  // Return a default value here if the navigation hasn't mounted yet.
  // This can happen if the user calls `canGoBack` from the Root Layout route
  // before mounting a navigator. This behavior exists due to React Navigation being dynamically
  // constructed at runtime. We can get rid of this in the future if we use
  // the static configuration internally.
  if (navigationRef.current == null) {
    return false;
  }
  return navigationRef.current.canGoBack();
}

export function canDismiss(): boolean {
  if (IS_DOM) {
    throw new Error(
      'canDismiss imperative method is not supported. Pass the property to the DOM component instead.'
    );
  }
  if (navigationRef.current == null) {
    return false;
  }
  // TODO(@ubax): check whether this is still needed
  return getCanDismiss(navigationRef.getRootState());
}

export function setParams(
  params: Record<string, undefined | string | number | (string | number)[]> = {}
) {
  if (emitDomSetParams(params)) {
    return;
  }
  assertIsMounted();
  return (navigationRef.current!.setParams as any)(params);
}

function linkToImpl(
  enqueue: (intent: RoutingIntent) => void,
  originalHref: Href | string,
  options: LinkToOptions = {},
  redirect?: RedirectAttempt
) {
  const { inTransition, ...navigationOptions } = options;
  let href: string | undefined | null =
    typeof originalHref == 'string' ? originalHref : resolveHref(originalHref);

  if (emitDomLinkEvent(href, options)) {
    redirect?.complete();
    return;
  }

  const replaceExternal =
    options.event === 'REPLACE' &&
    process.env.EXPO_OS === 'web' &&
    enqueue !== throwMissingRoutingQueue;
  if (!replaceExternal && shouldLinkExternally(href)) {
    if (options.event === 'PRELOAD') {
      return;
    }

    if (href.startsWith('//') && process.env.EXPO_OS !== 'web') {
      href = `https:${href}`;
    }

    try {
      assertSafeExternalHref(href);
    } catch (error) {
      console.warn(error instanceof Error ? error.message : error);
      return;
    }

    Linking.openURL(href);
    redirect?.complete();
    return;
  }

  const enqueueLink = redirect
    ? (intent: RoutingIntent) => enqueue({ ...intent, redirect })
    : enqueue;
  if (href === '..' || href === '../') {
    if (options.event === 'PRELOAD') {
      return;
    }

    return goBackImpl(enqueueLink, { inTransition });
  }

  // TODO(@ubax): Extract this change to standalone PR
  const linkAction = {
    type: 'NAVIGATE_TO_HREF' as const,
    payload: {
      href,
      options: navigationOptions,
    },
    inTransition,
  };

  enqueueLink(linkAction);
}

/**
 * Returns `router` object for imperative navigation API.
 *
 * @example
 *```tsx
 * import { router } from 'expo-router';
 * import { Text } from 'react-native';
 *
 * export default function Route() {
 *
 *  return (
 *   <Text onPress={() => router.push('/home')}>Go Home</Text>
 *  );
 *}
 * ```
 */
export type ImperativeRouter = {
  /**
   * Goes back in the navigation history.
   */
  back: (options?: TransitionOptions) => void;
  /**
   * Navigates to a route in the navigator's history if it supports invoking the `back` function.
   */
  canGoBack: () => boolean;
  /**
   * Pushes a new screen onto the stack, even when the provided [`href`](#hreft) matches the
   * current screen.
   */
  push: (href: Href, options?: NavigationOptions) => void;
  /**
   * Navigates to the provided [`href`](#hreft).
   *
   * In a stack, it pushes a new screen. If the `href` matches the current screen, it updates the
   * current screen instead.
   * It does not go back to an earlier screen. To go back, use `dismissTo`.
   */
  navigate: (href: Href, options?: NavigationOptions) => void;
  /**
   * Navigates to route without appending to the history. Can be used with
   * [`useFocusEffect`](#usefocuseffecteffect-do_not_pass_a_second_prop)
   * to redirect imperatively to a new screen.
   *
   * @see [Using `useRouter()` hook](/router/reference/redirects/) to redirect.
   * */
  replace: (href: Href, options?: NavigationOptions) => void;
  /**
   * Navigates to a stack lower than the current screen using the provided count if possible, otherwise 1.
   *
   * If the current screen is the only route, it will dismiss the entire stack.
   */
  dismiss: (count?: number, options?: TransitionOptions) => void;
  /**
   * Dismisses screens until the provided href is reached. If the href is not found, it will instead replace the current screen with the provided `href`.
   */
  dismissTo: (href: Href, options?: NavigationOptions) => void;
  /**
   * Returns to the first screen of the closest stack, dismissing all screens
   * above it.
   */
  dismissAll: (options?: TransitionOptions) => void;
  /**
   * Checks if it is possible to dismiss the current screen. Returns `true` if the
   * router is within the stack with more than one screen in stack's history.
   *
   */
  canDismiss: () => boolean;
  /**
   * Updates the current route's query params.
   */
  setParams: <T extends RoutePath>(params: Partial<RouteInputParams<T>>) => void;
  /**
   * Reloads the currently mounted route in experimental server mode. This can be used to re-fetch data.
   * @hidden
   */
  reload: () => void;
  /**
   * Prefetches a route in the background before navigating to it.
   */
  prefetch: (href: Href, options?: NavigationOptions) => void;
  /**
   * Configures which queued navigation operations use React transitions. The default is
   * `preload-only`; `never` cannot be overridden by individual operations.
   *
   * @experimental
   */
  setTransitionMode: (mode: NavigationTransitionMode) => void;
};

/**
 * @hidden
 */
type InternalRouter = ImperativeRouter & {
  goBack: (options?: TransitionOptions) => void;
  linkTo: (href: Href | string, options?: LinkToOptions, redirect?: RedirectAttempt) => void;
};

export function createImperativeRouter(
  enqueue: (intent: RoutingIntent) => void,
  setTransitionMode: (mode: NavigationTransitionMode) => void
): InternalRouter {
  return {
    navigate: (href, options) => navigateImpl(enqueue, href, options),
    push: (href, options) => pushImpl(enqueue, href, options),
    dismiss: (count, options) => dismissImpl(enqueue, count, options),
    dismissAll: (options) => dismissAllImpl(enqueue, options),
    dismissTo: (href, options) => dismissToImpl(enqueue, href, options),
    canDismiss: withWarnOnceIfCalledDuringRender(
      canDismiss,
      'router.canDismiss() was called during render, which can return a stale value. Use the useCanDismiss() hook to read it during render, or call router.canDismiss() in an effect or event handler.'
    ),
    replace: (href, options) => replaceImpl(enqueue, href, options),
    back: (options) => goBackImpl(enqueue, options),
    goBack: (options) => goBackImpl(enqueue, options),
    canGoBack: withWarnOnceIfCalledDuringRender(
      canGoBack,
      'router.canGoBack() was called during render, which can return a stale value. Use the useCanGoBack() hook to read it during render, or call router.canGoBack() in an effect or event handler.'
    ),
    reload,
    prefetch: (href, options) => prefetchImpl(enqueue, href, options),
    setTransitionMode: (mode) => {
      setDefaultTransitionMode(mode);
      setTransitionMode(mode);
    },
    setParams: setParams as ImperativeRouter['setParams'],
    linkTo: (href, options, redirect) => linkToImpl(enqueue, href, options, redirect),
  };
}

const throwBeforeFirstRender = () => {
  throw new Error('The imperative router is unavailable before the first render has finished.');
};

let defaultTransitionMode: NavigationTransitionMode = 'preload-only';

export function getDefaultTransitionMode() {
  return defaultTransitionMode;
}

function setDefaultTransitionMode(mode: NavigationTransitionMode) {
  defaultTransitionMode = mode;
}

export const unboundRouter: InternalRouter = {
  navigate: throwBeforeFirstRender,
  push: throwBeforeFirstRender,
  dismiss: throwBeforeFirstRender,
  dismissAll: throwBeforeFirstRender,
  dismissTo: throwBeforeFirstRender,
  canDismiss: throwBeforeFirstRender,
  replace: throwBeforeFirstRender,
  back: throwBeforeFirstRender,
  goBack: throwBeforeFirstRender,
  canGoBack: throwBeforeFirstRender,
  reload: throwBeforeFirstRender,
  prefetch: throwBeforeFirstRender,
  setTransitionMode: setDefaultTransitionMode,
  setParams: throwBeforeFirstRender,
  linkTo: throwBeforeFirstRender,
};

export const router: InternalRouter = { ...unboundRouter };

export const navigate = (...args: Parameters<InternalRouter['navigate']>) =>
  router.navigate(...args);
export const push = (...args: Parameters<InternalRouter['push']>) => router.push(...args);
export const dismiss = (...args: Parameters<InternalRouter['dismiss']>) => router.dismiss(...args);
export const dismissAll = (...args: Parameters<InternalRouter['dismissAll']>) =>
  router.dismissAll(...args);
export const dismissTo = (...args: Parameters<InternalRouter['dismissTo']>) =>
  router.dismissTo(...args);
export const replace = (...args: Parameters<InternalRouter['replace']>) => router.replace(...args);
export const goBack = (...args: Parameters<InternalRouter['goBack']>) => router.goBack(...args);
export const prefetch = (...args: Parameters<InternalRouter['prefetch']>) =>
  router.prefetch(...args);
export const linkTo = (...args: Parameters<InternalRouter['linkTo']>) => router.linkTo(...args);
