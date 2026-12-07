import { Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { moreIcon } from '../../components/toolbar-icons';

export default function BottomMenu() {
  const [action, setAction] = useState('None');

  return (
    <>
      <Stack.Screen options={{ title: 'Bottom toolbar menu' }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 20 }}>
        <Text testID="e2e-bottom-menu-action">Message action: {action}</Text>
      </ScrollView>
      <Stack.Toolbar>
        <Stack.Toolbar.Menu icon={moreIcon} title="Message options">
          <Stack.Toolbar.MenuAction onPress={() => setAction('Marked unread')}>
            Mark as unread
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.Menu title="More actions" accessibilityLabel="More message actions">
            <Stack.Toolbar.Label>More actions</Stack.Toolbar.Label>
            <Stack.Toolbar.MenuAction onPress={() => setAction('Copied')}>
              Copy message
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.Menu title="Share actions">
            <Stack.Toolbar.MenuAction onPress={() => setAction('Forwarded')}>
              Forward message
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
          <Stack.Toolbar.MenuAction onPress={() => setAction('Archived')}>
            Archive message
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
    </>
  );
}
