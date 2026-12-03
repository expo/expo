import { Stack, useCanGoBack, useRouter } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';

export default function Details() {
  const router = useRouter();
  const canGoBack = useCanGoBack();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Details' }} />
      <Text testID="e2e-use-can-go-back">useCanGoBack: {String(canGoBack)}</Text>
      <Button testID="e2e-details-go-back" title="Go back" onPress={() => router.back()} />
    </ScrollView>
  );
}
