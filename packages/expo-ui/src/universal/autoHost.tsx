import type { ReactElement } from 'react';

import { useIsInsideNativeTree } from '../NativeTreeContext';
import { Host } from './Host';
import type { UniversalHostProps } from './Host/types';
import type { UniversalStyle } from './types';

/**
 * Where an automatic `Host` takes its size from.
 * - `content`: the component's own size on both axes.
 * - `style`: the `width` and `height` in the component's style, and the component's own size on
 *   an axis the style leaves out.
 * - `fullWidth`: like `style`, but the full width of the parent when the style sets no `width`,
 *   as a React Native `View` stretches in a column.
 * - `fill`: the parent's size, with the `width` and `height` in the component's style on top.
 */
export type AutoHostSizing = 'content' | 'style' | 'fullWidth' | 'fill';

export type AutoHost = {
  /**
   * The style the component applies to itself. Inside an automatic `Host`, a percentage becomes
   * `'100%'`: the `Host` already resolved it against the parent, and resolving it again inside the
   * `Host` would apply it twice.
   */
  style: UniversalStyle | undefined;
  /**
   * Returns the component in a `Host` when no `Host` is above it, and as is otherwise.
   */
  render: (component: ReactElement) => ReactElement;
};

/**
 * Lets a universal component render without an explicit `Host`.
 * A `Host` or `RNHostView` above the component keeps its boundary, so components grouped under one
 * `Host` still share it.
 */
export function useAutoHost(sizing: AutoHostSizing, style?: UniversalStyle): AutoHost {
  const isInsideHost = useIsInsideNativeTree();
  if (isInsideHost) {
    return { style, render: renderAsIs };
  }
  const hostProps = getHostProps(sizing, style);
  return {
    style: sizing === 'content' ? style : fillResolvedPercentages(style),
    render: (component) => <Host {...hostProps}>{component}</Host>,
  };
}

function renderAsIs(component: ReactElement): ReactElement {
  return component;
}

function getHostProps(sizing: AutoHostSizing, style: UniversalStyle | undefined) {
  if (sizing === 'content') {
    return { matchContents: true } satisfies UniversalHostProps;
  }
  const height = style?.height ?? undefined;
  if (sizing === 'fill') {
    return {
      style: { flex: 1, width: style?.width ?? undefined, height },
      useViewportSizeMeasurement: true,
    } satisfies UniversalHostProps;
  }
  const width = style?.width ?? (sizing === 'fullWidth' ? '100%' : undefined);
  return {
    style: { width, height },
    matchContents: { horizontal: width == null, vertical: height == null },
  } satisfies UniversalHostProps;
}

function fillResolvedPercentages(style: UniversalStyle | undefined): UniversalStyle | undefined {
  if (typeof style?.width !== 'string' && typeof style?.height !== 'string') {
    return style;
  }
  return {
    ...style,
    width: typeof style.width === 'string' ? '100%' : style.width,
    height: typeof style.height === 'string' ? '100%' : style.height,
  };
}
