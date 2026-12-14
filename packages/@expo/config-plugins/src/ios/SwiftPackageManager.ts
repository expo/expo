import type { ExpoConfig } from '@expo/config-types';

/** Returns whether the app config enables Swift Package Manager for iOS. */
export function isSwiftPMEnabled(config: Pick<ExpoConfig, 'experiments' | 'ios'>): boolean {
  // `experiments.swiftPackageManager` is not in the generated ExpoConfig schema yet.
  const experiments: (ExpoConfig['experiments'] & { swiftPackageManager?: unknown }) | undefined =
    config.experiments;
  return experiments?.swiftPackageManager === true;
}
