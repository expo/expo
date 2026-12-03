import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Hidden() {
  return (
    <SafeAreaView style={{ flex: 1, padding: 20 }}>
      <Text>The tab bar does not show this tab.</Text>
    </SafeAreaView>
  );
}
