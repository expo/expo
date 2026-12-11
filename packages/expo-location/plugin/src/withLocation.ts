import { generateImageAsync } from '@expo/image-utils';
import {
  AndroidConfig,
  ConfigPlugin,
  IOSConfig,
  createRunOncePlugin,
  withInfoPlist,
  withDangerousMod,
  withAndroidManifest,
  withPodfileProperties,
} from 'expo/config-plugins';
import { writeFileSync, unlinkSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';

const pkg = require('../../package.json');
const LOCATION_USAGE = 'Allow $(PRODUCT_NAME) to access your location';
const MOTION_USAGE = 'Allow $(PRODUCT_NAME) to detect your current motion activity';
const FULL_ACCURACY_USAGE = 'Allow $(PRODUCT_NAME) to access your precise location';

export const FULL_ACCURACY_PURPOSE_KEY = 'ExpoLocationFullAccuracy';
const MOTION_ACTIVITY_ENABLED_KEY = 'ExpoLocation_motionActivityEnabled';
const FINE_LOCATION_PERMISSION = 'android.permission.ACCESS_FINE_LOCATION';
const USES_PERMISSION_FLAGS_ATTRIBUTE = 'android:usesPermissionFlags';
const ONLY_FOR_LOCATION_BUTTON_FLAG = 'onlyForLocationButton';

type DPIString = 'mdpi' | 'hdpi' | 'xhdpi' | 'xxhdpi' | 'xxxhdpi';
type dpiMap = Record<DPIString, { folderName: string; scale: number }>;

export const ANDROID_RES_PATH = 'android/app/src/main/res/';
export const dpiValues: dpiMap = {
  mdpi: { folderName: 'mipmap-mdpi', scale: 1 },
  hdpi: { folderName: 'mipmap-hdpi', scale: 1.5 },
  xhdpi: { folderName: 'mipmap-xhdpi', scale: 2 },
  xxhdpi: { folderName: 'mipmap-xxhdpi', scale: 3 },
  xxxhdpi: { folderName: 'mipmap-xxxhdpi', scale: 4 },
};
const {
  addMetaDataItemToMainApplication,
  getMainApplicationOrThrow,
  removeMetaDataItemFromMainApplication,
} = AndroidConfig.Manifest;
const BASELINE_PIXEL_SIZE = 24;
const ERROR_MSG_PREFIX = 'An error occurred while configuring Android location. ';

export const FOREGROUND_SERVICE_ICON = 'location_foreground_service_icon';
export const FOREGROUND_SERVICE_ICON_RESOURCE = `@drawable/${FOREGROUND_SERVICE_ICON}`;
export const META_DATA_FOREGROUND_SERVICE_ICON = 'expo.modules.location.foreground_service_icon';

const withPreciseLocationOnlyForLocationButton: ConfigPlugin<{ enabled: boolean }> = (
  config,
  { enabled }
) => {
  return withAndroidManifest(config, (config) => {
    const permission = config.modResults.manifest['uses-permission']?.find(
      (item) => item.$['android:name'] === FINE_LOCATION_PERMISSION
    );
    if (!permission) {
      return config;
    }
    const attributes = permission.$ as Record<string, string | undefined>;
    if (enabled) {
      attributes[USES_PERMISSION_FLAGS_ATTRIBUTE] = ONLY_FOR_LOCATION_BUTTON_FLAG;
    } else if (attributes[USES_PERMISSION_FLAGS_ATTRIBUTE] === ONLY_FOR_LOCATION_BUTTON_FLAG) {
      delete attributes[USES_PERMISSION_FLAGS_ATTRIBUTE];
    }
    return config;
  });
};

const withBackgroundLocation: ConfigPlugin = (config) => {
  return withInfoPlist(config, (config) => {
    if (!Array.isArray(config.modResults.UIBackgroundModes)) {
      config.modResults.UIBackgroundModes = [];
    }
    if (!config.modResults.UIBackgroundModes.includes('location')) {
      config.modResults.UIBackgroundModes.push('location');
    }
    return config;
  });
};

export const withForegroundServiceIcon: ConfigPlugin<{ icon: string | null }> = (
  config,
  { icon }
) => {
  // Update icon assets
  const configWithIconAssets = withDangerousMod(config, [
    'android',
    async (config) => {
      await setForegroundServiceIconAsync(config.modRequest.projectRoot, icon);
      return config;
    },
  ]);

  // Update assets Android manifest
  return withAndroidManifest(configWithIconAssets, (config) => {
    const manifest = config.modResults;
    const mainApplication = getMainApplicationOrThrow(manifest);

    if (icon) {
      addMetaDataItemToMainApplication(
        mainApplication,
        META_DATA_FOREGROUND_SERVICE_ICON,
        FOREGROUND_SERVICE_ICON_RESOURCE,
        'resource'
      );
    } else {
      removeMetaDataItemFromMainApplication(mainApplication, META_DATA_FOREGROUND_SERVICE_ICON);
    }

    config.modResults = manifest;
    return config;
  });
};

/**
 * Applies foreground service icon configuration for expo-location
 */
export async function setForegroundServiceIconAsync(projectRoot: string, icon: string | null) {
  if (icon) {
    await writeForegroundServiceIconImageFilesAsync(icon, projectRoot);
  } else {
    removeForegroundServiceIconImageFiles(projectRoot);
  }
}

async function writeForegroundServiceIconImageFilesAsync(icon: string, projectRoot: string) {
  await Promise.all(
    Object.values(dpiValues).map(async ({ folderName, scale }) => {
      const drawableFolderName = folderName.replace('mipmap', 'drawable');
      const dpiFolderPath = resolve(projectRoot, ANDROID_RES_PATH, drawableFolderName);
      if (!existsSync(dpiFolderPath)) {
        mkdirSync(dpiFolderPath, { recursive: true });
      }
      const iconSizePx = BASELINE_PIXEL_SIZE * scale;

      try {
        const resizedIcon = (
          await generateImageAsync(
            { projectRoot, cacheType: 'android-location' },
            {
              src: icon,
              width: iconSizePx,
              height: iconSizePx,
              resizeMode: 'cover',
              backgroundColor: 'transparent',
            }
          )
        ).source;
        writeFileSync(resolve(dpiFolderPath, FOREGROUND_SERVICE_ICON + '.png'), resizedIcon);
      } catch (e) {
        throw new Error(
          ERROR_MSG_PREFIX + 'Encountered an issue resizing Android foreground service icon: ' + e
        );
      }
    })
  );
}

function removeForegroundServiceIconImageFiles(projectRoot: string) {
  Object.values(dpiValues).forEach(async ({ folderName }) => {
    const drawableFolderName = folderName.replace('mipmap', 'drawable');
    const dpiFolderPath = resolve(projectRoot, ANDROID_RES_PATH, drawableFolderName);
    const iconFile = resolve(dpiFolderPath, FOREGROUND_SERVICE_ICON + '.png');
    if (existsSync(iconFile)) {
      unlinkSync(iconFile);
    }
  });
}

const withTemporaryFullAccuracy: ConfigPlugin<string> = (config, message) => {
  return withInfoPlist(config, (config) => {
    config.modResults.NSLocationTemporaryUsageDescriptionDictionary = {
      ...(config.modResults.NSLocationTemporaryUsageDescriptionDictionary as
        | Record<string, string>
        | undefined),
      [FULL_ACCURACY_PURPOSE_KEY]: message,
    };
    return config;
  });
};

const withReducedAccuracyDefault: ConfigPlugin = (config) => {
  return withInfoPlist(config, (config) => {
    config.modResults.NSLocationDefaultAccuracyReduced = true;
    return config;
  });
};

export type Props = {
  /**
   * A string to set the `NSLocationAlwaysAndWhenInUseUsageDescription` permission message.
   * @default "Allow $(PRODUCT_NAME) to access your location"
   * @platform ios
   */
  locationAlwaysAndWhenInUsePermission?: string | false;
  /**
   * A string to set the `NSLocationAlwaysUsageDescription` permission message.
   * @default "Allow $(PRODUCT_NAME) to access your location"
   * @platform ios
   */
  locationAlwaysPermission?: string | false;
  /**
   * A string to set the `NSLocationWhenInUseUsageDescription` permission message.
   * @default "Allow $(PRODUCT_NAME) to access your location"
   * @platform ios
   */
  locationWhenInUsePermission?: string | false;
  /**
   * A string to set the `NSMotionUsageDescription` permission message shown when
   * `getMotionActivityAsync` or `watchMotionActivityAsync` is called for the first time.
   * Set to `false` to disable the motion activity feature: the key is removed from `Info.plist`,
   * and the app does not include the `ExpoLocationMotionActivity` pod or SwiftPM product, so
   * expo-location does not link CoreMotion. Other packages, such as expo-sensors, can still link it.
   * Motion permission methods resolve with a denied response, and the motion activity methods
   * throw an exception. `stopMotionActivityUpdatesAsync` and `hasStartedMotionActivityUpdatesAsync`
   * still work, so you can stop a saved background task. Run `npx expo prebuild` after you change
   * this option.
   * @default "Allow $(PRODUCT_NAME) to detect your current motion activity"
   * @platform ios
   */
  motionUsagePermission?: string | false;
  /**
   * A string to set the message the system shows when a permission request from
   * `expo-location/next` asks to raise a reduced accuracy authorization to full accuracy. It is written under the
   * `ExpoLocationFullAccuracy` key of `NSLocationTemporaryUsageDescriptionDictionary`.
   * Pass `false` to omit the key, which skips the raise.
   * @default "Allow $(PRODUCT_NAME) to access your precise location"
   * @platform ios
   */
  locationFullAccuracyPermission?: string | false;
  /**
   * Whether the permission prompt offers reduced accuracy by default, by setting
   * `NSLocationDefaultAccuracyReduced` in `Info.plist`. The app can still ask for full accuracy
   * for a session with `accuracy: 'full'` in a permission request from `expo-location/next`.
   * @default false
   * @platform ios
   */
  isIosReducedAccuracyByDefault?: boolean;
  /**
   * Whether to enable location in `UIBackgroundModes`.
   * @default false
   * @platform ios
   */
  isIosBackgroundLocationEnabled?: boolean;
  /**
   * Whether to enable the `ACCESS_BACKGROUND_LOCATION` permission.
   * @default false
   * @platform android
   */
  isAndroidBackgroundLocationEnabled?: boolean;
  /**
   * Whether to enable the `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_LOCATION` permissions.
   * @default false
   * @platform android
   */
  isAndroidForegroundServiceEnabled?: boolean;
  /**
   * Whether to enable the `ACTIVITY_RECOGNITION` and `com.google.android.gms.permission.ACTIVITY_RECOGNITION`
   * permissions required for motion activity tracking via `getMotionActivityAsync` and `watchMotionActivityAsync`.
   * @default false
   * @platform android
   */
  isAndroidMotionActivityEnabled?: boolean;
  /**
   * Whether to enable the `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_HEALTH` permissions,
   * required to run motion activity updates through a foreground service (the `foregroundService`
   * option of `startMotionActivityUpdatesAsync`).
   * @default false
   * @platform android
   */
  isAndroidMotionActivityForegroundServiceEnabled?: boolean;
  /**
   * Whether the app uses precise location only through `LocationButton`. When `true`, the
   * `ACCESS_FINE_LOCATION` permission gets the `onlyForLocationButton` flag, so the normal
   * permission dialog no longer offers precise location and precise location is only available
   * from a location button session. Set it when no other feature needs precise location. Run
   * `npx expo prebuild` after you change this option.
   * @default false
   * @platform android
   */
  isAndroidPreciseLocationOnlyForLocationButton?: boolean;
  /**
   * Local path to an image for the foreground service icon. Should be a 96x96 all-white PNG with transparency.
   * @platform android
   */
  androidForegroundServiceIcon?: string;
};

const withLocation: ConfigPlugin<Props | void> = (
  config,
  {
    locationAlwaysAndWhenInUsePermission,
    locationAlwaysPermission,
    locationWhenInUsePermission,
    motionUsagePermission,
    locationFullAccuracyPermission,
    isIosReducedAccuracyByDefault,
    isIosBackgroundLocationEnabled,
    isAndroidBackgroundLocationEnabled,
    isAndroidForegroundServiceEnabled,
    isAndroidMotionActivityEnabled,
    isAndroidMotionActivityForegroundServiceEnabled,
    isAndroidPreciseLocationOnlyForLocationButton,
    androidForegroundServiceIcon,
  } = {}
) => {
  if (isIosBackgroundLocationEnabled) {
    config = withBackgroundLocation(config);
  }

  config = withPodfileProperties(config, (config) => {
    if (motionUsagePermission === false) {
      config.modResults['expo.location.motionActivityEnabled'] = 'false';
    } else {
      delete config.modResults['expo.location.motionActivityEnabled'];
    }
    return config;
  });

  config = withInfoPlist(config, (config) => {
    config.modResults[MOTION_ACTIVITY_ENABLED_KEY] = motionUsagePermission !== false;
    return config;
  });

  if (locationFullAccuracyPermission !== false) {
    config = withTemporaryFullAccuracy(
      config,
      locationFullAccuracyPermission || FULL_ACCURACY_USAGE
    );
  }

  if (isIosReducedAccuracyByDefault) {
    config = withReducedAccuracyDefault(config);
  }

  config = withForegroundServiceIcon(config, { icon: androidForegroundServiceIcon ?? null });

  config = withPreciseLocationOnlyForLocationButton(config, {
    enabled: isAndroidPreciseLocationOnlyForLocationButton === true,
  });

  IOSConfig.Permissions.createPermissionsPlugin({
    NSLocationAlwaysAndWhenInUseUsageDescription: LOCATION_USAGE,
    NSLocationAlwaysUsageDescription: LOCATION_USAGE,
    NSLocationWhenInUseUsageDescription: LOCATION_USAGE,
    NSMotionUsageDescription: MOTION_USAGE,
  })(config, {
    NSLocationAlwaysAndWhenInUseUsageDescription: locationAlwaysAndWhenInUsePermission,
    NSLocationAlwaysUsageDescription: locationAlwaysPermission,
    NSLocationWhenInUseUsageDescription: locationWhenInUsePermission,
    NSMotionUsageDescription: motionUsagePermission,
  });

  // If the user has not specified a value for isAndroidForegroundServiceEnabled,
  // we default to the value of isAndroidBackgroundLocationEnabled because we want
  // to enable foreground by default if background location is enabled.
  const enableAndroidForegroundService =
    typeof isAndroidForegroundServiceEnabled === 'undefined'
      ? isAndroidBackgroundLocationEnabled
      : isAndroidForegroundServiceEnabled;

  return AndroidConfig.Permissions.withPermissions(
    config,
    [
      // Note: these are already added in the library AndroidManifest.xml and so
      // are not required here, we may want to remove them in the future.
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      // These permissions are optional, and not listed in the library AndroidManifest.xml
      isAndroidBackgroundLocationEnabled && 'android.permission.ACCESS_BACKGROUND_LOCATION',
      isAndroidBackgroundLocationEnabled && 'android.permission.RECEIVE_BOOT_COMPLETED',
      enableAndroidForegroundService && 'android.permission.FOREGROUND_SERVICE',
      enableAndroidForegroundService && 'android.permission.FOREGROUND_SERVICE_LOCATION',
      enableAndroidForegroundService && 'android.permission.POST_NOTIFICATIONS',
      isAndroidMotionActivityEnabled && 'android.permission.ACTIVITY_RECOGNITION',
      isAndroidMotionActivityEnabled && 'com.google.android.gms.permission.ACTIVITY_RECOGNITION',
      isAndroidMotionActivityForegroundServiceEnabled && 'android.permission.FOREGROUND_SERVICE',
      isAndroidMotionActivityForegroundServiceEnabled &&
        'android.permission.FOREGROUND_SERVICE_HEALTH',
    ].filter(Boolean) as string[]
  );
};

export default createRunOncePlugin(withLocation, pkg.name, pkg.version);
