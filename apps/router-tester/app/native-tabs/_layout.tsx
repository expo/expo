import { Stack } from 'expo-router';

// A cold deep link to a scenario puts `index` below it.
export const unstable_settings = { anchor: 'index' };

export default function Layout() {
  return (
    <Stack>
      {/* The scenarios have their own tab bars. A header here would pop the whole scenario. */}
      <Stack.Screen name="navigation" options={{ headerShown: false }} />
      <Stack.Screen name="bar-options" options={{ headerShown: false }} />
      <Stack.Screen name="color-scheme" options={{ headerShown: false }} />
    </Stack>
  );
}
