import type { ConfigPlugin } from 'expo/config-plugins';

import {
  withBuildPropertiesPlugin,
  withCocoaPodsRequired,
  withPodfilePlugin,
  withPodfilePropertiesPlugin,
  withXcodeProjectPlugin,
} from './plugins';
import type { PluginProps } from './types';
import { getPluginConfig } from './utils';

const withIosPlugin: ConfigPlugin<PluginProps> = (config, props) => {
  config = withCocoaPodsRequired(config);
  const pluginConfig = getPluginConfig(props, config);

  config = withXcodeProjectPlugin(config, pluginConfig);
  config = withPodfilePlugin(config, pluginConfig);
  config = withPodfilePropertiesPlugin(config, pluginConfig);
  config = withBuildPropertiesPlugin(config, pluginConfig);

  return config;
};

export default withIosPlugin;
