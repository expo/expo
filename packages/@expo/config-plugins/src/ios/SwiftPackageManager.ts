import type { ExpoConfig } from '@expo/config-types';

/**
 * Returns whether the app config allows Swift Package Manager for iOS: it does unless
 * `ios.useCocoaPods` is `true`.
 */
export function isSwiftPMEnabled(config: Pick<ExpoConfig, 'experiments' | 'ios'>): boolean {
  // `ios.useCocoaPods` is not in the generated ExpoConfig schema yet.
  const ios: (ExpoConfig['ios'] & { useCocoaPods?: unknown }) | undefined = config.ios;
  return ios?.useCocoaPods !== true;
}
