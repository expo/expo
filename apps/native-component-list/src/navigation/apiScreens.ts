import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';

import { apiScreensToListElements } from '../screens/ComponentListScreen';
import { type ScreenConfig } from '../types/ScreenConfig';
import { optionalRequire, optionalScreens } from './routeBuilder';

// Screen groups are loaded lazily so a group whose module fails to load, for example because it
// imports a native module the current platform does not have, only drops itself from the list.
const AIScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/AI/AIScreen').AIScreens
);
const AppIntentsScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/AppIntents/AppIntentsScreen').AppIntentsScreens
);
const AudioScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/Audio/AudioScreen').AudioScreens
);
const BlobScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/Blob/BlobScreen').BlobScreens
);
const CalendarScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/Calendar/CalendarNextScreens').CalendarScreens
);
const CalendarsLegacyScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/CalendarsLegacyScreen').CalendarsLegacyScreens
);
const ContactsLegacyScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/ContactsLegacy/ContactsScreen').ContactsLegacyScreens
);
const ContactsScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/Contacts/ContactsNextScreen').ContactsScreens
);
const CryptoScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/Crypto/CryptoScreen').CryptoScreens
);
const MediaLibraryScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/MediaLibrary/MediaLibraryScreens').MediaLibraryScreens
);
const ModulesCoreScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/ModulesCore/ModulesCoreScreen').ModulesCoreScreens
);
const ScreenCaptureScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/ScreenCaptureScreens').ScreenCaptureScreens
);
const WorkletsScreens: ScreenConfig[] = optionalScreens(
  () => require('../screens/Worklets/WorkletsScreen').WorkletsScreens
);

