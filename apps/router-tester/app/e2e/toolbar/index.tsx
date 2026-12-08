import { Link, Stack, usePathname } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';

export default function Index() {
  const pathname = usePathname();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Toolbar' }} />
      <Link href="/" replace asChild>
        <Button testID="e2e-go-home" title="Go home" />
      </Link>
      <Text testID="e2e-toolbar-pathname">Pathname: {pathname}</Text>
      <Link href="/e2e/toolbar/header-button" asChild>
        <Button testID="e2e-open-header-button" title="Header button" />
      </Link>
      <Link href="/e2e/toolbar/header-menu" asChild>
        <Button testID="e2e-open-header-menu" title="Header menu" />
      </Link>
      <Link href="/e2e/toolbar/bottom" asChild>
        <Button testID="e2e-open-bottom-toolbar" title="Bottom toolbar" />
      </Link>
    </ScrollView>
  );
}
