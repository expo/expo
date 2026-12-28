import { Stack } from 'expo-router';
import { ScrollView, Text } from 'react-native';

import { CanGoBackStatus } from '../../components/can-go-back-status';

export default function Modal() {
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Modal' }} />
      <Text testID="e2e-stack-modal">Modal content</Text>
      <CanGoBackStatus />
    </ScrollView>
  );
}
