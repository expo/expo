'use client';

import { requireExpoUI } from '../optional-libraries/expo-ui';
import { PaneScaffoldContent } from '../pane-layout/PaneScaffoldContent';
import type { PaneLayoutContentProps } from '../pane-layout/types';

export function ListDetailContent(props: PaneLayoutContentProps) {
  const {
    expoUI: { ListDetailPaneScaffold },
  } = requireExpoUI(
    "ListDetail on Android requires '@expo/ui'. Install it with `npx expo install @expo/ui` and rebuild your app."
  );
  return (
    <PaneScaffoldContent
      {...props}
      Scaffold={ListDetailPaneScaffold}
      PrimaryPane={ListDetailPaneScaffold.ListPane}
      SecondaryPane={ListDetailPaneScaffold.DetailPane}
      primaryRole="list"
      secondaryRole="detail"
    />
  );
}
