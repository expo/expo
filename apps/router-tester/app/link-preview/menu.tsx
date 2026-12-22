import { Link, Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Button, Pressable, ScrollView, Text } from 'react-native';

import { FocusStatus } from '../../components/focus-status';

export default function Menu() {
  const router = useRouter();
  const [shareCount, setShareCount] = useState(0);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16 }}>
      <Stack.Screen options={{ title: 'Menu' }} />
      <FocusStatus testID="e2e-link-preview-menu-status" />
      <Text testID="e2e-link-preview-share-count">Shared: {shareCount}</Text>
      {/* Without `asChild`, Link renders a Text, which owns the menu interaction. */}
      <Link href="/link-preview/details" testID="e2e-link-preview-menu-trigger">
        <Link.Trigger>
          <Pressable style={{ backgroundColor: '#ddd', height: 100, width: '100%' }}>
            <Text>Long-press for menu</Text>
          </Pressable>
        </Link.Trigger>
        <Link.Menu title="Actions">
          <Link.MenuAction
            title="Share"
            icon="square.and.arrow.up"
            onPress={() => setShareCount((count) => count + 1)}
          />
        </Link.Menu>
      </Link>
      <Button testID="e2e-link-preview-go-back" title="Go back" onPress={() => router.back()} />
    </ScrollView>
  );
}
