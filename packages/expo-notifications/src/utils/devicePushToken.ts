import { type EventSubscription, Platform } from 'expo';

import PushTokenManager from '../PushTokenManager';
import type { DevicePushToken } from '../Tokens.types';

export function makeDevicePushToken(data: string): DevicePushToken {
  if (Platform.OS === 'android') {
    return {
      type: 'android',
      data,
      fcmTargetType: PushTokenManager.isFcmInstallationIdEnabled ? 'fid' : 'token',
    };
  }
  return { type: Platform.OS, data };
}

export function addNativePushTokenListener(
  listener: (token: DevicePushToken) => void
): EventSubscription {
  const eventName = PushTokenManager.isFcmInstallationIdEnabled
    ? 'onFcmRegistered'
    : 'onDevicePushToken';
  return PushTokenManager.addListener(eventName, ({ devicePushToken }) => {
    listener(makeDevicePushToken(devicePushToken));
  });
}

export function getFcmTargetType(token: DevicePushToken, type: string) {
  if (type === 'fcm') {
    return token.fcmTargetType ?? 'token';
  }
  return undefined;
}

export function getFcmRegistrationGeneration(token: DevicePushToken) {
  return token.fcmTargetType === 'fid'
    ? (PushTokenManager.fcmRegistrationGeneration ?? undefined)
    : undefined;
}
