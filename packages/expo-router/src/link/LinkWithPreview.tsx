'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useRouterActions } from '../global-state/useRouterActions';
import type { Href } from '../types';
import { getFirstChildOfType } from '../utils/children';
import { shouldLinkExternally } from '../utils/url';
import { BaseExpoRouterLink } from './BaseExpoRouterLink';
import { InternalLinkPreviewContext } from './InternalLinkPreviewContext';
import { NativeMenuContext } from './NativeMenuContext';
import { LinkMenu, LinkPreview, LinkTrigger } from './elements';
import { resolveHref } from './href';
import { useLinkPreviewContext } from './preview/LinkPreviewContext';
import { NativeLinkPreview } from './preview/native';
import { usePreviewActivationPath } from './preview/usePreviewActivationPath';
import type { LinkProps } from './useLinkHooks';
import { useZoomTransitionSourceId } from './zoom/useZoomTransitionSourceId';

const isPad = process.env.EXPO_OS === 'ios' && 'isPad' in Platform && Platform.isPad;

interface LinkWithPreviewProps extends LinkProps {
  hrefForPreviewNavigation: Href;
}

export function LinkWithPreview({ children, ...rest }: LinkWithPreviewProps) {
  const { linkTo } = useRouterActions();
  const zoomTransitionSourceId = useZoomTransitionSourceId();
  // The old transport baked the zoom id into `rest.href`. Now the trigger and the preview share the
  // plain href and carry the zoom id as a private option, so a preview tap zooms like a plain press.
  const navigateToPreview = (previewKey: string | undefined) =>
    linkTo(rest.href, {
      event: 'NAVIGATE',
      __internal__PreviewKey: previewKey,
      __internal__zoomTransitionSourceId: zoomTransitionSourceId,
    });
  const { setOpenPreviewKey } = useLinkPreviewContext();
  const [isCurrentPreviewOpen, setIsCurrenPreviewOpen] = useState(false);

  const hrefPath = resolveHref(rest.hrefForPreviewNavigation).split(/[?#]/, 1)[0];
  const prevHrefPath = useRef(hrefPath);

  useEffect(() => {
    if (isCurrentPreviewOpen) {
      if (prevHrefPath.current !== hrefPath) {
        throw new Error(
          'Link does not support changing the href prop after the preview has been opened. Please ensure that the href prop is stable and does not change between renders.'
        );
      }
    } else {
      prevHrefPath.current = hrefPath;
    }
  }, [hrefPath]);

  const [activationPath, prefetch, cancelPrefetch] = usePreviewActivationPath();

  useEffect(() => {
    if (rest.replace) {
      if (process.env.NODE_ENV !== 'production') {
        throw new Error('Using replace links with preview is not supported');
      } else {
        console.warn('Using replace links with preview is not supported');
      }
    }
  }, [rest.href, rest.replace]);

  const triggerElement = React.useMemo(
    () => getFirstChildOfType(children, LinkTrigger),
    [children]
  );
  const menuElement = React.useMemo(() => getFirstChildOfType(children, LinkMenu), [children]);
  const previewElement = React.useMemo(
    () => getFirstChildOfType(children, LinkPreview),
    [children]
  );

  if ((previewElement || menuElement) && !triggerElement) {
    if (process.env.NODE_ENV !== 'production') {
      throw new Error(
        'When you use Link.Preview, you must use Link.Trigger to specify the trigger element.'
      );
    } else {
      console.warn(
        'When you use Link.Preview, you must use Link.Trigger to specify the trigger element.'
      );
    }
  }

  const trigger = React.useMemo(
    () => triggerElement ?? <LinkTrigger>{children}</LinkTrigger>,
    [triggerElement, children]
  );

  const preview = React.useMemo(
    () => (shouldLinkExternally(String(rest.href)) || !previewElement ? null : previewElement),
    [previewElement, rest.href]
  );

  const isPreviewTapped = useRef(false);
  const preloadedScreenId = useRef<string | undefined>(undefined);

  const previewActivationPath = useMemo(
    () => (activationPath ? { path: activationPath } : undefined),
    [activationPath]
  );

  const hasPreview = !!previewElement;

  if (rest.replace) {
    return <BaseExpoRouterLink children={children} {...rest} />;
  }

  return (
    <NativeLinkPreview
      previewActivationPath={previewActivationPath}
      onWillPreviewOpen={() => {
        if (hasPreview) {
          isPreviewTapped.current = false;
          preloadedScreenId.current = undefined;
          prefetch(rest.href);
          setIsCurrenPreviewOpen(true);
        }
      }}
      onPreviewWillClose={() => {
        if (hasPreview) {
          setIsCurrenPreviewOpen(false);
          cancelPrefetch();
          // When preview was not tapped, then we need to enable the screen stack animation
          // Otherwise this will happen in StackNavigator, when new screen is opened
          if (!isPreviewTapped.current || isPad) {
            setOpenPreviewKey(undefined);
          }
        }
      }}
      onPreviewDidClose={() => {
        if (hasPreview && isPreviewTapped.current && isPad) {
          navigateToPreview(preloadedScreenId.current);
        }
      }}
      onPreviewTapped={({ nativeEvent: { screenId } }) => {
        isPreviewTapped.current = true;
        preloadedScreenId.current = screenId;
        if (screenId !== undefined) {
          setOpenPreviewKey(screenId);
        }
        if (!isPad) {
          navigateToPreview(screenId);
        }
      }}
      style={{ display: 'contents' }}
      // A `display: contents` wrapper must not be a touch target itself, or React Native's
      // hit test (for example, the element inspector) returns it for taps outside the link.
      pointerEvents="box-none"
      disableForceFlatten>
      <NativeMenuContext value>
        <InternalLinkPreviewContext
          value={{
            isVisible: isCurrentPreviewOpen,
            href: rest.hrefForPreviewNavigation,
          }}>
          <BaseExpoRouterLink {...rest} children={trigger} ref={rest.ref} />
          {preview}
          {menuElement}
        </InternalLinkPreviewContext>
      </NativeMenuContext>
    </NativeLinkPreview>
  );
}
