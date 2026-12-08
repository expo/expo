import type { ExpoConfig } from 'expo/config';
import type { ExportedConfig } from 'expo/config-plugins';

import withPodsLinking from '../ios/withPodsLinking';

const targetName = 'ExpoWidgetsTarget';

describe(withPodsLinking, () => {
  it('does not edit the Podfile when Swift Package Manager is enabled', () => {
    const config: ExportedConfig = withPodsLinking(
      {
        name: 'test',
        slug: 'test',
        experiments: { swiftPackageManager: true },
      } as ExpoConfig,
      { targetName }
    );
    expect(config.mods?.ios?.dangerous).toBeUndefined();
  });
});
