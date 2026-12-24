import {
  ExperimentalStack,
  Link,
  Stack,
  useLocalSearchParams,
  type ErrorBoundaryProps,
} from 'expo-router';
import {
  MultiColumn,
  type MultiColumnName,
  type MultiColumnRef,
} from 'expo-router/unstable-multi-column';
import { useRef, useState } from 'react';
import { Button, Platform, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  MultiColumnDemoContext,
  MultiColumnDemoForeground,
} from '../../../components/multi-column-demo';

export const unstable_settings = { initialRouteName: 'index' };

export function ErrorBoundary({ error }: ErrorBoundaryProps) {
  return (
    <SafeAreaView style={{ flex: 1, padding: 20, gap: 12 }}>
      <Link href="/multi-column" replace asChild>
        <Button title="Choose a layout" />
      </Link>
      <Text>{error.message}</Text>
    </SafeAreaView>
  );
}

export default function MultiColumnLayout() {
  const { configuration } = useLocalSearchParams<{ configuration: string }>();
  const ref = useRef<MultiColumnRef>(null);
  const [foreground, setForeground] = useState<MultiColumnName>();
  const hasPrimary = configuration === 'two' || configuration === 'three';
  const hasSupplementary = configuration === 'three';
  const show = (column: MultiColumnName) => ref.current?.show(column);
  const hide = (column: MultiColumnName) => ref.current?.hide(column);
  const SecondaryStack = Platform.OS === 'ios' ? ExperimentalStack : Stack;

  return (
    <MultiColumnDemoContext value={{ foreground, hasPrimary, hasSupplementary, show, hide }}>
      <MultiColumn
        ref={ref}
        onForegroundColumnChange={setForeground}
        primary={
          hasPrimary ? (
            <SafeAreaView style={{ flex: 1, padding: 16, gap: 12 }}>
              <Text testID="multi-column-primary">Primary</Text>
              <MultiColumnDemoForeground />
              <Button title="Hide primary" onPress={() => hide('primary')} />
              {hasSupplementary && (
                <Button title="Show supplementary" onPress={() => show('supplementary')} />
              )}
              <Button title="Show secondary" onPress={() => show('secondary')} />
            </SafeAreaView>
          ) : undefined
        }
        supplementary={
          hasSupplementary ? (
            <SafeAreaView style={{ flex: 1, padding: 16, gap: 12 }}>
              <Text testID="multi-column-supplementary">Supplementary</Text>
              <MultiColumnDemoForeground />
              <Button title="Show primary" onPress={() => show('primary')} />
              <Button title="Show secondary" onPress={() => show('secondary')} />
            </SafeAreaView>
          ) : undefined
        }
        secondary={
          <SecondaryStack>
            <SecondaryStack.Screen name="index" options={{ title: 'Secondary' }} />
            <SecondaryStack.Screen name="details" options={{ title: 'Details' }} />
          </SecondaryStack>
        }
      />
    </MultiColumnDemoContext>
  );
}
