import { Link, useLocalSearchParams } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Supporting() {
  const { section } = useLocalSearchParams<{ section: string }>();

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Text testID="e2e-supporting-pane-supporting" style={{ fontSize: 24 }}>
          Supporting: {section}
        </Text>
        {/* iOS and web show one route at a time and have no system Back. */}
        <Link href="/supporting-pane" asChild>
          <Button testID="e2e-supporting-pane-close" title="Close" />
        </Link>
      </ScrollView>
    </SafeAreaView>
  );
}
