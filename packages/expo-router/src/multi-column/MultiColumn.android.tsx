import type {
  ListDetailPaneScaffoldRef,
  ListDetailPaneScaffoldRole,
  NavigationDrawerRef,
} from '@expo/ui/jetpack-compose';
import {
  use,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { requireExpoUI } from '../optional-libraries/expo-ui';
import { NavigationContext } from '../react-navigation/core';
import { hasColumnContent, validateColumns } from './types';
import type { MultiColumnName, MultiColumnProps } from './types';

const paneOfColumn = {
  supplementary: 'list',
  secondary: 'detail',
} as const satisfies Record<Exclude<MultiColumnName, 'primary'>, ListDetailPaneScaffoldRole>;

export function MultiColumn(props: MultiColumnProps) {
  const hasPrimary = hasColumnContent(props.primary);
  const hasSupplementary = hasColumnContent(props.supplementary);
  validateColumns(hasPrimary, hasSupplementary);
  if (!hasPrimary) {
    return <SingleColumn {...props} />;
  }
  return <MultiColumnDrawer {...props} hasSupplementary={hasSupplementary} />;
}

function SingleColumn({ secondary, ref, onForegroundColumnChange }: MultiColumnProps) {
  const reportForeground = useEffectEvent(() => onForegroundColumnChange?.('secondary'));
  useEffect(() => {
    reportForeground();
  }, []);
  useImperativeHandle(ref, () => ({ show() {}, hide() {} }), []);
  return secondary;
}

function MultiColumnDrawer({
  primary,
  supplementary,
  secondary,
  onForegroundColumnChange,
  ref,
  hasSupplementary,
}: MultiColumnProps & { hasSupplementary: boolean }) {
  const {
    expoUI: { Host, ModalNavigationDrawer, ModalDrawerSheet, ListDetailPaneScaffold },
  } = requireExpoUI(
    "MultiColumn on Android requires '@expo/ui'. Install it with `npx expo install @expo/ui` and rebuild your app."
  );
  const [drawer, setDrawer] = useState<NavigationDrawerRef | null>(null);
  const [listDetail, setListDetail] = useState<ListDetailPaneScaffoldRef | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  // The scaffold starts on the list pane when it has no initial history.
  const [pane, setPane] = useState<ListDetailPaneScaffoldRole>('list');
  const pendingPane = useRef<ListDetailPaneScaffoldRole | undefined>(undefined);
  const navigation = use(NavigationContext);

  const contentColumn = hasSupplementary && pane === 'list' ? 'supplementary' : 'secondary';
  const foreground = isDrawerOpen ? 'primary' : contentColumn;
  const reportForeground = useEffectEvent((column: MultiColumnName) => {
    onForegroundColumnChange?.(column);
  });
  useEffect(() => {
    reportForeground(foreground);
  }, [foreground]);

  useEffect(() => {
    if (!isDrawerOpen || !drawer) {
      return;
    }
    // With predictive Back disabled, React Native can get Back ahead of the Compose drawer.
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (navigation && !navigation.isFocused()) {
        return false;
      }
      drawer.close();
      return true;
    });
    return () => subscription.remove();
  }, [drawer, isDrawerOpen, navigation]);

  const navigateTo = (target: ListDetailPaneScaffoldRole) => {
    if (listDetail && (pendingPane.current ?? pane) !== target) {
      pendingPane.current = target;
      listDetail.navigateTo(target);
    }
  };

  useImperativeHandle(ref, () => ({
    show(column) {
      if (column === 'primary') {
        drawer?.open();
        return;
      }
      if (column === 'supplementary' && !hasSupplementary) {
        return;
      }
      // The modal drawer covers the other columns.
      drawer?.close();
      navigateTo(paneOfColumn[column]);
    },
    hide(column) {
      if (column === 'primary') {
        drawer?.close();
        return;
      }
      navigateTo(column === 'supplementary' ? 'detail' : 'list');
    },
  }));

  return (
    <Host style={styles.fill}>
      <ModalNavigationDrawer
        ref={setDrawer}
        onCurrentValueChange={(value) => setIsDrawerOpen(value === 'open')}>
        <ModalNavigationDrawer.DrawerContent>
          <ModalDrawerSheet>
            <ColumnHost>{primary}</ColumnHost>
          </ModalDrawerSheet>
        </ModalNavigationDrawer.DrawerContent>
        <ModalNavigationDrawer.Content>
          {hasSupplementary ? (
            <ListDetailPaneScaffold
              ref={setListDetail}
              onCurrentDestinationChange={(destination) => {
                setPane(destination.pane);
                if (pendingPane.current === destination.pane) {
                  pendingPane.current = undefined;
                }
              }}>
              <ListDetailPaneScaffold.ListPane>
                <ColumnHost>{supplementary}</ColumnHost>
              </ListDetailPaneScaffold.ListPane>
              <ListDetailPaneScaffold.DetailPane>
                <ColumnHost>{secondary}</ColumnHost>
              </ListDetailPaneScaffold.DetailPane>
            </ListDetailPaneScaffold>
          ) : (
            <ColumnHost>{secondary}</ColumnHost>
          )}
        </ModalNavigationDrawer.Content>
      </ModalNavigationDrawer>
    </Host>
  );
}

function ColumnHost({ children }: { children: ReactNode }) {
  const {
    expoUI: { RNHostView },
  } = requireExpoUI();
  return (
    <RNHostView>
      <View style={styles.fill}>{children}</View>
    </RNHostView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
