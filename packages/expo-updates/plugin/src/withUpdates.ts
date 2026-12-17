import type { ExpoConfig } from 'expo/config';
import {
  ConfigPlugin,
  createRunOncePlugin,
  AndroidConfig,
  IOSConfig,
  WarningAggregator,
  withExpoPlist,
  withGradleProperties,
} from 'expo/config-plugins';

let pkg: any;
try {
  pkg = require('../../package.json');
} catch {}

const ML_DSA_87_ALGORITHM = 'ml-dsa-87';

/**
 * The Gradle property that `expo-updates/android/build.gradle` reads to decide whether Bouncy
 * Castle is added to the app. Android verifies ML-DSA-87 signatures with it.
 */
export const ML_DSA_87_GRADLE_PROPERTY = 'EX_UPDATES_ML_DSA_87_CODE_SIGNING';

/** The first iOS version that can verify ML-DSA-87 signatures. */
const ML_DSA_87_MINIMUM_IOS_MAJOR_VERSION = 26;

// when making changes to this config plugin, ensure the same changes are also made in eas-cli and build-tools

const withUpdates: ConfigPlugin = (config) => {
  config = AndroidConfig.Updates.withUpdates(config);
  config = IOSConfig.Updates.withUpdates(config);
  config = withMLDSA87CodeSigning(config);
  return config;
};

const withMLDSA87CodeSigning: ConfigPlugin = (config) => {
  // The warning is added in a mod, because mods run once in a prebuild and the plugin itself runs
  // each time the app config is read, which would print the warning several times.
  config = withExpoPlist(config, (config) => {
    const warning = getMLDSA87DeploymentTargetWarning(config);
    if (warning) {
      WarningAggregator.addWarningIOS('updates.codeSigningMetadata.alg', warning);
    }
    return config;
  });

  return withGradleProperties(config, (config) => {
    config.modResults = setMLDSA87CodeSigningGradleProperty(config, config.modResults);
    return config;
  });
};

function usesMLDSA87CodeSigning(config: Pick<ExpoConfig, 'updates'>): boolean {
  // The app config types of an older `expo` package may not list this algorithm.
  const alg: string | undefined = config.updates?.codeSigningMetadata?.alg;
  return alg === ML_DSA_87_ALGORITHM;
}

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

/**
 * Returns a warning when the app config asks for ML-DSA-87 code signing and the app can be
 * installed on an iOS version that cannot verify it. Returns null when there is nothing to warn
 * about.
 */
export function getMLDSA87DeploymentTargetWarning(
  config: Pick<ExpoConfig, 'updates' | 'ios' | 'plugins'>
): string | null {
  if (!usesMLDSA87CodeSigning(config)) {
    return null;
  }

  const deploymentTarget = getIosDeploymentTarget(config);
  const majorVersion = deploymentTarget ? parseInt(deploymentTarget, 10) : NaN;
  if (majorVersion >= ML_DSA_87_MINIMUM_IOS_MAJOR_VERSION) {
    return null;
  }

  const currentValue = deploymentTarget
    ? `ios.deploymentTarget is "${deploymentTarget}"`
    : 'ios.deploymentTarget is not set';
  return (
    `updates.codeSigningMetadata.alg is "${ML_DSA_87_ALGORITHM}", which devices can verify from iOS ${ML_DSA_87_MINIMUM_IOS_MAJOR_VERSION}, and ${currentValue}. ` +
    `Devices on an earlier iOS version start with updates disabled: they run the update embedded in the build and don't receive updates over the air. ` +
    `To reach every device, set ios.deploymentTarget to "${ML_DSA_87_MINIMUM_IOS_MAJOR_VERSION}.0", or sign updates with "rsa-v1_5-sha256".`
  );
}

function getIosDeploymentTarget(config: Pick<ExpoConfig, 'ios' | 'plugins'>): string | null {
  if (config.ios?.deploymentTarget) {
    return config.ios.deploymentTarget;
  }

  // `expo-build-properties` also accepts the deployment target, in an option that is deprecated
  // in favor of `ios.deploymentTarget`.
  for (const plugin of config.plugins ?? []) {
    if (Array.isArray(plugin) && plugin[0] === 'expo-build-properties') {
      const deploymentTarget = plugin[1]?.ios?.deploymentTarget;
      return typeof deploymentTarget === 'string' ? deploymentTarget : null;
    }
  }
  return null;
}

export default createRunOncePlugin(
  withUpdates,
  pkg?.name || 'expo-updates',
  pkg?.version || '0.0.0'
);
