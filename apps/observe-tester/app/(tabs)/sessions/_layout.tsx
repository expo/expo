import { Stack } from 'expo-router';

import { useTheme } from '@/utils/theme';

export default function SessionsLayout() {
  const theme = useTheme();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.background.screen },
        headerTintColor: theme.text.default,
      }}>
      <Stack.Screen name="index" options={{ title: 'Sessions' }} />
      <Stack.Screen name="main" options={{ title: 'Main session' }} />
      <Stack.Screen name="foreground" options={{ title: 'Foreground session' }} />
      <Stack.Screen name="[id]" options={{ title: 'Session' }} />
      <Stack.Screen name="orphaned/[index]" options={{ title: 'Startup crash' }} />
    </Stack>
  );
}
