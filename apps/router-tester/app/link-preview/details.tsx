import { Stack, useIsPreview, useRouter } from 'expo-router';
import { Button, ScrollView, Text, View } from 'react-native';

import { FocusStatus } from '../../components/focus-status';

export default function Details() {
  const router = useRouter();

  if (useIsPreview()) {
    return (
      <View style={{ flex: 1, padding: 20, backgroundColor: '#fff' }}>
        <Text testID="e2e-link-preview-details-preview">Details preview</Text>
      </View>
    );
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Details' }} />
      <FocusStatus testID="e2e-link-preview-details-status" />
      <Button
        testID="e2e-link-preview-details-go-back"
        title="Go back"
        onPress={() => router.back()}
      />
    </ScrollView>
  );
}
