/** The field to use when addressing an Android installation through FCM. */
export type FcmTargetType = 'token' | 'fid';

// @docsMissing
export interface NativeDevicePushToken {
  type: 'ios' | 'android';
  data: string;
  /** Android FCM target kind. Older registration tokens can omit this field. */
  fcmTargetType?: FcmTargetType;
}

// @docsMissing
/**
 * @hidden
 */
export interface WebDevicePushToken {
  type: 'web';
  data: {
    endpoint: string;
    keys: WebDevicePushTokenKeys;
  };
}

// @docsMissing
/**
 * @hidden
 */
export type WebDevicePushTokenKeys = {
  p256dh: string;
  auth: string;
};

/**
 * @deprecated Use `NativeDevicePushToken` instead.
 * @hidden
 */
export type ExplicitlySupportedDevicePushToken = NativeDevicePushToken;

export type ImplicitlySupportedDevicePushToken = {
  /**
   * Platform identifier for the token.
   */
  type: string;
  /**
   * Push token data in the format used by the platform.
   */
  data: any;
  fcmTargetType?: FcmTargetType;
};

/**
 * In simple terms, an object of `type: Platform.OS` and `data: any`. The `data` type depends on the environment - on a native device it will be a string,
 * which you can then use to send notifications via Firebase Cloud Messaging (Android) or APNs (iOS).
 */
export type DevicePushToken = NativeDevicePushToken | ImplicitlySupportedDevicePushToken;

/**
 * Object which contains the Expo push token in the `data` field. Use the value from `data` to send notifications via Expo Notifications service.
 */
export interface ExpoPushToken {
  /**
   * Always set to `"expo"`.
   */
  type: 'expo';
  /**
   * The acquired push token.
   */
  data: string;
}

// @needsAudit
export interface ExpoPushTokenOptions {
  /**
   * Endpoint URL override.
   */
  baseUrl?: string;
  /**
   * Request URL override.
   */
  url?: string;
  /**
   * Request body override.
   */
  type?: string;
  // @docsMissing
  deviceId?: string;
  /**
   * On iOS, there are two push notification services: "sandbox" and "production".
   * This defines whether the push token is supposed to be used with the sandbox platform notification service.
   * Defaults to [`Application.getIosPushNotificationServiceEnvironmentAsync()`](./application/#applicationgetiospushnotificationserviceenvironmentasync)
   * exposed by `expo-application` or `false`. Most probably you won't need to customize that.
   * You may want to customize that if you don't want to install `expo-application` and still use the sandbox APNs.
   * @platform ios
   */
  development?: boolean;
  /**
   * The ID of the project to which the token should be attributed.
   * Defaults to [`Constants.easConfig.projectId`](./constants/#easconfig), and then to
   * `Constants.expoConfig.extra.eas.projectId`, both exposed by `expo-constants`.
   * If neither value is set, [`getExpoPushTokenAsync()`](#getexpopushtokenasyncoptions) rejects
   * with the `ERR_NOTIFICATIONS_NO_EXPERIENCE_ID` error. In that case, this option is required.
   *
   * When using Expo Build, this value is automatically set. However, it is
   * **recommended** to set it manually. Once you have Expo Build configured, you can find
   * the value in **app.json** under `extra.eas.projectId`. You can copy and paste it into your code.
   */
  projectId?: string;
  /**
   * The ID of the application to which the token should be attributed.
   * Defaults to [`Application.applicationId`](./application/#applicationapplicationid) exposed by `expo-application`.
   */
  applicationId?: string;
  /**
   * The device push token with which to register at the backend.
   * Defaults to a token fetched with [`getDevicePushTokenAsync()`](#getdevicepushtokenasync).
   */
  devicePushToken?: DevicePushToken;
}
