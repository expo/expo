import { AndroidConfig, ConfigPlugin, withStringsXml } from 'expo/config-plugins';

import { AndroidSplashConfig } from './types';

const RESIZE_MODE_KEY = 'expo_splash_screen_resize_mode';
const EXIT_ANIMATION_KEY = 'splashscreen_exit_animation';

export const withAndroidSplashStrings: ConfigPlugin<AndroidSplashConfig> = (config, splash) => {
  return withStringsXml(config, (config) => {
    config.modResults = setSplashStrings(
      config.modResults,
      splash.resizeMode,
      splash.exitAnimation
    );
    return config;
  });
};

export function setSplashStrings(
  strings: AndroidConfig.Resources.ResourceXML,
  resizeMode: string,
  exitAnimation: AndroidSplashConfig['exitAnimation'] = 'custom'
): AndroidConfig.Resources.ResourceXML {
  const results = AndroidConfig.Strings.setStringItem(
    [
      AndroidConfig.Resources.buildResourceItem({
        name: RESIZE_MODE_KEY,
        value: resizeMode,
        translatable: false,
      }),
    ],
    strings
  );

  if (exitAnimation === 'custom') {
    return AndroidConfig.Strings.removeStringItem(EXIT_ANIMATION_KEY, results);
  }

  return AndroidConfig.Strings.setStringItem(
    [
      AndroidConfig.Resources.buildResourceItem({
        name: EXIT_ANIMATION_KEY,
        value: exitAnimation,
        translatable: false,
      }),
    ],
    results
  );
}
