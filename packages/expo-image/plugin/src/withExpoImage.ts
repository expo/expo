import { ConfigPlugin, createRunOncePlugin, withPodfileProperties } from 'expo/config-plugins';

const pkg = require('../../package.json');

export type Props = {
  /**
   * Whether to leave out the libdav1d decoder. Without it, the system decodes AVIF images.
   * Set this to `false` to decode AVIF images with libdav1d, which needs `expo-image` built from source with CocoaPods.
   * @default true
   * @platform ios
   */
  disableLibdav1d?: boolean;
};

const withExpoImage: ConfigPlugin<Props | void> = (config, props) => {
  const disableLibdav1d = props?.disableLibdav1d ?? true;

  return withPodfileProperties(config, (config) => {
    config.modResults['expo-image.disable-libdav1d'] = disableLibdav1d ? 'true' : 'false';
    return config;
  });
};

export default createRunOncePlugin(withExpoImage, pkg.name, pkg.version);
