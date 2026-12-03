import { Link, Stack, usePathname } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';

export default function Library() {
  const pathname = usePathname();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Library root' }} />
      <Text testID="e2e-library-pathname">Pathname: {pathname}</Text>
      <Link href="/native-tabs/navigation/library/details" push asChild>
        <Button testID="e2e-push-library-details" title="Push details" />
      </Link>
      <Link href="/native-tabs" dismissTo asChild>
        <Button testID="e2e-back-to-native-tabs" title="Back to Native Tabs" />
      </Link>
    </ScrollView>
  );
}
