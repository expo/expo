import { forwardRef } from 'react';
import { View, Platform, processColor } from 'react-native';
import { jsx as _jsx } from 'react/jsx-runtime';
export const MASK_NATIVE_ID_PREFIX = 'rn-view-shot-mask';
let hasWarnedWebOrWindows = false;
/**
 * Normalizes a React Native ColorValue into an 8-character hex string representing AARRGGBB.
 * Returns "ff000000" (opaque black) on fallback or invalid input.
 */
export function normalizeMaskColor(color) {
  if (color === undefined || color === null) {
    return 'ff000000';
  }
  const processed = processColor(color);
  if (typeof processed !== 'number') {
    return 'ff000000';
  }
  // Convert 32-bit signed/unsigned integer to 8-character AARRGGBB hex
  return (processed >>> 0).toString(16).padStart(8, '0');
}
const MaskViewComponent = forwardRef(function MaskView(
  { maskColor = '#000000', style, children, ...rest },
  ref
) {
  if (__DEV__ && !hasWarnedWebOrWindows && (Platform.OS === 'web' || Platform.OS === 'windows')) {
    hasWarnedWebOrWindows = true;
    console.warn(
      `[react-native-view-shot] MaskView is not supported on ${Platform.OS}. Content inside MaskView will not be masked in snapshots.`
    );
  }
  const hexColor = normalizeMaskColor(maskColor);
  return _jsx(View, {
    ...rest,
    ref: ref,
    collapsable: false,
    nativeID: `${MASK_NATIVE_ID_PREFIX}:${hexColor}`,
    style: [{ overflow: 'hidden' }, style, { overflow: 'hidden' }],
    children: children,
  });
});
export const MaskView = MaskViewComponent;
export default MaskView;
//# sourceMappingURL=MaskView.js.map
