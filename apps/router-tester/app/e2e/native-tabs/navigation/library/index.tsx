import { Link, Stack, useNavigation, usePathname } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';

export default function Library() {
  const pathname = usePathname();
  // Pops the category stack, so the test fails when the cold link does not put the index below.
  const categoryNavigation = useNavigation('/e2e/native-tabs');

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Library root' }} />
      <Text testID="e2e-library-pathname">Pathname: {pathname}</Text>
      <Link href="/e2e/native-tabs/navigation/library/details" push asChild>
        <Button testID="e2e-push-library-details" title="Push details" />
      </Link>
      <Button
        testID="e2e-back-to-native-tabs"
        title="Back to Native Tabs"
        onPress={() => categoryNavigation.goBack()}
      />
    </ScrollView>
  );
}
