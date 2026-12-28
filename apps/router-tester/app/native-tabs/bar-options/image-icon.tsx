import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ImageIcon() {
  return (
    <SafeAreaView style={{ flex: 1, padding: 20 }}>
      <Text>
        This tab has a badge and an image icon in its original colors. The selected icon is a
        different image.
      </Text>
    </SafeAreaView>
  );
}
