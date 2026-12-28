import type { ViewStyle } from 'react-native';

/**
 * Resolves `RNHostView`'s `matchContents` prop to one flag per axis.
 */
export function resolveMatchContents(
  matchContents: boolean | { vertical?: boolean; horizontal?: boolean } | null | undefined
): { horizontal: boolean; vertical: boolean } {
  if (matchContents != null && typeof matchContents === 'object') {
    return {
      horizontal: matchContents.horizontal ?? false,
      vertical: matchContents.vertical ?? false,
    };
  }
  return { horizontal: matchContents ?? false, vertical: matchContents ?? false };
}

/**
 * Resolves a `Host`'s `fitContents` prop to one flag per axis, and to the style that limits the
 * host on those axes. The native host sends the ideal size of its content to Yoga, and this style
 * lets Yoga make the host smaller when its parent has less space.
 */
export function resolveFitContents(
  fitContents: boolean | { vertical?: boolean; horizontal?: boolean } | null | undefined
): { horizontal: boolean; vertical: boolean; style: ViewStyle | undefined } {
  const { horizontal, vertical } = resolveMatchContents(fitContents);
  if (!horizontal && !vertical) {
    return { horizontal, vertical, style: undefined };
  }
  return {
    horizontal,
    vertical,
    style: {
      flexShrink: 1,
      ...(horizontal ? { maxWidth: '100%' } : null),
      ...(vertical ? { maxHeight: '100%' } : null),
    },
  };
}
