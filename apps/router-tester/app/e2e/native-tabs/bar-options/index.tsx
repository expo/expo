import { Link } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useState } from 'react';
import { Button, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Options() {
  const [label, setLabel] = useState('Options');

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <NativeTabs.Trigger>
        <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Link href="/e2e/native-tabs" dismissTo asChild>
          <Button testID="e2e-back-to-native-tabs" title="Back to Native Tabs" />
        </Link>
        <Button testID="e2e-rename-tab" title="Rename tab" onPress={() => setLabel('Renamed')} />
        <Text>The tab bar has a hidden third tab. The bottom accessory needs iOS 26 or later.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
