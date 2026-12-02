import type { ExpoConfig } from '@expo/config-types';

/**
 * Returns whether the app config allows Swift Package Manager for iOS: it does unless
 * `ios.useCocoaPods` is `true`.
 */
export function isSwiftPMEnabled(config: Pick<ExpoConfig, 'experiments' | 'ios'>): boolean {
  return config.ios?.useCocoaPods !== true;
}
