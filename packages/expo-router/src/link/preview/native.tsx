'use client';

import { requireNativeView, SharedRef } from 'expo';
import type { PropsWithChildren } from 'react';
import { Platform, StyleSheet, type ViewProps, type ColorValue } from 'react-native';

import type { ToolbarAxisBehavior } from '../../toolbar/axisBehavior';
import type { BasicTextStyle } from '../../utils/font';

// TODO(@kitten): Replace with `globalThis`, add typings in `expo`
const areNativeViewsAvailable =
  process.env.EXPO_OS === 'ios' && !Platform.isTV && (global as any).RN$Bridgeless === true;

// #region Action View
export interface NativeLinkPreviewActionProps {
  identifier: string;
  title: string;
  label?: string;
  icon?: string;
  xcassetName?: string;
  image?: InstanceType<SharedRef<'image'>> | null;
  imageRenderingMode?: 'template' | 'original';
  children?: React.ReactNode;
  disabled?: boolean;
  destructive?: boolean;
  discoverabilityLabel?: string;
  subtitle?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  // This may lead to race conditions, when two menu actions are on at the same time.
  // The logic should be enforced in the JS code, rather than in the native code.
  // singleSelection?: boolean;
  displayAsPalette?: boolean;
  displayInline?: boolean;
  preferredElementSize?: 'auto' | 'small' | 'medium' | 'large';
  isOn?: boolean;
  // There are issues with menu state updates when keep presented is set to true.
  // When updating the context menu state, it will either not update or it will recreate the menu. The latter is a problem,
  // because it will close all opened submenus and reset the scroll position.
  // TODO: (@ubax) find a way to fix this.
  keepPresented?: boolean;
  hidden?: boolean;
  tintColor?: ColorValue;
  barButtonItemStyle?: 'plain' | 'prominent';

  // These properties are for UIBarButtonItem compatibility but don't apply to context menus.
  // They're included for API consistency with toolbar items.
  sharesBackground?: boolean;
  hidesSharedBackground?: boolean;
  axisBehavior?: ToolbarAxisBehavior;
  onSelected: () => void;
  titleStyle?: BasicTextStyle;
}
const LinkPreviewNativeActionView: React.ComponentType<
  Omit<NativeLinkPreviewActionProps, 'image'> & { image?: number }
> | null = areNativeViewsAvailable
  ? requireNativeView('ExpoRouterNativeLinkPreview', 'LinkPreviewNativeActionView')
  : null;
export function NativeLinkPreviewAction(props: NativeLinkPreviewActionProps) {
  if (!LinkPreviewNativeActionView) {
    return null;
  }
  // Needed to pass shared object ID to native side
  const imageObjectId = (
    props.image as
      | {
          __expo_shared_object_id__: number;
        }
      | undefined
  )?.__expo_shared_object_id__;
  return <LinkPreviewNativeActionView {...props} image={imageObjectId} />;
}
// #endregion

// #region Preview View
export interface PreviewActivationRoute {
  key: string;
}
export interface NativeLinkPreviewProps extends ViewProps {
  previewActivationPath:
    | {
        path: PreviewActivationRoute[];
      }
    | undefined;
  disableForceFlatten?: boolean;
  onWillPreviewOpen?: () => void;
  onDidPreviewOpen?: () => void;
  onPreviewWillClose?: () => void;
  onPreviewDidClose?: () => void;
  onPreviewTapped?: (event: { nativeEvent: { screenId?: string } }) => void;
  onPreviewTappedAnimationCompleted?: () => void;
  children: React.ReactNode;
}
const NativeLinkPreviewView: React.ComponentType<NativeLinkPreviewProps> | null =
  areNativeViewsAvailable
    ? requireNativeView('ExpoRouterNativeLinkPreview', 'NativeLinkPreviewView')
    : null;
export function NativeLinkPreview(props: NativeLinkPreviewProps) {
  if (!NativeLinkPreviewView) {
    return null;
  }
  return <NativeLinkPreviewView {...props} />;
}
// #endregion

