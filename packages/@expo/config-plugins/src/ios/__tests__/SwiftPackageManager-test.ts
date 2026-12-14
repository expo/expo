import type { ExpoConfig } from '@expo/config-types';

import { isSwiftPMEnabled } from '../SwiftPackageManager';

describe(isSwiftPMEnabled, () => {
  const configWithExperiments = (experiments: object) =>
    ({ experiments }) as Pick<ExpoConfig, 'experiments'>;

  it(`returns true when experiments.swiftPackageManager is true`, () => {
    expect(isSwiftPMEnabled(configWithExperiments({ swiftPackageManager: true }))).toBe(true);
  });

  it(`returns false when experiments.swiftPackageManager is not exactly true`, () => {
    expect(isSwiftPMEnabled({})).toBe(false);
    expect(isSwiftPMEnabled(configWithExperiments({}))).toBe(false);
    expect(isSwiftPMEnabled(configWithExperiments({ swiftPackageManager: false }))).toBe(false);
    expect(isSwiftPMEnabled(configWithExperiments({ swiftPackageManager: 'true' }))).toBe(false);
  });
});
