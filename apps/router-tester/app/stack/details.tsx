import { Stack, useRouter } from 'expo-router';
import { HeaderButton } from 'expo-router/react-navigation';
import { Button, ScrollView, Text } from 'react-native';

import { CanGoBackStatus } from '../../components/can-go-back-status';

export default function Details() {
  const router = useRouter();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen
        options={{
          title: 'Details',
          // The E2E test checks that the native tree reports this button as disabled.
          headerRight: () => (
            <HeaderButton accessibilityLabel="Share details" disabled>
              <Text>Share</Text>
            </HeaderButton>
          ),
        }}
      />
      <CanGoBackStatus />
      <Button testID="e2e-details-go-back" title="Go back" onPress={() => router.back()} />
    </ScrollView>
  );
}
