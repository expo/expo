import { Stack, useRouter } from 'expo-router';
import { Button, ScrollView } from 'react-native';

import { CanGoBackStatus } from '../../components/can-go-back-status';

export default function Details() {
  const router = useRouter();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Details' }} />
      <CanGoBackStatus />
      <Button testID="e2e-details-go-back" title="Go back" onPress={() => router.back()} />
    </ScrollView>
  );
}
