import { isRunningInExpoGo, Platform, UnavailabilityError } from 'expo';

import PushTokenManager from './PushTokenManager';
import ServerRegistrationModule from './ServerRegistrationModule';
import { addPushTokenListener } from './TokenEmitter';
import { getDevicePushTokenAsync } from './getDevicePushTokenAsync';
import { addNativePushTokenListener } from './utils/devicePushToken';
import {
  enqueueRegistrationWrite,
  startAutoUpdate,
  updateDevicePushTokenAsync,
  type DevicePushTokenRegistration,
} from './utils/updateDevicePushTokenAsync';

export type { DevicePushTokenRegistration } from './utils/updateDevicePushTokenAsync';

/**
 * @hidden - the comment is misleading and the purpose of the function needs to be reevaluated
 *
 * Sets the registration information so that the device push token gets pushed
 * to the given registration endpoint
 * @param enabled
 */
export async function setAutoServerRegistrationEnabledAsync(enabled: boolean) {
  return enqueueRegistrationWrite(
    enabled,
    async (enabled) => {
      if (!ServerRegistrationModule.setRegistrationInfoAsync) {
        throw new UnavailabilityError('ServerRegistrationModule', 'setRegistrationInfoAsync');
      }
      if (!enabled) {
        await ServerRegistrationModule.setRegistrationInfoAsync(null);
        return;
      }
      let existing;
      try {
        const info = await ServerRegistrationModule.getRegistrationInfoAsync?.();
        existing = info ? JSON.parse(info) : null;
      } catch {}
      await ServerRegistrationModule.setRegistrationInfoAsync(
        JSON.stringify({ ...existing, isEnabled: true })
      );
    },
    !enabled
  );
}

// note(Chmiela): This function is exported only for testing purposes.
export async function __handlePersistedRegistrationInfoAsync(
  registrationInfo: string | null | undefined,
  signal = startAutoUpdate()
) {
  if (!registrationInfo || signal.aborted) {
    // No registration info, nothing to do
    return;
  }

  let registration: DevicePushTokenRegistration | null = null;
  try {
    registration = JSON.parse(registrationInfo);
  } catch (e) {
    console.warn(
      '[expo-notifications] Error encountered while fetching registration information for auto token updates.',
      e
    );
  }

  if (!registration?.isEnabled) {
    // Registration is invalid or not enabled, nothing more to do
    return;
  }

  try {
    // Since the registration is enabled, fetching a "new" device token
    // shouldn't be a problem.
    const latestDevicePushToken = await getDevicePushTokenAsync();
    await updateDevicePushTokenAsync(signal, latestDevicePushToken);
  } catch (e) {
    console.warn(
      '[expo-notifications] Error encountered while updating server registration with latest device push token.',
      e
    );
  }
}

if (isRunningInExpoGo() && Platform.OS === 'android') {
  // Registering the module-scope push token listener would throw and make the import fatal.
  console.warn(
    '[expo-notifications] Push notifications (remote notifications) are unavailable in Expo Go on Android since SDK 53. Local notifications remain available. Use a development build for push notifications: https://docs.expo.dev/develop/development-builds/introduction/'
  );
} else if (ServerRegistrationModule.getRegistrationInfoAsync) {
  // A global scope (to get all the updates) device push token
  // subscription, never cleared.
  const listen = PushTokenManager.isFcmInstallationIdEnabled
    ? addNativePushTokenListener
    : addPushTokenListener;
  listen(async (token) => {
    try {
      await updateDevicePushTokenAsync(startAutoUpdate(), token);
    } catch (e) {
      console.warn(
        '[expo-notifications] Error encountered while updating server registration with latest device push token.',
        e
      );
    }
  });

  // Verify if persisted registration
  // has successfully uploaded last known
  // device push token. If not, retry.
  const startup = startAutoUpdate();
  ServerRegistrationModule.getRegistrationInfoAsync().then(
    (info) => __handlePersistedRegistrationInfoAsync(info, startup),
    (e) => {
      console.error('[expo-notifications] Error reading persisted server registration info: ', e);
    }
  );
} else {
  console.warn(
    `[expo-notifications] Error encountered while fetching auto-registration state, new tokens will not be automatically registered on server.`,
    new UnavailabilityError('ServerRegistrationModule', 'getRegistrationInfoAsync')
  );
}
