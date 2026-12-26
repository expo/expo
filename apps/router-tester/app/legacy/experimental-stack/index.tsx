import { Link, usePathname } from 'expo-router';
import { Text, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Home() {
  const pathname = usePathname();

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 }}>
      <Text testID="e2e-screen">Home</Text>
      <Text testID="e2e-pathname">{pathname}</Text>
      <Link testID="e2e-goto-details" href="/legacy/experimental-stack/details" asChild>
        <Pressable style={{ backgroundColor: 'rgb(11, 103, 175)', padding: 16, borderRadius: 8 }}>
          <Text style={{ color: '#fff' }}>Go to Details</Text>
        </Pressable>
      </Link>
      <Link testID="e2e-goto-modal" href="/legacy/experimental-stack/modal" asChild>
        <Pressable style={{ backgroundColor: 'rgb(11, 103, 175)', padding: 16, borderRadius: 8 }}>
          <Text style={{ color: '#fff' }}>Open Modal</Text>
        </Pressable>
      </Link>
    </SafeAreaView>
  );
}
