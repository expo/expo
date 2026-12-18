import type { ExpoConfig } from 'expo/config';
import {
  ConfigPlugin,
  createRunOncePlugin,
  AndroidConfig,
  IOSConfig,
  withPodfileProperties,
  withGradleProperties,
} from 'expo/config-plugins';

import {
  setMLDSA87CodeSigningPodfileProperty,
  usesMLDSA87CodeSigning,
} from '../../utils/build/codeSigning';

let pkg: any;
try {
  pkg = require('../../package.json');
} catch {}

/**
 * The Gradle property that `expo-updates/android/build.gradle` reads to decide whether Bouncy
 * Castle is added to the app. Android verifies ML-DSA-87 signatures with it.
 */
export const ML_DSA_87_GRADLE_PROPERTY = 'EX_UPDATES_ML_DSA_87_CODE_SIGNING';

// when making changes to this config plugin, ensure the same changes are also made in eas-cli and build-tools

const withUpdates: ConfigPlugin = (config) => {
  config = AndroidConfig.Updates.withUpdates(config);
  config = IOSConfig.Updates.withUpdates(config);
  config = withMLDSA87CodeSigning(config);
  return config;
};

const withMLDSA87CodeSigning: ConfigPlugin = (config) => {
  config = withPodfileProperties(config, (config) => {
    config.modResults = setMLDSA87CodeSigningPodfileProperty(config, config.modResults);
    return config;
  });

  return withGradleProperties(config, (config) => {
    config.modResults = setMLDSA87CodeSigningGradleProperty(config, config.modResults);
    return config;
  });
};

/**
 * Sets the Gradle property that adds Bouncy Castle when the app config asks for ML-DSA-87 code
 * signing, and removes it otherwise, so that apps that don't use ML-DSA-87 don't get Bouncy Castle.
 */
export function setMLDSA87CodeSigningGradleProperty(
  config: Pick<ExpoConfig, 'updates'>,
  gradleProperties: AndroidConfig.Properties.PropertiesItem[]
): AndroidConfig.Properties.PropertiesItem[] {
  return AndroidConfig.BuildProperties.updateAndroidBuildProperty(
    gradleProperties,
    ML_DSA_87_GRADLE_PROPERTY,
    usesMLDSA87CodeSigning(config) ? 'true' : null,
    { removePropWhenValueIsNull: true }
  );
}

export default createRunOncePlugin(
  withUpdates,
  pkg?.name || 'expo-updates',
  pkg?.version || '0.0.0'
);
