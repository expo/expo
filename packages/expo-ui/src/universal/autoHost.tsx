import type { ReactElement } from 'react';

import { useIsInsideNativeTree } from '../NativeTreeContext';
import { Host } from './Host';
import type { UniversalHostProps } from './Host/types';
import { isUniversalPercentage, type UniversalDimension } from './modifierUtils';
import type { UniversalStyle } from './types';

/**
 * Where an automatic `Host` takes its size from.
 * - `content`: the component's own size on both axes.
 * - `style`: the `width` and `height` in the component's style, and the component's own size on
 *   an axis the style leaves out.
 * - `fullWidth`: like `style`, but the full width of the parent when the style sets no `width`.
 *   The component keeps its own width inside that `Host`.
 * - `stretch`: like `fullWidth`, and the component also takes the full width of the `Host`, as a
 *   React Native `View` stretches in a column.
 * - `fill`: the parent's size, with the `width` in the component's style on top. When the style
 *   sets a `height`, like `fullWidth`.
 *
 * Only a number or a valid percentage in the style sizes the `Host`.
 */
export type AutoHostSizing = 'content' | 'style' | 'fullWidth' | 'stretch' | 'fill';

export type AutoHost = {
  /**
   * The style the component applies to itself. Inside an automatic `Host`, a percentage becomes
   * `'100%'`: the `Host` already resolved it against the parent, and resolving it again inside the
   * `Host` would apply it twice. With `stretch`, a missing `width` becomes `'100%'` too.
   */
  style: UniversalStyle | undefined;
  /**
   * Returns the component in a `Host` when no `Host` is above it, and as is otherwise.
   */
  render: (component: ReactElement) => ReactElement;
};

/**
 * Lets a universal component render without an explicit `Host`.
 * A `Host` above the component keeps its boundary, so components grouped under one `Host` still
 * share it. An `RNHostView` starts React Native content again, so a component inside it gets its
 * own `Host`.
 */
export function useAutoHost(sizing: AutoHostSizing, style?: UniversalStyle): AutoHost {
  const isInsideHost = useIsInsideNativeTree();
  if (isInsideHost) {
    return { style, render: renderAsIs };
  }
  const hostProps = getHostProps(sizing, style);
  return {
    style: getComponentStyle(sizing, style),
    render: (component) => <Host {...hostProps}>{component}</Host>,
  };
}

function renderAsIs(component: ReactElement): ReactElement {
  return component;
}

function getHostProps(
  sizing: AutoHostSizing,
  style: UniversalStyle | undefined
): UniversalHostProps {
  if (sizing === 'content') {
    return { matchContents: true };
  }
  const width = toHostDimension(style?.width);
  const height = toHostDimension(style?.height);
  if (sizing === 'fill' && height === undefined) {
    return { style: { flex: 1, width }, useViewportSizeMeasurement: true };
  }
  const hostWidth = width ?? (sizing === 'style' ? undefined : '100%');
  return {
    style: { width: hostWidth, height },
    matchContents: { horizontal: hostWidth === undefined, vertical: height === undefined },
  };
}

function toHostDimension(value: UniversalDimension | undefined) {
  return typeof value === 'number' || isUniversalPercentage(value) ? value : undefined;
}

function getComponentStyle(
  sizing: AutoHostSizing,
  style: UniversalStyle | undefined
): UniversalStyle | undefined {
  if (sizing === 'content') {
    return style;
  }
  const width =
    sizing === 'stretch' && style?.width == null ? '100%' : resolvedByHost(style?.width);
  const height = resolvedByHost(style?.height);
  if (width === style?.width && height === style?.height) {
    return style;
  }
  return { ...style, width, height };
}

function resolvedByHost(value: UniversalDimension | undefined) {
  return isUniversalPercentage(value) ? '100%' : value;
}
