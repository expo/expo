import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  getPodInstallAppDirs,
  updateModuleTemplateVersions,
  updateReactNativePatchVersion,
} from './BumpReactNativeVersion';

describe('getPodInstallAppDirs', () => {
  it('maps tracked Podfile.lock paths to unique app dirs', () => {
    assert.deepEqual(
      getPodInstallAppDirs([
        'apps/bare-expo/ios/Podfile.lock',
        'apps/brownfield-tester/integrated/ios/Podfile.lock',
        'apps/bare-expo/ios/Podfile.lock',
      ]),
      ['apps/bare-expo', 'apps/brownfield-tester/integrated']
    );
  });
});

describe('updateReactNativePatchVersion', () => {
  it('moves only the versioned react-native patch to the new version', () => {
    const workspace = (version: string) =>
      [
        'patchedDependencies:',
        "  '@react-native-community/slider': patches/@react-native-community+slider.patch",
        `  react-native@${version}: patches/react-native.patch`,
        '  react-native-maps: patches/react-native-maps.patch',
        'overrides:',
        '  react-native: 0.89.1',
      ].join('\n');

    assert.equal(
      updateReactNativePatchVersion(workspace('0.89.1'), '0.90.0-rc.0'),
      workspace('0.90.0-rc.0')
    );
  });
});

describe('updateModuleTemplateVersions', () => {
  it('bumps react-native and @react-native/* versions in the EJS module template', () => {
    const template = [
      '  "devDependencies": {',
      '<% if (usesExpoUI) { -%>',
      '    "@expo/ui": "~58.0.14",',
      '<% } -%>',
      '    "@react-native/jest-preset": "0.88.0-rc.3",',
      '    "react": "19.3.0",',
      '    "react-native": "0.88.0-rc.3"',
      '  },',
      '  "peerDependencies": {',
      '    "react-native": "*"',
      '  }',
    ].join('\n');

    assert.equal(
      updateModuleTemplateVersions(template, '0.88.0'),
      template.replaceAll('"0.88.0-rc.3"', '"0.88.0"')
    );
  });
});
