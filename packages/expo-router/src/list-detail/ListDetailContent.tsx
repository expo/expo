'use client';

import { useWarnOnce } from '../useDeprecated';
import type { ListDetailContentProps } from './ListDetailContent.types';

/**
 * Shows only the focused route, because the list-detail panes are available only on Android.
 */
export function ListDetailContent({ state, descriptors }: ListDetailContentProps) {
  useWarnOnce(
    'ListDetail shows two panes only on Android. On this platform it shows one route at a time. Add a way back to the list in the detail route, for example a nested Stack or a link.'
  );
  const focused = state.routes[state.index];
  return focused ? descriptors[focused.key]!.render() : null;
}
