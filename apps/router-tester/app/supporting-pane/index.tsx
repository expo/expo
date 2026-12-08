import { Link, usePathname } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const SECTIONS = ['comments', 'info'];

export default function Main() {
  const pathname = usePathname();

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Link href="/" replace asChild>
          <Button testID="e2e-go-home" title="Go home" />
        </Link>
        <Text testID="e2e-supporting-pane-pathname">Current Path: {pathname}</Text>
        <Text style={{ fontSize: 24 }}>Document</Text>
        {SECTIONS.map((section) => (
          <Link key={section} href={`/supporting-pane/${section}`} asChild>
            <Button testID={`e2e-supporting-pane-open-${section}`} title={`Open ${section}`} />
          </Link>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
