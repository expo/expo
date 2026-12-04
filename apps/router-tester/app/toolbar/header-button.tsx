import { Link, Stack } from 'expo-router';
import { useState } from 'react';
import { Button, ScrollView, Text } from 'react-native';

import { sendIcon } from '../../components/toolbar-icons';

export default function HeaderButton() {
  const [sent, setSent] = useState(0);
  const [disabled, setDisabled] = useState(false);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      {/* On Android, `headerLeft` replaces the back button unless `headerBackVisible` is set. */}
      <Stack.Screen options={{ title: 'Header button', headerBackVisible: true }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon={sendIcon}
          accessibilityLabel="Send"
          disabled={disabled}
          onPress={() => setSent((count) => count + 1)}
        />
      </Stack.Toolbar>
      <Text testID="e2e-header-button-sent">Sent: {sent}</Text>
      <Button
        testID="e2e-toggle-header-button"
        title={disabled ? 'Enable Send' : 'Disable Send'}
        onPress={() => setDisabled((value) => !value)}
      />
      <Link href="/toolbar" dismissTo asChild>
        <Button testID="e2e-back-to-toolbar" title="Back to Toolbar" />
      </Link>
    </ScrollView>
  );
}
