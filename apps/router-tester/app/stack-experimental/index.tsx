import { ExperimentalStack, Link } from 'expo-router';
import { Button, ScrollView, Text } from 'react-native';

export default function Index() {
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <ExperimentalStack.Screen options={{ title: 'Experimental Stack' }} />
      <Link href="/" replace asChild>
        <Button testID="e2e-go-home" title="Go home" />
      </Link>
      <Text testID="e2e-experimental-stack-index">Experimental Stack index</Text>
    </ScrollView>
  );
}
