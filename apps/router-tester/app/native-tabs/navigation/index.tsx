import { usePathname } from 'expo-router';
import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Home() {
  const pathname = usePathname();

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Text style={{ fontSize: 24, fontWeight: '700' }}>Home tab</Text>
        <Text testID="e2e-home-tab-pathname">Pathname: {pathname}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
