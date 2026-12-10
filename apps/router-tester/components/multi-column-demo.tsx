import type { MultiColumnName } from 'expo-router/unstable-multi-column';
import { createContext, use } from 'react';
import { Button, Text } from 'react-native';

export const MultiColumnDemoContext = createContext<{
  foreground?: MultiColumnName;
  hasPrimary: boolean;
  hasSupplementary: boolean;
  show: (column: MultiColumnName) => void;
  hide: (column: MultiColumnName) => void;
} | null>(null);

export function MultiColumnDemoForeground() {
  const demo = use(MultiColumnDemoContext);
  return <Text>Foreground: {demo?.foreground ?? 'waiting'}</Text>;
}

export function MultiColumnDemoControls() {
  const demo = use(MultiColumnDemoContext);
  if (!demo) {
    return null;
  }

  return (
    <>
      <MultiColumnDemoForeground />
      {demo.hasPrimary && <Button title="Show primary" onPress={() => demo.show('primary')} />}
      {demo.hasSupplementary && (
        <Button title="Show supplementary" onPress={() => demo.show('supplementary')} />
      )}
    </>
  );
}
