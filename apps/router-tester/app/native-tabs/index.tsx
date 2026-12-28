import { Link, Stack, usePathname } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';

export default function Index() {
  const pathname = usePathname();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Native Tabs' }} />
      <Link href="/" replace asChild>
        <Button testID="e2e-go-home" title="Go home" />
      </Link>
      <Text testID="e2e-native-tabs-pathname">Pathname: {pathname}</Text>
      <Link href="/native-tabs/navigation" asChild>
        <Button testID="e2e-open-navigation" title="Navigation" />
      </Link>
      <Link href="/native-tabs/bar-options" asChild>
        <Button testID="e2e-open-bar-options" title="Bar options" />
      </Link>
      <Link href="/native-tabs/color-scheme" asChild>
        <Button testID="e2e-open-color-scheme" title="Color scheme" />
      </Link>
    </ScrollView>
  );
}
