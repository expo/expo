import * as ExpoLinking from 'expo-linking';
import { Linking } from 'react-native';

export function getInitialURLWithTimeout(): string | null | Promise<string | null> {
  if (typeof window === 'undefined') {
    return '';
  } else if (process.env.EXPO_OS === 'ios') {
    // Use the new Expo API for iOS. This has better support for App Clips and handoff.
    return ExpoLinking.getLinkingURL();
  }

  // TODO: Phase this out in favor of expo-linking on Android.
  // Don't add a timeout here. A busy app can take longer to answer, and the deep link would be lost.
  return Linking.getInitialURL().then((url) => url ?? null);
}
