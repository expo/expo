import { Stack } from 'expo-router';
import { ScrollView, Text } from 'react-native';

export default function Modal() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 20 }}>
      <Stack.Screen options={{ title: 'Modal' }} />
      <Text testID="e2e-stack-modal">Modal content</Text>
    </ScrollView>
  );
}
