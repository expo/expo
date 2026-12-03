import { requireNativeView } from 'expo';
import type { Ref } from 'react';
import {
  I18nManager,
  StyleSheet,
  type ColorValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { NativeTreeContext, useWarnIfNestedHost } from '../../NativeTreeContext';
import { TextInputHostProvider, useTextInputHostRef } from '../../keyboard';
import { useMergeRefs } from '../../utils/useMergeRefs';
import { type Alignment, type CommonViewModifierProps } from '../types';
import { withModifiers } from '../utils';

export interface HostProps extends CommonViewModifierProps {
  /**
   * When true, the host view will update its size in the React Native view tree to match the content's layout from SwiftUI.
   * Can be only set once on mount.
   * @default false
   */
  matchContents?: boolean | { vertical?: boolean; horizontal?: boolean };

  /**
   * The position of the SwiftUI content inside the host when their sizes differ. The sizes differ
   * when the host is larger than its content, and while the content of a `matchContents` host
   * animates to a new size. Setting it to the edge that the host is anchored to in its React
   * Native layout keeps that edge still. For example, a host at the end of a row uses `'trailing'`.
   * It also aligns the host's children with each other. Leading and trailing follow
   * `layoutDirection`.
   * @default 'topLeading'
   */
  alignment?: Alignment;

  /**
   * When true and no explicit size is provided, the host will use the viewport size as the proposed size for SwiftUI layout.
   * This is particularly useful for SwiftUI views that need to fill their available space, such as `Form`.
   * @default false
   */
  useViewportSizeMeasurement?: boolean;

  /**
   * Callback function that is triggered when the SwiftUI content completes its layout.
   * Provides the current dimensions of the content, which may change as the content updates.
   */
  onLayoutContent?: (event: { nativeEvent: { width: number; height: number } }) => void;

  /**
   * The color scheme of the host view.
   */
  colorScheme?: 'light' | 'dark';

  /**
   * Seed color applied to the SwiftUI content as its tint. It propagates
   * through the SwiftUI environment to theme interactive elements (buttons,
   * switches, sliders, and similar controls) rendered by the children.
   */
  seedColor?: ColorValue;

  /**
   * The layout direction for the SwiftUI content.
   * Defaults to the current locale direction from I18nManager.
   */
  layoutDirection?: 'leftToRight' | 'rightToLeft';

  /**
   * Controls which safe area regions the SwiftUI hosting view should ignore.
   * - `'all'` - ignores all safe area insets, including the keyboard.
   * - `'container'` - ignores only the container safe area (notch, home indicator, status and navigation bars). The keyboard safe area still applies.
   * - `'keyboard'` - ignores only the keyboard safe area.
   */
  ignoreSafeArea?: 'all' | 'container' | 'keyboard';

  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
  /** @hidden */
  ref?: Ref<any>;
}

const HostNativeView: React.ComponentType<
  HostProps & {
    matchContentsVertical?: boolean;
    matchContentsHorizontal?: boolean;
    ref?: Ref<any>;
  }
> = requireNativeView('ExpoUI', 'HostView');

/**
 * A hosting component for SwiftUI views.
 */
export function Host(props: HostProps) {
  const {
    matchContents,
    onLayoutContent,
    ignoreSafeArea,
    layoutDirection,
    seedColor,
    style,
    ref,
    children,
    ...restProps
  } = props;
  const matchContentsHorizontal =
    typeof matchContents === 'object' ? matchContents.horizontal : matchContents;
  const hostRef = useTextInputHostRef();
  const mergedRef = useMergeRefs(ref, hostRef);
  useWarnIfNestedHost('SwiftUI');

  return (
    <TextInputHostProvider hostRef={hostRef}>
      <HostNativeView
        {...withModifiers(restProps)}
        matchContentsVertical={
          typeof matchContents === 'object' ? matchContents.vertical : matchContents
        }
        matchContentsHorizontal={matchContentsHorizontal}
        onLayoutContent={onLayoutContent}
        layoutDirection={
          layoutDirection ?? (I18nManager.getConstants().isRTL ? 'rightToLeft' : 'leftToRight')
        }
        ignoreSafeArea={ignoreSafeArea}
        seedColor={seedColor}
        style={[matchContentsHorizontal && styles.matchContentsHorizontal, style]}
        ref={mergedRef}>
        <NativeTreeContext.Provider value>{children}</NativeTreeContext.Provider>
      </HostNativeView>
    </TextInputHostProvider>
  );
}

const styles = StyleSheet.create({
  // The parent's width is the most Yoga offers a `matchContents` host. The content wraps in it.
  matchContentsHorizontal: {
    maxWidth: '100%',
  },
});
