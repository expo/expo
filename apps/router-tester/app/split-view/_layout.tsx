import { Link, type ErrorBoundaryProps } from 'expo-router';
import { SplitView } from 'expo-router/unstable-split-view';
import { Button, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function ErrorBoundary({ error }: ErrorBoundaryProps) {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Link href="/" replace asChild>
          <Button testID="e2e-go-home" title="Go home" />
        </Link>
        <Text testID="e2e-error-message">{error.message}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function Layout() {
  return (
    <SplitView>
      <SplitView.Column />
      <SplitView.Content />
    </SplitView>
  );
}
