import { Link, Stack, useRouter } from 'expo-router';
import { Button, Pressable, ScrollView, Text, View } from 'react-native';

import { FocusStatus } from '@/components/focus-status';

export default function Preview() {
  const router = useRouter();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Preview' }} />
      <FocusStatus testID="e2e-link-preview-preview-status" />
      <Link href="/e2e/link-preview/details" asChild>
        <Link.Trigger>
          <Pressable
            testID="e2e-link-preview-trigger"
            accessibilityLabel="Open details with preview"
            style={{ backgroundColor: '#ddd', padding: 16, gap: 8 }}>
            <Text>Open details</Text>
            <View style={{ width: 20, height: 20, backgroundColor: 'orange' }} />
            <Text>Long-press to preview</Text>
          </Pressable>
        </Link.Trigger>
        {/* A fixed size keeps the card bounds known to the E2E taps. */}
        <Link.Preview style={{ width: 300, height: 200 }} />
      </Link>
      <Button testID="e2e-link-preview-go-back" title="Go back" onPress={() => router.back()} />
    </ScrollView>
  );
}
