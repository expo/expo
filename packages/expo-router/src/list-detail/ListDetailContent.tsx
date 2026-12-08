'use client';

import { PaneLayoutFallback } from '../pane-layout/PaneLayoutFallback';
import type { PaneLayoutContentProps } from '../pane-layout/types';

export function ListDetailContent(props: PaneLayoutContentProps) {
  return (
    <PaneLayoutFallback
      {...props}
      warning="ListDetail shows two panes only on Android. On this platform it shows one route at a time. Add a way back to the list in the detail route, for example a nested Stack or a link."
    />
  );
}
