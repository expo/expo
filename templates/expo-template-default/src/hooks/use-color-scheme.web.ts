import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';

function subscribe(onStoreChange: () => void) {
  const subscription = Appearance.addChangeListener(onStoreChange);
  return () => subscription.remove();
}

export function useColorScheme() {
  // Match the server's fallback during hydration before reading the browser's color scheme.
  return useSyncExternalStore(subscribe, Appearance.getColorScheme, () => 'light');
}
