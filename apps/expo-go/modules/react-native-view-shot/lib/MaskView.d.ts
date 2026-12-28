import React, { type ReactNode } from 'react';
import {
  View,
  type ViewProps,
  type StyleProp,
  type ViewStyle,
  type ColorValue,
} from 'react-native';
export interface MaskViewProps extends Omit<ViewProps, 'nativeID'> {
  /**
   * The color of the solid rectangle rendered over the view in snapshots.
   * Accepts any standard React Native color (hex, rgb, rgba, hsl, named color, etc.).
   * Defaults to "#000000" (fully opaque black).
   *
   * SECURITY NOTE: If a color with an alpha channel below 255 is provided (e.g. "transparent",
   * "rgba(..., alpha < 1)", or 8-digit hex with alpha < 0xFF), underlying content will remain
   * partially or completely visible in screenshots. For guaranteed redaction, use an opaque color.
   */
  maskColor?: ColorValue | string;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}
export declare const MASK_NATIVE_ID_PREFIX = 'rn-view-shot-mask';
/**
 * Normalizes a React Native ColorValue into an 8-character hex string representing AARRGGBB.
 * Returns "ff000000" (opaque black) on fallback or invalid input.
 */
export declare function normalizeMaskColor(color?: ColorValue | string): string;
export type MaskViewRef = React.ComponentRef<typeof View>;
export declare const MaskView: (
  props: MaskViewProps & {
    ref?: React.Ref<MaskViewRef>;
  }
) => React.ReactElement | null;
export default MaskView;
//# sourceMappingURL=MaskView.d.ts.map
