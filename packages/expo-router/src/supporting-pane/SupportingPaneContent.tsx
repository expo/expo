'use client';

import { PaneLayoutFallback } from '../pane-layout/PaneLayoutFallback';
import type { PaneLayoutContentProps } from '../pane-layout/types';

export function SupportingPaneContent(props: PaneLayoutContentProps) {
  return (
    <PaneLayoutFallback
      {...props}
      warning="SupportingPane shows two panes only on Android. On this platform it shows one route at a time. Add a way back to the main route in the supporting route, for example a nested Stack or a link."
    />
  );
}
