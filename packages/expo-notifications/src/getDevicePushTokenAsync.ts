import { UnavailabilityError } from 'expo';

import PushTokenManager from './PushTokenManager';
import type { DevicePushToken } from './Tokens.types';
import { makeDevicePushToken } from './utils/devicePushToken';
import { warnOfExpoGoPushUsage } from './warnOfExpoGoPushUsage';

let nativeTokenPromise: Promise<string> | null = null;

/**
 * Returns an Android FCM registration token or registered Firebase installation ID, an APNs token, or a [`PushSubscription` data](https://developer.mozilla.org/en-US/docs/Web/API/PushSubscription)
 * that can be used with another push notification service.
 * @header fetch
 */
export async function getDevicePushTokenAsync(): Promise<DevicePushToken> {
  const getNativeToken = PushTokenManager.isFcmInstallationIdEnabled
    ? PushTokenManager.getFcmInstallationIdAsync
    : PushTokenManager.getDevicePushTokenAsync;
  if (!getNativeToken) {
    throw new UnavailabilityError('ExpoNotifications', 'getDevicePushTokenAsync');
  }
  warnOfExpoGoPushUsage();

  if (!nativeTokenPromise) {
    // Share one in-flight native request; clear it once it settles so a rejection can be retried
    nativeTokenPromise = getNativeToken.call(PushTokenManager).finally(() => {
      nativeTokenPromise = null;
    });
  }
  const devicePushToken = await nativeTokenPromise;

  return makeDevicePushToken(devicePushToken);
}
