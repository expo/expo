import { Link } from 'expo-router';
import { Button, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function MultiColumnIndex() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={{ padding: 20, gap: 12 }}>
        <Link href="/" replace asChild>
          <Button title="Go home" />
        </Link>
        <Link href="/multi-column/one" asChild>
          <Button title="Secondary only" />
        </Link>
        <Link href="/multi-column/two" asChild>
          <Button title="Primary and secondary" />
        </Link>
        <Link href="/multi-column/three" asChild>
          <Button title="Primary, supplementary, and secondary" />
        </Link>
      </View>
    </SafeAreaView>
  );
}
