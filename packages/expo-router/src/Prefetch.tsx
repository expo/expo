import { useLayoutEffect } from 'react';

import { useRouterActions } from './global-state/useRouterActions';
import { useOptionalNavigation } from './link/useLoadedNavigation';
import type { Href } from './types';

export type PrefetchProps = {
  href: Href;
  zoomTransitionSourceId?: string;
};

/**
 * When rendered on a focused screen, this component will prefetch the specified route.
 */
export function Prefetch({ href, zoomTransitionSourceId }: PrefetchProps) {
  const navigation = useOptionalNavigation();
  const { linkTo } = useRouterActions();

  useLayoutEffect(() => {
    if (navigation?.isFocused()) {
      linkTo(href, {
        event: 'PRELOAD',
        __internal__zoomTransitionSourceId: zoomTransitionSourceId,
      });
    }
  }, [navigation, href, linkTo, zoomTransitionSourceId]);

  return null;
}
