import { Link, Stack } from 'expo-router';
import { useState } from 'react';
import { Button, ScrollView, Text } from 'react-native';

import { micIcon, moreIcon, sendIcon } from '../../components/toolbar-icons';

export default function Bottom() {
  const [recorded, setRecorded] = useState(0);
  const [hidden, setHidden] = useState(false);

  return (
    <>
      <Stack.Screen options={{ title: 'Bottom toolbar' }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Text testID="e2e-bottom-toolbar-recorded">Recorded: {recorded}</Text>
        <Button
          testID="e2e-toggle-bottom-button"
          title={hidden ? 'Show Record' : 'Hide Record'}
          onPress={() => setHidden((value) => !value)}
        />
        <Link href="/toolbar" dismissTo asChild>
          <Button testID="e2e-back-to-toolbar" title="Back to Toolbar" />
        </Link>
        <Text>The bottom toolbar needs iOS 18 or later.</Text>
      </ScrollView>
      <Stack.Toolbar>
        <Stack.Toolbar.Spacer />
        <Stack.Toolbar.Button
          icon={micIcon}
          accessibilityLabel="Record"
          hidden={hidden}
          onPress={() => setRecorded((count) => count + 1)}
        />
        {/* No `accessibilityLabel`: the E2E test checks that Android names them by label. */}
        <Stack.Toolbar.Button icon={sendIcon}>Share recording</Stack.Toolbar.Button>
        <Stack.Toolbar.Menu icon={moreIcon} title="Recording options" disabled>
          <Stack.Toolbar.MenuAction>Delete recording</Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Spacer />
      </Stack.Toolbar>
    </>
  );
}
