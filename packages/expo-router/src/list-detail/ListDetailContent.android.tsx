'use client';

import type {
  ListDetailPaneScaffoldProps,
  ListDetailPaneScaffoldRef,
} from '@expo/ui/jetpack-compose';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { requireExpoUI } from '../optional-libraries/expo-ui';
import type { ListDetailContentProps } from './ListDetailContent.types';

/**
 * Shows the list route in the list pane and the focused detail route in the detail pane.
 * The navigation state decides the panes. The scaffold does not handle Back, so a navigator
 * inside a pane gets Back first.
 */
export function ListDetailContent({ state, descriptors }: ListDetailContentProps) {
  const {
    expoUI: { Host, RNHostView, ListDetailPaneScaffold },
  } = requireExpoUI(
    "ListDetail on Android requires '@expo/ui'. Install it with `npx expo install @expo/ui` and rebuild your app."
  );
  const [scaffold, setScaffold] = useState<ListDetailPaneScaffoldRef | null>(null);
  // The router keeps the list route first and at most one detail route after it.
  const list = state.routes[0];
  const detail = state.index > 0 ? state.routes[state.index] : undefined;
  const hasDetail = detail !== undefined;
  // A deep link to a detail opens the scaffold on the detail without an animation.
  const [initialDestinationHistory] = useState<
    ListDetailPaneScaffoldProps['initialDestinationHistory']
  >(() => (hasDetail ? [{ pane: 'list' }, { pane: 'detail' }] : undefined));

  // The pane that the native view reports. It is unknown until the native view is ready for calls.
  const [scaffoldPane, setScaffoldPane] = useState<'list' | 'detail'>();

  useEffect(() => {
    if (!scaffold || !scaffoldPane) {
      return;
    }
    if (hasDetail && scaffoldPane === 'list') {
      scaffold.navigateTo('detail');
    } else if (!hasDetail && scaffoldPane === 'detail') {
      // Removes every detail entry.
      scaffold.navigateBack('popUntilCurrentDestinationChange');
    }
  }, [scaffold, hasDetail, scaffoldPane]);

  return (
    <Host style={styles.fill}>
      <ListDetailPaneScaffold
        ref={setScaffold}
        initialDestinationHistory={initialDestinationHistory}
        onCurrentDestinationChange={({ pane }) => setScaffoldPane(pane)}>
        <ListDetailPaneScaffold.ListPane>
          <RNHostView>
            <View style={styles.fill}>{list && descriptors[list.key]!.render()}</View>
          </RNHostView>
        </ListDetailPaneScaffold.ListPane>
        <ListDetailPaneScaffold.DetailPane>
          <RNHostView>
            {/* The key remounts the screen when another detail is selected. */}
            <View key={detail?.key} style={styles.fill}>
              {detail && descriptors[detail.key]!.render()}
            </View>
          </RNHostView>
        </ListDetailPaneScaffold.DetailPane>
      </ListDetailPaneScaffold>
    </Host>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
