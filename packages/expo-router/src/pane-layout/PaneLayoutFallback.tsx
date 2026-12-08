'use client';

import { useWarnOnce } from '../useDeprecated';
import type { PaneLayoutContentProps } from './types';

/**
 * Shows only the focused route, on platforms that have no pane scaffold.
 */
export function PaneLayoutFallback({
  state,
  descriptors,
  warning,
}: PaneLayoutContentProps & { warning: string }) {
  useWarnOnce(warning);
  const focused = state.routes[state.index];
  return focused ? descriptors[focused.key]!.render() : null;
}
