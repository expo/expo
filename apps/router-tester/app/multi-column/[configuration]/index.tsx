import { Link } from 'expo-router';
import { Button, ScrollView } from 'react-native';

import { MultiColumnDemoControls } from '../../../components/multi-column-demo';

export default function Secondary() {
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 12 }}>
      <Link href="/multi-column" replace asChild>
        <Button title="Choose a layout" />
      </Link>
      <Link href="./details" relativeToDirectory push asChild>
        <Button title="Push details" />
      </Link>
      <MultiColumnDemoControls />
    </ScrollView>
  );
}
