'use client';

import type {
  ThreePaneScaffoldDestinationItem,
  ThreePaneScaffoldNavigator,
} from '@expo/ui/jetpack-compose';
import { useEffect, useState, type ComponentType, type ReactNode, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import { requireExpoUI } from '../optional-libraries/expo-ui';
import type { PaneLayoutContentProps } from './types';

type PaneScaffoldProps<Role extends string> = {
  ref?: Ref<ThreePaneScaffoldNavigator<Role>>;
  initialDestinationHistory?: ThreePaneScaffoldDestinationItem<Role>[];
  onCurrentDestinationChange?: (destination: ThreePaneScaffoldDestinationItem<Role>) => void;
  children: ReactNode;
};

type PaneScaffoldContentProps<Role extends string> = PaneLayoutContentProps & {
  Scaffold: ComponentType<PaneScaffoldProps<Role>>;
  PrimaryPane: ComponentType<{ children: ReactNode }>;
  SecondaryPane: ComponentType<{ children: ReactNode }>;
  primaryRole: Role;
  secondaryRole: Role;
  // Props that only one scaffold has.
  scaffoldProps?: object;
};

/**
 * Shows the primary route in the primary pane and the focused secondary route in the secondary pane
 * of an `@expo/ui` pane scaffold. The navigation state decides the panes. The scaffold does not
 * handle Back, so a navigator inside a pane gets Back first.
 */
export function PaneScaffoldContent<Role extends string>({
  state,
  descriptors,
  Scaffold,
  PrimaryPane,
  SecondaryPane,
  primaryRole,
  secondaryRole,
  scaffoldProps,
}: PaneScaffoldContentProps<Role>) {
  const {
    expoUI: { Host, RNHostView },
  } = requireExpoUI();
  const [scaffold, setScaffold] = useState<ThreePaneScaffoldNavigator<Role> | null>(null);
  // The router keeps the primary route first and at most one secondary route after it.
  const primary = state.routes[0];
  const secondary = state.index > 0 ? state.routes[state.index] : undefined;
  const hasSecondary = secondary !== undefined;
  // A deep link to a secondary route opens the scaffold on it without an animation.
  const [initialDestinationHistory] = useState(() =>
    hasSecondary ? [{ pane: primaryRole }, { pane: secondaryRole }] : undefined
  );

  // The pane that the native view reports. It is unknown until the native view is ready for calls.
  const [scaffoldPane, setScaffoldPane] = useState<Role>();

  useEffect(() => {
    if (!scaffold || !scaffoldPane) {
      return;
    }
    if (hasSecondary && scaffoldPane === primaryRole) {
      scaffold.navigateTo(secondaryRole);
    } else if (!hasSecondary && scaffoldPane === secondaryRole) {
      // Removes every secondary entry.
      scaffold.navigateBack('popUntilCurrentDestinationChange');
    }
  }, [scaffold, hasSecondary, scaffoldPane, primaryRole, secondaryRole]);

  return (
    <Host style={styles.fill}>
      <Scaffold
        {...scaffoldProps}
        ref={setScaffold}
        initialDestinationHistory={initialDestinationHistory}
        onCurrentDestinationChange={({ pane }) => setScaffoldPane(pane)}>
        <PrimaryPane>
          <RNHostView>
            <View style={styles.fill}>{primary && descriptors[primary.key]!.render()}</View>
          </RNHostView>
        </PrimaryPane>
        <SecondaryPane>
          <RNHostView>
            {/* The key remounts the screen when another secondary route opens. */}
            <View key={secondary?.key} style={styles.fill}>
              {secondary && descriptors[secondary.key]!.render()}
            </View>
          </RNHostView>
        </SecondaryPane>
      </Scaffold>
    </Host>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
