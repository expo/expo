import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

import type { LocationPermissionResponse } from './Permissions.types';

/**
 * A text that the Android location button shows. Each value is the exact English text that the
 * system shows, except `NONE`. The system translates the text to the language of the device.
 *
 * @platform android
 */
export enum LocationButtonAndroidText {
  /**
   * No text. The button shows the icon only.
   */
  NONE = 'none',
  PRECISE_LOCATION = 'Precise location',
  USE_PRECISE_LOCATION = 'Use precise location',
  SHARE_PRECISE_LOCATION = 'Share precise location',
  NEAR_MY_PRECISE_LOCATION = 'Near my precise location',
  NEAR_YOUR_PRECISE_LOCATION = 'Near your precise location',
}

/**
 * A text that the iOS location button shows. Each value is the exact English text that the system
 * shows, except `NONE`. The system translates the text to the language of the device.
 *
 * @platform ios
 */
export enum LocationButtonIOSText {
  /**
   * No text. The button shows the icon only.
   */
  NONE = 'none',
  CURRENT_LOCATION = 'Current Location',
  SEND_CURRENT_LOCATION = 'Send Current Location',
  SEND_MY_CURRENT_LOCATION = 'Send My Current Location',
  SHARE_CURRENT_LOCATION = 'Share Current Location',
  SHARE_MY_CURRENT_LOCATION = 'Share My Current Location',
}

/**
 * The text of the location button, one value for each platform. Both keys are required. Use
 * `NONE` for a platform that shows the icon only.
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
 * The style keys of the location button: the layout keys of `ViewStyle` that work with it. Use
 * the `backgroundColor`, `tintColor` and `cornerRadius` props for the look. Other keys, such as
 * `padding`, `opacity` and `transform`, cannot reach the system button, which the Android platform
 * draws above the app window.
 *
 * The size keys take a number of density-independent pixels. A percent value is not supported.
 */
export type LocationButtonStyle = Pick<
  ViewStyle,
  | 'margin'
  | 'marginHorizontal'
  | 'marginVertical'
  | 'marginTop'
  | 'marginBottom'
  | 'marginLeft'
  | 'marginRight'
  | 'alignSelf'
  | 'flex'
  | 'flexGrow'
  | 'flexShrink'
  | 'flexBasis'
  | 'position'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'display'
> & {
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
};

/**
 * An error that the location button reports.
 */
export type LocationButtonError = {
  /**
   * A stable identifier of the failure, for branching in code.
   */
  code: string;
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
   * The background color of the button. The default is the primary color of the Android app
   * theme, which the `primaryColor` field of the app config sets.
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
   * of its platform button. On Android API 37 and higher, the system ignores a tap on a button
   * that is smaller than 48 by 48 density-independent pixels, and no callback runs.
   */
  style?: StyleProp<LocationButtonStyle>;
  /**
   * A label that a screen reader reads for the button.
   */
  accessibilityLabel?: string;
  /**
   * An identifier to find the button in tests.
   */
  testID?: string;
  /**
   * Called after a tap with the foreground location permission, the same value that
   * [`getForegroundPermissions`](#getforegroundpermissions) returns. On Android API 37 and
   * higher, the system grants the location one time; the response does not tell a one-time grant
   * apart from a normal grant.
   */
  onPermissionResult?: (response: LocationPermissionResponse) => void;
  /**
   * Called when the button fails to handle a tap. On Android API 37 and higher, the session with
   * the system button can fail. On all API levels, the read of the permission after a tap can fail.
   */
  onError?: (error: LocationButtonError) => void;
};
