import { Link, Stack } from 'expo-router';
import { Button, ScrollView } from 'react-native';

import { CanGoBackStatus } from '@/components/can-go-back-status';

export default function Index() {
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Stack' }} />
      <Link href="/" replace asChild>
        <Button testID="e2e-go-home" title="Go home" />
      </Link>
      <CanGoBackStatus />
      <Link href="/e2e/stack/details" push asChild>
        <Button testID="e2e-push-details" title="Push details" />
      </Link>
      <Link href="/e2e/stack/modal" push asChild>
        <Button testID="e2e-open-modal" title="Open modal" />
      </Link>
    </ScrollView>
  );
}