// #region Preview Content View
export interface NativeLinkPreviewContentProps extends ViewProps {
  preferredContentSize?: { width: number; height: number };
}
const NativeLinkPreviewContentView: React.ComponentType<NativeLinkPreviewContentProps> | null =
  areNativeViewsAvailable
    ? requireNativeView('ExpoRouterNativeLinkPreview', 'NativeLinkPreviewContentView')
    : null;

export function NativeLinkPreviewContent(props: NativeLinkPreviewContentProps) {
  if (!NativeLinkPreviewContentView) {
    return null;
  }
  const style = StyleSheet.flatten([
    props.style,
    {
      position: 'absolute',
      top: 0,
      left: 0,
    } as const,
  ]);
  return <NativeLinkPreviewContentView {...props} style={style} />;
}
// #endregion

// #region Zoom transition enabler
interface DismissalBoundsRect {
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
}
const LinkZoomTransitionEnablerNativeView: React.ComponentType<
  ViewProps & {
    zoomTransitionSourceIdentifier: string;
    disableForceFlatten?: boolean;
  }
> | null = areNativeViewsAvailable
  ? requireNativeView('ExpoRouterNativeLinkPreview', 'LinkZoomTransitionEnabler')
  : null;
export function LinkZoomTransitionEnabler(props: {
  zoomTransitionSourceIdentifier: string;
  dismissalBoundsRect?: DismissalBoundsRect | null;
}) {
  if (!LinkZoomTransitionEnablerNativeView) {
    return null;
  }
  return (
    <LinkZoomTransitionEnablerNativeView
      {...props}
      disableForceFlatten
      style={{ display: 'contents' }}
    />
  );
}
// #endregion

// #region Zoom transition source
interface LinkSourceAlignmentRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface LinkZoomTransitionSourceProps extends PropsWithChildren {
  identifier: string;
  alignment?: LinkSourceAlignmentRect;
  animateAspectRatioChange?: boolean;
}

interface LinkZoomTransitionSourceNativeProps
  extends Omit<ViewProps, 'children'>, LinkZoomTransitionSourceProps {
  disableForceFlatten?: boolean;
}

const LinkZoomTransitionSourceNativeView: React.ComponentType<LinkZoomTransitionSourceNativeProps> | null =
  areNativeViewsAvailable
    ? requireNativeView('ExpoRouterNativeLinkPreview', 'LinkZoomTransitionSource')
    : null;
export function LinkZoomTransitionSource(props: LinkZoomTransitionSourceProps) {
  if (!LinkZoomTransitionSourceNativeView) {
    return null;
  }
  return (
    <LinkZoomTransitionSourceNativeView
      {...props}
      disableForceFlatten
      collapsable={false}
      collapsableChildren={false}
      style={{ display: 'contents' }}
      pointerEvents="box-none"
    />
  );
}
// #endregion

// #region Zoom transition rect detector
const LinkZoomTransitionAlignmentRectDetectorNative: React.ComponentType<
  ViewProps & {
    identifier: string;
    disableForceFlatten?: boolean;
    children?: React.ReactNode;
  }
> | null = areNativeViewsAvailable
  ? requireNativeView('ExpoRouterNativeLinkPreview', 'LinkZoomTransitionAlignmentRectDetector')
  : null;
export function LinkZoomTransitionAlignmentRectDetector(props: {
  identifier: string;
  children: React.ReactNode;
}) {
  if (!LinkZoomTransitionAlignmentRectDetectorNative) {
    return props.children;
  }
  // Keep the React subtree mounted while flattening the inactive native detector.
  const active = props.identifier !== '';
  return (
    <LinkZoomTransitionAlignmentRectDetectorNative
      {...props}
      disableForceFlatten={active}
      collapsable={false}
      collapsableChildren={false}
      // A static flattened wrapper keeps its children in the parent's stacking order.
      style={{ display: 'contents', position: active ? 'relative' : 'static' }}
    />
  );
}
// #endregion
