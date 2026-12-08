import { Link, useLocalSearchParams } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Text testID="e2e-list-detail-detail" style={{ fontSize: 24 }}>
          Item {id}
        </Text>
        {/* iOS and web show one route at a time and have no system Back. */}
        <Link href="/list-detail" asChild>
          <Button testID="e2e-list-detail-back" title="Back to list" />
        </Link>
      </ScrollView>
    </SafeAreaView>
  );
}
