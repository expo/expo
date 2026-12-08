'use client';

import type { SupportingPaneScaffoldProps } from '@expo/ui/jetpack-compose';

import { requireExpoUI } from '../optional-libraries/expo-ui';
import { PaneScaffoldContent } from '../pane-layout/PaneScaffoldContent';
import type { PaneLayoutContentProps } from '../pane-layout/types';

export function SupportingPaneContent(props: PaneLayoutContentProps) {
  const {
    expoUI: { SupportingPaneScaffold },
  } = requireExpoUI(
    "SupportingPane on Android requires '@expo/ui'. Install it with `npx expo install @expo/ui` and rebuild your app."
  );
  return (
    <PaneScaffoldContent
      {...props}
      Scaffold={SupportingPaneScaffold}
      PrimaryPane={SupportingPaneScaffold.MainPane}
      SecondaryPane={SupportingPaneScaffold.SupportingPane}
      primaryRole="main"
      secondaryRole="supporting"
      // On a narrow window, the main route shows alone instead of above an empty supporting pane.
      scaffoldProps={
        { supportingPaneAdaptStrategy: 'hide' } satisfies Partial<SupportingPaneScaffoldProps>
      }
    />
  );
}
