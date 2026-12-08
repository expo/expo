import { Link, Stack } from 'expo-router';
import { useState } from 'react';
import { Button, ScrollView, Text } from 'react-native';

import { moreIcon } from '../../components/toolbar-icons';

export default function HeaderMenu() {
  const [sortOrder, setSortOrder] = useState('None');

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Header menu' }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu icon={moreIcon} accessibilityLabel="More actions">
          {/* Not inline: Android flattens inline submenus into the parent menu. */}
          <Stack.Toolbar.Menu title="Sort by">
            <Stack.Toolbar.MenuAction onPress={() => setSortOrder('Name')}>
              Sort by name
            </Stack.Toolbar.MenuAction>
            <Stack.Toolbar.MenuAction onPress={() => setSortOrder('Date')}>
              Sort by date
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>
      <Text testID="e2e-header-menu-sort-order">Sort order: {sortOrder}</Text>
      <Link href="/toolbar" dismissTo asChild>
        <Button testID="e2e-back-to-toolbar" title="Back to Toolbar" />
      </Link>
    </ScrollView>
  );
}
