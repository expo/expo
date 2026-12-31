'use client';

import { Children, use, useEffect, type PropsWithChildren } from 'react';
import type { ColorValue } from 'react-native';

import { Slot } from '../../ui/Slot';
import { LinkZoomTransitionSource } from '../preview/native';
import { isZoomTransitionEnabled } from './ZoomTransitionEnabler';
import { ZoomTransitionSourceContext } from './zoom-transition-context';

/**
 * Blur effect styles supported by [`UIBlurEffect.Style`](https://developer.apple.com/documentation/uikit/uiblureffect/style)
 * for customizing the zoom transition dimming backdrop.
 *
 * @platform ios 18+
 */
export type AppleZoomDimmingVisualEffect =
  | 'systemUltraThinMaterial'
  | 'systemThinMaterial'
  | 'systemMaterial'
  | 'systemThickMaterial'
  | 'systemChromeMaterial'
  | 'systemUltraThinMaterialLight'
  | 'systemThinMaterialLight'
  | 'systemMaterialLight'
  | 'systemThickMaterialLight'
  | 'systemChromeMaterialLight'
  | 'systemUltraThinMaterialDark'
  | 'systemThinMaterialDark'
  | 'systemMaterialDark'
  | 'systemThickMaterialDark'
  | 'systemChromeMaterialDark'
  | 'extraLight'
  | 'light'
  | 'dark'
  | 'regular'
  | 'prominent';

export interface LinkAppleZoomProps extends PropsWithChildren {
  /**
   * Defines the rectangle used for the zoom transition's alignment. This rectangle is specified in the zoomed screen's coordinate space.
   *
   * @platform ios 18+
   */
  alignmentRect?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  /**
   * Visual blur effect applied to the dimmed backdrop behind the zoomed view during presentation and interactive dismissal.
   * Maps to UIKit's [`UIViewController.Transition.ZoomOptions.dimmingVisualEffect`](https://developer.apple.com/documentation/uikit/uiviewcontroller/transition/zoomoptions/dimmingvisualeffect).
   *
   * @platform ios 18+
   */
  dimmingVisualEffect?: AppleZoomDimmingVisualEffect;
  /**
   * Custom dimming color applied behind the zoomed view during presentation and interactive dismissal.
   * Maps to UIKit's [`UIViewController.Transition.ZoomOptions.dimmingColor`](https://developer.apple.com/documentation/uikit/uiviewcontroller/transition/zoomoptions/dimmingcolor).
   *
   * @platform ios 18+
   */
  dimmingColor?: ColorValue;
}

/**
 * When this component is used inside a Link, [zoom transition](https://developer.apple.com/documentation/uikit/enhancing-your-app-with-fluid-transitions?language=objc)
 * will be used when navigating to the link's href.
 *
 * @platform ios 18+
 */
export function LinkAppleZoom(props: LinkAppleZoomProps) {
  if (!isZoomTransitionEnabled()) {
    const { alignmentRect, dimmingVisualEffect, dimmingColor, ...rest } = props;
    return <Slot {...rest} />;
  }
  return <LinkAppleZoomImpl {...props} />;
}

type LinkAppleZoomImplProps = LinkAppleZoomProps & {
  onPress?: () => void;
};

function LinkAppleZoomImpl({
  children,
  alignmentRect,
  dimmingVisualEffect,
  dimmingColor,
  ...rest
}: LinkAppleZoomImplProps) {
  const value = use(ZoomTransitionSourceContext);
  if (!value) {
    throw new Error('[expo-router] Link.ZoomTransitionSource must be used within a Link');
  }
  const { identifier, addSource, removeSource } = value;

  useEffect(() => {
    addSource();
    return removeSource;
  }, [addSource, removeSource]);

  const hasTooManyChildren = Children.count(children) > 1;

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' && hasTooManyChildren) {
      console.warn(
        '[expo-router] Link.ZoomTransitionSource only accepts a single child component. Please wrap multiple children in a View or another container component.'
      );
    }
  }, [hasTooManyChildren]);

  if (hasTooManyChildren) {
    return null;
  }

  return (
    <LinkZoomTransitionSource
      identifier={identifier}
      alignment={alignmentRect}
      dimmingVisualEffect={dimmingVisualEffect}
      dimmingColor={dimmingColor}
      // Note(@ubax): Even though we always set this to true, I want to keep the prop here for easier future changes.
      animateAspectRatioChange>
      <Slot {...rest}>{children}</Slot>
    </LinkZoomTransitionSource>
  );
}
