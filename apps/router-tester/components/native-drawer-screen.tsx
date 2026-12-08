import { Link, useNavigation, usePathname } from 'expo-router';
import type { NativeDrawerType } from 'expo-router/unstable-native-drawer';
import { createContext, use } from 'react';
import { Button, ScrollView, Text } from 'react-native';

export const NativeDrawerTypeContext = createContext<{
  drawerType: NativeDrawerType;
  setDrawerType: (drawerType: NativeDrawerType) => void;
}>({ drawerType: 'modal', setDrawerType: () => {} });

const DRAWER_TYPES: NativeDrawerType[] = ['modal', 'dismissible', 'permanent'];

export function NativeDrawerScreen({ title }: { title: string }) {
  const pathname = usePathname();
  const navigation = useNavigation<{ openDrawer: () => void; toggleDrawer: () => void }>();
  const { drawerType, setDrawerType } = use(NativeDrawerTypeContext);

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 60, gap: 16 }}>
      <Text testID="e2e-native-drawer-title" style={{ fontSize: 24 }}>
        {title}
      </Text>
      <Text testID="e2e-native-drawer-pathname">Current Path: {pathname}</Text>
      <Button
        testID="e2e-native-drawer-open"
        title="Open drawer"
        onPress={() => navigation.openDrawer()}
      />
      <Button title="Toggle drawer" onPress={() => navigation.toggleDrawer()} />
      <Text>Drawer type: {drawerType}</Text>
      {DRAWER_TYPES.map((type) => (
        <Button key={type} title={`Use ${type}`} onPress={() => setDrawerType(type)} />
      ))}
      <Link href="/" replace asChild>
        <Button testID="e2e-go-home" title="Go home" />
      </Link>
    </ScrollView>
  );
}
