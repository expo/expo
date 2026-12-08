'use client';

import type { DrawerValue, NavigationDrawerRef } from '@expo/ui/jetpack-compose';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { requireExpoUI } from '../optional-libraries/expo-ui';
import { getDrawerStatusFromState } from '../react-navigation/drawer/utils/getDrawerStatusFromState';
import { CommonActions, DrawerActions } from '../react-navigation/native';
import { useReconcileTabHistory } from '../standard-navigation/useReconcileTabHistory';
import { useVisibleTabsWithRedirect } from '../standard-navigation/useVisibleTabsWithRedirect';
import type { NativeDrawerContentProps, NativeDrawerType } from './types';
import { useKeepPermanentDrawerClosed } from './useKeepPermanentDrawerClosed';

export function NativeDrawerContent({
  descriptors,
  drawerState,
  navigation,
  drawerType = 'modal',
}: NativeDrawerContentProps) {
  const {
    modifiers: { padding, verticalScroll },
    expoUI: {
      Column,
      Host,
      RNHostView,
      Text,
      NavigationDrawerItem,
      ModalNavigationDrawer,
      ModalDrawerSheet,
      DismissibleNavigationDrawer,
      DismissibleDrawerSheet,
      PermanentNavigationDrawer,
      PermanentDrawerSheet,
    },
  } = requireExpoUI(
    "NativeDrawer on Android requires '@expo/ui'. Install it with `npx expo install @expo/ui` and rebuild your app."
  );
  useReconcileTabHistory();
  const { visibleRoutes, focusedIndex, focusedFallbackRoute } = useVisibleTabsWithRedirect({
    routes: drawerState.routes,
    routeNames: drawerState.routeNames,
    focusedRouteKey: drawerState.routes[drawerState.index]?.key,
    descriptors,
  });
  const focusedRoute = visibleRoutes[focusedIndex];
  const isOpen = getDrawerStatusFromState(drawerState, 'closed') === 'open';

  // Routes that were focused once stay mounted, so they keep their state.
  const [loadedKeys, setLoadedKeys] = useState<string[]>([]);
  if (focusedRoute && !loadedKeys.includes(focusedRoute.key)) {
    setLoadedKeys([...loadedKeys, focusedRoute.key]);
  }

  const [drawer, setDrawer] = useState<NavigationDrawerRef | null>(null);
  // The drawer type that sent its first value. Ref calls before that do nothing.
  const [readyType, setReadyType] = useState<NativeDrawerType>();
  // While a ref call runs, a change event can be older than the call. The call result counts instead.
  const [isCalling, setIsCalling] = useState(false);

  useKeepPermanentDrawerClosed(drawerType, { drawerState, navigation });

  useEffect(() => {
    if (drawerType === 'permanent' || !drawer || readyType !== drawerType) {
      return;
    }
    let isLatestCall = true;
    setIsCalling(true);
    // A swipe can interrupt the animation without a value change event.
    (isOpen ? drawer.open() : drawer.close()).then(
      (value) => {
        if (isLatestCall) {
          setIsCalling(false);
          syncState(navigation, value, isOpen);
        }
      },
      // The call fails when the drawer unmounts first.
      () => {}
    );
    return () => {
      isLatestCall = false;
      setIsCalling(false);
    };
  }, [drawer, readyType, drawerType, isOpen, navigation]);

  if (focusedFallbackRoute) {
    return descriptors[focusedFallbackRoute.key]?.render() ?? null;
  }
  if (!focusedRoute) {
    return null;
  }

  // The permanent drawer ignores the props that only the other drawers use.
  const drawers: Record<NativeDrawerType, typeof ModalNavigationDrawer> = {
    modal: ModalNavigationDrawer,
    dismissible: DismissibleNavigationDrawer,
    permanent: PermanentNavigationDrawer,
  };
  const sheets: Record<NativeDrawerType, typeof ModalDrawerSheet> = {
    modal: ModalDrawerSheet,
    dismissible: DismissibleDrawerSheet,
    permanent: PermanentDrawerSheet,
  };
  const Drawer = drawers[drawerType];
  const DrawerSheet = sheets[drawerType];

  return (
    <Host style={styles.fill}>
      <Drawer
        ref={setDrawer}
        initialValue={isOpen ? 'open' : 'closed'}
        gesturesEnabled={descriptors[focusedRoute.key]?.options.swipeEnabled ?? true}
        onCurrentValueChange={(value) => {
          // The first value comes on mount. The effect then applies the navigation state.
          if (readyType !== drawerType) {
            setReadyType(drawerType);
          } else if (!isCalling) {
            syncState(navigation, value, isOpen);
          }
        }}>
        <Drawer.DrawerContent>
          <DrawerSheet>
            <Column modifiers={[verticalScroll()]}>
              {visibleRoutes.map((route) => (
                <NavigationDrawerItem
                  key={route.key}
                  selected={route.key === focusedRoute.key}
                  // Material 3 `NavigationDrawerItemDefaults.ItemPadding`.
                  modifiers={[padding(12, 0, 12, 0)]}
                  onClick={() =>
                    navigation.dispatch({
                      ...(route.key === focusedRoute.key
                        ? DrawerActions.closeDrawer()
                        : CommonActions.navigate(route)),
                      target: drawerState.key,
                    })
                  }>
                  <NavigationDrawerItem.Label>
                    <Text>{descriptors[route.key]?.options.title ?? route.name}</Text>
                  </NavigationDrawerItem.Label>
                </NavigationDrawerItem>
              ))}
            </Column>
          </DrawerSheet>
        </Drawer.DrawerContent>
        <Drawer.Content>
          <RNHostView>
            <View style={styles.fill}>
              {visibleRoutes
                .filter((route) => loadedKeys.includes(route.key))
                .map((route) => (
                  <View
                    key={route.key}
                    style={[
                      StyleSheet.absoluteFill,
                      route.key !== focusedRoute.key && styles.hidden,
                    ]}>
                    {descriptors[route.key]!.render()}
                  </View>
                ))}
            </View>
          </RNHostView>
        </Drawer.Content>
      </Drawer>
    </Host>
  );
}

// Dispatches the native value when the navigation state differs from it, for example after a swipe or Back.
function syncState(
  navigation: NativeDrawerContentProps['navigation'],
  value: DrawerValue,
  isOpen: boolean
) {
  if ((value === 'open') !== isOpen) {
    navigation.dispatch(
      value === 'open' ? DrawerActions.openDrawer() : DrawerActions.closeDrawer()
    );
  }
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: 'none' },
});
