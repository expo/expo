import type { ExpoConfig } from '@expo/config-types';
import { vol } from 'memfs';

import {
  getSwiftPMMarkerPath,
  getSwiftPMMarkerPaths,
  isSwiftPMEnabled,
} from '../SwiftPackageManager';

jest.mock('fs');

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

describe(getSwiftPMMarkerPath, () => {
  const projectRoot = '/app';
  const marker = `${projectRoot}/ios/App.xcodeproj/.spm-injected.json`;

  beforeEach(() => {
    vol.fromJSON({
      [`${projectRoot}/package.json`]: '{}',
      [`${projectRoot}/ios/App.xcodeproj/project.pbxproj`]: '',
    });
  });

  afterEach(() => {
    vol.reset();
  });

  it(`returns the marker inside the Xcode project`, () => {
    vol.writeFileSync(marker, '{}');
    expect(getSwiftPMMarkerPath(projectRoot)).toBe(marker);
  });

  it(`returns null when the Xcode project has no marker`, () => {
    expect(getSwiftPMMarkerPath(projectRoot)).toBeNull();
  });

  it(`returns null when there is no ios directory`, () => {
    vol.reset();
    vol.fromJSON({ [`${projectRoot}/package.json`]: '{}' });
    expect(getSwiftPMMarkerPath(projectRoot)).toBeNull();
  });

  it(`ignores markers outside an Xcode project`, () => {
    vol.fromJSON({
      [`${projectRoot}/ios/.spm-injected.json`]: '{}',
      [`${projectRoot}/ios/Pods/Pods.xcodeproj/project.pbxproj`]: '',
      [`${projectRoot}/ios/Pods/Pods.xcodeproj/.spm-injected.json`]: '{}',
    });
    expect(getSwiftPMMarkerPath(projectRoot)).toBeNull();
  });

  it(`ignores a marker in an .xcodeproj without a project.pbxproj`, () => {
    vol.fromJSON({ [`${projectRoot}/ios/Archived.xcodeproj/.spm-injected.json`]: '{}' });
    expect(getSwiftPMMarkerPath(projectRoot)).toBeNull();
  });
});

describe(getSwiftPMMarkerPaths, () => {
  afterEach(() => {
    vol.reset();
  });

  it(`returns the marker of every Xcode project in the directory, in name order`, () => {
    vol.fromJSON({
      '/app/App/zebra.xcodeproj/project.pbxproj': '',
      '/app/App/zebra.xcodeproj/.spm-injected.json': '{}',
      '/app/App/Unmarked.xcodeproj/project.pbxproj': '',
      '/app/App/alpha.xcodeproj/project.pbxproj': '',
      '/app/App/alpha.xcodeproj/.spm-injected.json': '{}',
    });
    expect(getSwiftPMMarkerPaths('/app/App')).toEqual([
      '/app/App/alpha.xcodeproj/.spm-injected.json',
      '/app/App/zebra.xcodeproj/.spm-injected.json',
    ]);
  });
});
