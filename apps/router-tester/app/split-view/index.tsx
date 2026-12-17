import { Link } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Index() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Link href="/" replace asChild>
          <Button testID="e2e-go-home" title="Go home" />
        </Link>
        <Text testID="e2e-split-view-content">Split View content</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
