import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

/**
 * A text that the Android location button shows. Each value is the exact English text that the
 * system shows. The system translates the text to the language of the device.
 *
 * @platform android
 */
export enum LocationButtonAndroidText {
  PRECISE_LOCATION = 'Precise location',
  USE_PRECISE_LOCATION = 'Use precise location',
  SHARE_PRECISE_LOCATION = 'Share precise location',
  NEAR_MY_PRECISE_LOCATION = 'Near my precise location',
  NEAR_YOUR_PRECISE_LOCATION = 'Near your precise location',
}

/**
 * A text that the iOS location button shows. Each value is the exact English text that the system
 * shows. The system translates the text to the language of the device.
 *
 * @platform ios
 */
export enum LocationButtonIOSText {
  CURRENT_LOCATION = 'Current Location',
  SEND_CURRENT_LOCATION = 'Send Current Location',
  SEND_MY_CURRENT_LOCATION = 'Send My Current Location',
  SHARE_CURRENT_LOCATION = 'Share Current Location',
  SHARE_MY_CURRENT_LOCATION = 'Share My Current Location',
}

/**
 * The text of the location button, one value for each platform. Both keys are required.
 */
export type LocationButtonText = {
  /**
   * The text that the button shows on iOS.
   */
  ios: LocationButtonIOSText;
  /**
   * The text that the button shows on Android.
   */
  android: LocationButtonAndroidText;
};

/**
 * The style keys of the location button: the layout keys of `ViewStyle`. The keys that the
 * `backgroundColor`, `tintColor` and `cornerRadius` props cover are left out, and so are the keys
 * that cannot reach the system button, which the Android platform draws above the app window.
 */
export type LocationButtonStyle = Omit<
  ViewStyle,
  | 'backgroundColor'
  | 'opacity'
  | 'transform'
  | 'transformOrigin'
  | 'zIndex'
  | 'elevation'
  | 'boxShadow'
  | 'filter'
  | 'mixBlendMode'
  | `border${string}`
  | `shadow${string}`
>;

/**
 * The result of a tap on the location button.
 */
export type LocationButtonPermissionResult = {
  /**
   * Whether the app can read the precise location after the tap. On Android API 37 and higher,
   * the system can grant the location for the current session only; the result does not tell a
   * session grant apart from a normal grant.
   */
  granted: boolean;
};

/**
 * An error that the location button reports.
 */
export type LocationButtonError = {
  /**
   * A description of what failed.
   */
  message: string;
};

/**
 * Props of the [`LocationButton`](#locationbutton) component.
 */
export type LocationButtonProps = {
  /**
   * The text that the button shows next to the location icon. When omitted, the button shows the
   * icon only.
   */
  text?: LocationButtonText;
  /**
   * The background color of the button.
   *
   * @default '#023C69'
   */
  backgroundColor?: ColorValue;
  /**
   * The color of the text. On Android, the system button also draws its icon in this color.
   *
   * @default '#A4A4A4'
   */
  tintColor?: ColorValue;
  /**
   * The corner radius of the button, in density-independent pixels.
   *
   * @default 8
   */
  cornerRadius?: number;
  /**
   * The layout of the button: size, flex, margins and position. Colors and corners come from
   * `backgroundColor`, `tintColor` and `cornerRadius`. Without a size, the button takes the size
   * of its platform button.
   */
  style?: StyleProp<LocationButtonStyle>;
  /**
   * Called after a tap with the permission state of the precise location.
   */
  onPermissionResult?: (result: LocationButtonPermissionResult) => void;
  /**
   * Called when the button fails to handle a tap. On Android API 37 and higher, the session with
   * the system button can fail. On lower API levels, the permission request can fail.
   */
  onError?: (error: LocationButtonError) => void;
};
