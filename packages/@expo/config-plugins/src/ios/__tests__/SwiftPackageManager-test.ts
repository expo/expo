import type { ExpoConfig } from '@expo/config-types';

import { isSwiftPMEnabled } from '../SwiftPackageManager';

describe(isSwiftPMEnabled, () => {
  const config = (extra: object) => extra as Pick<ExpoConfig, 'experiments' | 'ios'>;

  it(`returns true when ios.useCocoaPods is not set`, () => {
    expect(isSwiftPMEnabled({})).toBe(true);
    expect(isSwiftPMEnabled(config({ ios: { bundleIdentifier: 'com.app' } }))).toBe(true);
  });

  it(`ignores the removed experiments.swiftPackageManager setting`, () => {
    expect(isSwiftPMEnabled(config({ experiments: { swiftPackageManager: false } }))).toBe(true);
  });

  it(`returns false only when ios.useCocoaPods is exactly true`, () => {
    expect(isSwiftPMEnabled(config({ ios: { useCocoaPods: true } }))).toBe(false);
    expect(isSwiftPMEnabled(config({ ios: { useCocoaPods: false } }))).toBe(true);
    expect(isSwiftPMEnabled(config({ ios: { useCocoaPods: 'true' } }))).toBe(true);
  });
});
