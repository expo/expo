import * as ExpoDevMenu from 'expo-dev-menu';
import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton, Header } from '@/components';

// Differs in each JS runtime, so the dev menu E2E flow can tell that Reload ran the bundle again.
const jsLoadId = Math.random().toString(36).slice(2);

const Navigation = () => {
  return (
    <SafeAreaView>
      <Header title="Dev Menu" testID="dev-menu-header" />
      <ActionButton
        title="Open Dev Menu"
        description="Open the dev menu"
        icon="code"
        onPress={() => ExpoDevMenu.openMenu()}
        testID="dev-menu-open"
      />
      <Text testID="dev-menu-js-load-id">{jsLoadId}</Text>
    </SafeAreaView>
  );
};

export default Navigation;
