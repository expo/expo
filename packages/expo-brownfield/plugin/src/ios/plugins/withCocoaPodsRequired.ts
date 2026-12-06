import { type ConfigPlugin, IOSConfig, withDangerousMod } from 'expo/config-plugins';

// A dangerous mod runs only during iOS prebuild, so Android-only config evaluation still works.
const withCocoaPodsRequired: ConfigPlugin = (config) =>
  withDangerousMod(config, [
    'ios',
    async (config) => {
      if (IOSConfig.SwiftPackageManager.isSwiftPMEnabled(config)) {
        throw new Error(
          'expo-brownfield does not support Swift Package Manager. It builds the framework from the CocoaPods workspace. Set `ios.useCocoaPods` to `true` and remove `experiments.swiftPackageManager` from the app config, then run `npx expo prebuild --clean --platform ios`.'
        );
      }
      return config;
    },
  ]);

export default withCocoaPodsRequired;
