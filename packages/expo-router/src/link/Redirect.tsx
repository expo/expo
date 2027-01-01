'use client';

import { IS_DOM } from 'expo/dom';
import { useCallback, useRef } from 'react';

import { openExternalHref } from '../global-state/router';
import { useRouter } from '../hooks/useRouter';
import type { Href } from '../types';
import { useFocusEffect } from '../useFocusEffect';
import { shouldLinkExternally } from '../utils/url';
import { resolveHref } from './href';
import { useIsPreview } from './preview/PreviewRouteContext';

export type RedirectProps = {
  /**
   * The path of the route to navigate to. It can either be:
   * - **string**: A full path like `/profile/settings` or a relative path like `../settings`.
   * - **object**: An object with a `pathname` and optional `params`. The `pathname` can be
   * a full path like `/profile/settings` or a relative path like `../settings`. The
   * params can be an object of key-value pairs.
   *
   * @example
   * ```tsx Dynamic
   * import { Redirect } from 'expo-router';
   *
   * export default function RedirectToAbout() {
   *  return (
   *    <Redirect href="/about" />
   *  );
   *}
   * ```
   */
  href: Href;

  /**
   * Relative URL references are either relative to the directory or the document.
   * By default, relative paths are relative to the document.
   *
   * @see [Resolving relative references in Mozilla's documentation](https://developer.mozilla.org/en-US/docs/Web/API/URL_API/Resolving_relative_references).
   */
  relativeToDirectory?: boolean;

  /**
   * Replaces the initial screen with the current route.
   */
  withAnchor?: boolean;
};

/**
 * Redirects to the `href` as soon as the component is mounted.
 *
 * @example
 * ```tsx
 * import { View, Text } from 'react-native';
 * import { Redirect } from 'expo-router';
 *
 * export default function Page() {
 *  const { user } = useAuth();
 *
 *  if (!user) {
 *    return <Redirect href="/login" />;
 *  }
 *
 *  return (
 *    <View>
 *      <Text>Welcome Back!</Text>
 *    </View>
 *  );
 * }
 * ```
 */
export function Redirect({ href, relativeToDirectory, withAnchor }: RedirectProps) {
  const router = useRouter();
  const isPreview = useIsPreview();
  const externalAttempt = useRef<{ href: string } | null>(null);

  useFocusEffect(
    useCallback(() => {
      return () => {
        externalAttempt.current = null;
      };
    }, [])
  );

  useFocusEffect(() => {
    if (!isPreview) {
      try {
        const path = resolveHref(href);
        if (externalAttempt.current?.href === path) {
          return;
        }
        externalAttempt.current = null;

        if (!IS_DOM && process.env.EXPO_OS !== 'web' && shouldLinkExternally(path)) {
          const opening = openExternalHref(path);
          if (opening) {
            const attempt = { href: path };
            externalAttempt.current = attempt;
            void opening.catch((error) => {
              // An earlier URL may reject after a new attempt has started.
              if (externalAttempt.current === attempt) {
                externalAttempt.current = null;
              }
              throw error;
            });
          }
        } else {
          router.replace(path, { relativeToDirectory, withAnchor });
        }
      } catch (error) {
        console.error(error);
      }
    }
  });
  return null;
}
