import { Stack } from 'expo-router';

// A cold deep link to `/stack/details` puts `index` below it.
export const unstable_settings = { anchor: 'index' };

export default function Layout() {
  return (
    <Stack>
      <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
    </Stack>
  );
}
