import { useRouter } from 'expo-router';
import { Button, View } from 'react-native';

import { CanGoBackStatus } from '../../../components/can-go-back-status';

export default function Details() {
  const router = useRouter();

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 }}>
      <CanGoBackStatus />
      <Button testID="e2e-details-go-back" title="Go back" onPress={() => router.back()} />
    </View>
  );
}
