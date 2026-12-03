import { Link } from 'expo-router';
import { View } from 'react-native';

import { CanGoBackStatus } from '../../../components/can-go-back-status';

export default function Index() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 }}>
      <Link testID="e2e-go-home" href="/legacy" replace>
        Go Home
      </Link>
      <CanGoBackStatus />
      <Link testID="e2e-push-details" href="/legacy/can-go-back/details">
        Push details
      </Link>
      <Link testID="e2e-push-tabs-second" href="/legacy/can-go-back/tabs/second">
        Push tabs (second tab)
      </Link>
      <Link testID="e2e-push-modal" href="/legacy/can-go-back/modal">
        Push modal
      </Link>
    </View>
  );
}
