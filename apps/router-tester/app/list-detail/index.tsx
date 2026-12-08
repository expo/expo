import { Link, usePathname } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const ITEMS = ['1', '2', '3'];

export default function List() {
  const pathname = usePathname();

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Link href="/" replace asChild>
          <Button testID="e2e-go-home" title="Go home" />
        </Link>
        <Text testID="e2e-list-detail-pathname">Current Path: {pathname}</Text>
        {ITEMS.map((id) => (
          <Link key={id} href={`/list-detail/${id}`} asChild>
            <Button testID={`e2e-list-detail-item-${id}`} title={`Item ${id}`} />
          </Link>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
