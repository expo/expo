import { Stack, usePathname } from 'expo-router';
import { ScrollView, Text } from 'react-native';

export default function Details() {
  const pathname = usePathname();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Library details' }} />
      <Text testID="e2e-library-details-pathname">Pathname: {pathname}</Text>
    </ScrollView>
  );
}
