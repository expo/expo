import { NativeDrawer, type NativeDrawerType } from 'expo-router/unstable-native-drawer';
import { useState } from 'react';

import { NativeDrawerTypeContext } from '../../components/native-drawer-screen';

export default function Layout() {
  const [drawerType, setDrawerType] = useState<NativeDrawerType>('modal');

  return (
    <NativeDrawerTypeContext value={{ drawerType, setDrawerType }}>
      <NativeDrawer drawerType={drawerType}>
        <NativeDrawer.Screen name="index" options={{ title: 'Home' }} />
        <NativeDrawer.Screen name="inbox" options={{ title: 'Inbox' }} />
        <NativeDrawer.Screen name="settings" options={{ title: 'Settings', swipeEnabled: false }} />
      </NativeDrawer>
    </NativeDrawerTypeContext>
  );
}