export const ScreensList: ScreenConfig[] = [
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ModulesCore/ModulesCoreScreen'));
    },
    name: 'ModulesCore',
    options: { title: 'Expo Modules Core' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/MediaLibrary/MediaLibraryScreens'));
    },
    name: 'MediaLibrary',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/StatusBarScreen'));
    },
    name: 'StatusBar',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/AlertScreen'));
    },
    name: 'Alert',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Clipboard/ClipboardScreen'));
    },
    name: 'Clipboard',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/CellularScreen'));
    },
    name: 'Cellular (device-only)',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/AccelerometerScreen'));
    },
    name: 'Accelerometer',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ActionSheetScreen'));
    },
    name: 'ActionSheet',
    options: { title: 'Action Sheet' },
  },
  ...(isRunningInExpoGo()
    ? []
    : [
        {
          getComponent() {
            return optionalRequire(() => require('../screens/AgeRangeScreen'));
          },
          name: 'AgeRange',
          options: { title: 'Age Range' },
        },
      ]),
  ...(isRunningInExpoGo()
    ? []
    : [
        {
          getComponent() {
            return optionalRequire(() => require('../screens/AI/AIScreen'));
          },
          name: 'AI',
          options: { title: 'AI' },
        },
      ]),
  {
    getComponent() {
      return optionalRequire(() => require('../screens/AppearanceScreen'));
    },
    name: 'Appearance',
  },
  // TODO: fix this, erroring in release in Expo Go
  // {
  //   getComponent() {
  //     return optionalRequire(() => require('../screens/AppIntegrity/AppIntegrityScreen'));
  //   },
  //   name: 'AppIntegrity',
  // },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/AppleAuthenticationScreen'));
    },
    name: 'AppleAuthentication',
    hidden: Platform.OS === 'android',
    options: { title: 'Apple Authentication' },
  },
  ...(isRunningInExpoGo()
    ? []
    : [
        {
          getComponent() {
            return optionalRequire(() => require('../screens/AppMetricsScreen'));
          },
          name: 'AppMetrics',
          options: { title: 'App Metrics' },
        },
      ]),
  {
    getComponent() {
      return optionalRequire(() => require('../screens/AppIntents/AppIntentsScreen'));
    },
    name: 'AppIntents',
    hidden: Platform.OS === 'android',
    route: 'app-intents',
    options: { title: 'App Intents' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/AsyncStorageScreen'));
    },
    name: 'AsyncStorage',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Audio/AudioScreen'));
    },
    name: 'Audio',
  },
  // TODO: fix this, erroring in release in Expo Go
  // {
  //   getComponent() {
  //     return optionalRequire(() => require('../screens/AuthSession/AuthSessionScreen'));
  //   },
  //   name: 'AuthSession',
  // },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Location/BackgroundLocationMapScreen'));
    },
    name: 'BackgroundLocation',
    options: { title: 'Background location' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Location/BackgroundMotionActivityScreen'));
    },
    name: 'BackgroundMotionActivity',
    options: { title: 'Background motion activity' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/BackgroundFetchScreen'));
    },
    name: 'BackgroundFetch',
    options: { title: 'Background Fetch' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/BackgroundTaskScreen'));
    },
    name: 'BackgroundTask',
    options: { title: 'Background Task' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/BatteryScreen'));
    },
    name: 'Battery',
  },
  ...(isRunningInExpoGo()
    ? []
    : [
        {
          getComponent() {
            return optionalRequire(() => require('../screens/inlineModules/InlineModulesScreen'));
          },
          name: 'InlineModules',
        },
      ]),
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Blob/BlobScreen'));
    },
    name: 'Blob',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/BrightnessScreen'));
    },
    name: 'Brightness (device-only)',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/DeviceScreen'));
    },
    name: 'Device',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/DocumentPickerScreen'));
    },
    name: 'DocumentPicker',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/LocalizationScreen'));
    },
    name: 'Localization',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/FileSystemScreen'));
    },
    name: 'FileSystem',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/FileSystemLegacyScreen'));
    },
    name: 'FileSystem@legacy',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/FontScreen'));
    },
    name: 'Font',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/HapticsScreen'));
    },
    name: 'Haptics',
    options: { title: 'Haptics Feedback' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/HingeScreen'));
    },
    name: 'Hinge',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/CalendarsLegacyScreen'));
    },
    name: 'Calendars@legacy',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Calendar/CalendarNextScreens'));
    },
    name: 'Calendars',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ConstantsScreen'));
    },
    name: 'Constants',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ContactsLegacy/ContactsScreen'));
    },
    name: 'Contacts@legacy',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Contacts/ContactsNextScreen'));
    },
    name: 'Contacts',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ErrorScreen'));
    },
    name: 'Errors',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ImageManipulatorScreen'));
    },
    name: 'ImageManipulator',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ImageManipulatorScreenLegacy'));
    },
    name: 'ImageManipulator (legacy)',
    route: 'image-manipulator-legacy',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ImagePicker/ImagePickerScreen'));
    },
    name: 'ImagePicker',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/IntentLauncherScreen'));
    },
    name: 'IntentLauncher',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/KeepAwakeScreen'));
    },
    name: 'KeepAwake',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/LinkingScreen'));
    },
    name: 'Linking',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/MailComposerScreen'));
    },
    name: 'MailComposer',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/MediaSessionScreen'));
    },
    name: 'MediaSession',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/MediaLibraryLegacy/MediaLibraryScreen'));
    },
    name: 'MediaLibrary@legacy',
    options: { title: 'Media Library' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/NetInfoScreen'));
    },
    name: 'NetInfo',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/NetworkScreen'));
    },
    name: 'Network',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Crypto/CryptoScreen'));
    },
    name: 'Crypto',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/NotificationScreen'));
    },
    name: 'Notification',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/LocalAuthenticationScreen'));
    },
    name: 'LocalAuthentication',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Location/LocationScreen'));
    },
    name: 'Location',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Location@Next/LocationNextScreen'));
    },
    name: 'Location@Next',
    options: { title: 'Location@Next' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Location/GeocodingScreen'));
    },
    name: 'Geocoding',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Location/GeofencingScreen'));
    },
    name: 'Geofencing',
    hidden: Platform.OS === 'android',
    options: { title: 'Geofencing Map' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/PedometerScreen'));
    },
    name: 'Pedometer',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/PrintScreen'));
    },
    name: 'Print',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/RemindersScreen'));
    },
    name: 'Reminders',
    hidden: Platform.OS === 'android',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/SafeAreaContextScreen'));
    },
    name: 'SafeAreaContext',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ScreenOrientationScreen'));
    },
    name: 'ScreenOrientation',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/SecureStoreScreen'));
    },
    name: 'SecureStore',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ScreenCaptureScreens'));
    },
    name: 'ScreenCapture',
    route: 'screen-capture',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/SensorScreen'));
    },
    name: 'Sensor',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/SharingScreen'));
    },
    name: 'Sharing',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/NavigationBarScreen'));
    },
    name: 'NavigationBar',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/SystemUIScreen'));
    },
    name: 'SystemUI',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/SMSScreen'));
    },
    name: 'SMS',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/StoreReview'));
    },
    name: 'StoreReview',
    options: { title: 'Store Review' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/TaskManagerScreen'));
    },
    name: 'TaskManager',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/TextToSpeechScreen'));
    },
    name: 'TextToSpeech',
    options: { title: 'Speech' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/TrackingTransparencyScreen'));
    },
    name: 'TrackingTransparency',
    options: { title: 'TrackingTransparency' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/UpdatesScreen'));
    },
    name: 'Updates Reload Screen',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/Worklets/WorkletsScreen'));
    },
    name: 'Worklets integration',
    route: 'worklets',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/WebBrowser/WebBrowserScreen'));
    },
    name: 'WebBrowser',
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/ViewShotScreen'));
    },
    name: 'ViewShot',
  },
];

export const Screens: ScreenConfig[] = [
  ...ScreensList,
  ...(isRunningInExpoGo() ? [] : AIScreens),
  ...AppIntentsScreens,
  ...ModulesCoreScreens,
  ...MediaLibraryScreens,
  ...AudioScreens,
  ...BlobScreens,
  ...ContactsLegacyScreens,
  ...ContactsScreens,
  ...CalendarsLegacyScreens,
  ...CalendarScreens,
  ...CryptoScreens,
  ...ScreenCaptureScreens,
  ...WorkletsScreens,
  // Keep the original API deep link now that permissions are in the Camera component menu.
  {
    getComponent() {
      return optionalRequire(() => require('../screens/CameraPermissions/CameraPermissionsScreen'));
    },
    name: 'CameraPermissions',
    options: { title: 'Camera Permissions' },
  },
  // The legacy library opens albums from the gallery and details from a selected asset.
  {
    getComponent() {
      return optionalRequire(() => require('../screens/MediaLibraryLegacy/MediaAlbumsScreen'));
    },
    name: 'MediaAlbums',
    options: { title: 'MediaLibrary Albums' },
  },
  {
    getComponent() {
      return optionalRequire(() => require('../screens/MediaLibraryLegacy/MediaDetailsScreen'));
    },
    name: 'MediaDetails',
    options: { title: 'MediaLibrary Asset' },
  },
];

export const screenApiItems = apiScreensToListElements(
  ScreensList.filter((screen) => !screen.hidden)
);
