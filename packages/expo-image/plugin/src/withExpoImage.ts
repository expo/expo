import { ConfigPlugin, createRunOncePlugin, withPodfileProperties } from 'expo/config-plugins';

const pkg = require('../../package.json');

export type Props = {
  /**
   * Whether to decode AVIF images with the libdav1d decoder in place of the system decoder.
   * This needs `expo-image` built from source with CocoaPods.
   * @default false
   * @platform ios
   */
  enableLibdav1d?: boolean;
  /**
   * @deprecated This option has no effect. The app does not link libdav1d unless `enableLibdav1d` is `true`.
   * @platform ios
   */
  disableLibdav1d?: boolean;
};

const withExpoImage: ConfigPlugin<Props | void> = (config, props) => {
  const enableLibdav1d = props?.enableLibdav1d ?? false;

  return withPodfileProperties(config, (config) => {
    config.modResults['expo-image.enable-libdav1d'] = enableLibdav1d ? 'true' : 'false';
    return config;
  });
};

export default createRunOncePlugin(withExpoImage, pkg.name, pkg.version);
