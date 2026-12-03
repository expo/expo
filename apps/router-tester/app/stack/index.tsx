import { Link, Stack, useCanGoBack } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';

export default function Index() {
  const canGoBack = useCanGoBack();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Stack' }} />
      <Link href="/" replace asChild>
        <Button testID="e2e-go-home" title="Go home" />
      </Link>
      <Text testID="e2e-use-can-go-back">useCanGoBack: {String(canGoBack)}</Text>
      <Link href="/stack/details" asChild>
        <Button testID="e2e-push-details" title="Push details" />
      </Link>
    </ScrollView>
  );
}
