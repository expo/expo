import { Slot, Stack, useSegments } from 'expo-router';

export default function Layout() {
  const segments = useSegments();
  // SplitView cannot be inside a native navigator.
  return segments[1] === 'split-view-mail' ||
    segments[1] === 'split-view-settings-app' ||
    segments[1] === 'split-view-contacts' ? (
    <Slot />
  ) : (
    <Stack screenOptions={{ headerShown: false }} />
  );
}
