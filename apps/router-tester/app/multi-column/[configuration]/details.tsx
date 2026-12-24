import { useState } from 'react';
import { Button, ScrollView, Text } from 'react-native';

import { MultiColumnDemoControls } from '../../../components/multi-column-demo';

export default function Details() {
  const [count, setCount] = useState(0);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 12 }}>
      <Text testID="multi-column-detail-count">Count: {count}</Text>
      <Button title="Increment" onPress={() => setCount((value) => value + 1)} />
      <MultiColumnDemoControls />
    </ScrollView>
  );
}
