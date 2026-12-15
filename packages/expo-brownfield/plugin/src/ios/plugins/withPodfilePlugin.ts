import { type ConfigPlugin, IOSConfig, withDangerousMod, withPodfile } from 'expo/config-plugins';

import type { PluginConfig } from '../types';
import { addManglePlugin, addNewPodsTarget, addPrebuiltSettings } from '../utils';

const withPodfilePlugin: ConfigPlugin<PluginConfig> = (config, pluginConfig) => {
  if (IOSConfig.SwiftPackageManager.isSwiftPMEnabled(config)) {
    return pluginConfig.multipleFrameworks ? withMultipleFrameworksUnsupported(config) : config;
  }
  return withPodfile(config, (config) => {
    if (pluginConfig.multipleFrameworks) {
      config.modResults.contents = addManglePlugin(
        config.modResults.contents,
        pluginConfig.targetName
      );
    }
    config.modResults.contents = addNewPodsTarget(
      config.modResults.contents,
      pluginConfig.targetName
    );
    if (!pluginConfig.buildReactNativeFromSource) {
      config.modResults.contents = addPrebuiltSettings(config.modResults.contents);
    }
    return config;
  });
};

// A dangerous mod runs only during iOS prebuild, so Android-only config evaluation still works.
const withMultipleFrameworksUnsupported: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    'ios',
    async () => {
      throw new Error(
        'expo-brownfield: multipleFrameworks is not supported with Swift Package Manager, because it mangles symbols through a CocoaPods post_install hook. Set multipleFrameworks to false, or remove `experiments.swiftPackageManager` from the app config and run `npx expo prebuild --clean --platform ios`.'
      );
    },
  ]);

export default withPodfilePlugin;
