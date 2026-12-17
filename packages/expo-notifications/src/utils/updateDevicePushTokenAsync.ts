import { CodedError, Platform, UnavailabilityError } from 'expo';
import * as Application from 'expo-application';

import ServerRegistrationModule from '../ServerRegistrationModule';
import type { DevicePushToken, ExpoPushTokenOptions, FcmTargetType } from '../Tokens.types';
import { computeNextBackoffInterval } from './backoff';
import { getFcmRegistrationGeneration, getFcmTargetType } from './devicePushToken';

const updateDevicePushTokenUrl = 'https://exp.host/--/api/v2/push/updateDeviceToken';
const REGISTRATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type RegistrationOverrides = Pick<
  ExpoPushTokenOptions,
  'deviceId' | 'applicationId' | 'development' | 'type'
>;

type RegisteredDevice = {
  deviceToken: string;
  deviceId?: string;
  appId: string | null;
  development: boolean;
  type: string;
  fcmTargetType?: FcmTargetType;
  fcmRegistrationGeneration?: string;
};

export type DevicePushTokenRegistration = {
  isEnabled: boolean;
  registrationOverrides?: RegistrationOverrides;
  lastRegisteredDeviceToken?: RegisteredDevice & { registeredAt: number };
};

let pendingWrites = Promise.resolve();
let autoUpdate: AbortController | undefined;
let cacheNeedsRefresh = false;

export function invalidateRegistrationCache() {
  cacheNeedsRefresh = true;
}

// Reserve a place before resolving native inputs. Only the server write and its cache commit
// need to wait for the preceding write. A preparation failure must not release its predecessor.
export function enqueueRegistrationWrite<Input, Result>(
  input: Input | Promise<Input>,
  write: (input: Input) => Promise<Result>,
  supersedePreviousUpdate = false
): Promise<Result> {
  const previous = pendingWrites;
  const previousUpdate = supersedePreviousUpdate ? autoUpdate : undefined;
  const result = Promise.all([previous, input]).then(async ([, value]) => {
    const result = await write(value);
    previousUpdate?.abort();
    return result;
  });
  pendingWrites = Promise.allSettled([previous, result]).then(() => {});
  return result;
}

export function startAutoUpdate() {
  autoUpdate?.abort();
  autoUpdate = new AbortController();
  return autoUpdate.signal;
}

async function readRegistrationAsync(): Promise<DevicePushTokenRegistration | null> {
  const info = await ServerRegistrationModule.getRegistrationInfoAsync?.();
  return info ? JSON.parse(info) : null;
}

async function saveRegistrationAsync(
  registration: DevicePushTokenRegistration,
  device: RegisteredDevice
) {
  if (!ServerRegistrationModule.setRegistrationInfoAsync) {
    throw new UnavailabilityError('ServerRegistrationModule', 'setRegistrationInfoAsync');
  }
  await ServerRegistrationModule.setRegistrationInfoAsync(
    JSON.stringify({
      ...registration,
      lastRegisteredDeviceToken: { ...device, registeredAt: Date.now() },
    })
  );
  cacheNeedsRefresh = false;
}

export async function saveExpoRegistrationAsync(
  options: ExpoPushTokenOptions,
  device: RegisteredDevice
) {
  const { deviceId, applicationId, type, development } = options;
  await saveRegistrationAsync(
    {
      ...(await readRegistrationAsync().catch(() => null)),
      isEnabled: true,
      registrationOverrides: { deviceId, applicationId, type, development },
    },
    device
  );
}

async function getUpdateBodyAsync(token: DevicePushToken, overrides: RegistrationOverrides = {}) {
  const [development, deviceId] = await Promise.all([
    overrides.development ?? shouldUseDevelopmentNotificationService(),
    overrides.deviceId || getDeviceIdAsync(),
  ]);
  const type = overrides.type || getTypeOfToken(token);
  return {
    deviceId: deviceId.toLowerCase(),
    development,
    deviceToken: token.data,
    appId: overrides.applicationId || Application.applicationId,
    type,
    fcmTargetType: getFcmTargetType(token, type),
  };
}

function hasChanged(registration: DevicePushTokenRegistration, device: RegisteredDevice) {
  const last = registration.lastRegisteredDeviceToken;
  if (!last) return true;
  const age = Date.now() - last.registeredAt;
  return (
    !(age >= 0 && age < REGISTRATION_TTL_MS) ||
    (last.deviceId !== undefined && last.deviceId !== device.deviceId) ||
    last.deviceToken !== device.deviceToken ||
    last.appId !== device.appId ||
    last.development !== device.development ||
    last.type !== device.type ||
    (last.type === 'fcm' ? (last.fcmTargetType ?? 'token') : undefined) !== device.fcmTargetType ||
    last.fcmRegistrationGeneration !== device.fcmRegistrationGeneration
  );
}

export async function updateDevicePushTokenAsync(signal: AbortSignal, token: DevicePushToken) {
  const generation = getFcmRegistrationGeneration(token);
  let retries = 0;
  while (!signal.aborted) {
    const retry = await enqueueRegistrationWrite(token, async (token) => {
      if (signal.aborted) return false;
      const registration = await readRegistrationAsync();
      if (!registration?.isEnabled) return false;
      const body = await getUpdateBodyAsync(token, registration.registrationOverrides);
      const device = { ...body, fcmRegistrationGeneration: generation };
      if (signal.aborted || (!cacheNeedsRefresh && !hasChanged(registration, device))) return false;
      try {
        // An aborted fetch can still commit on the server. Let an in-flight write finish before
        // sending its replacement. The signal cancels queued writes and further retries.
        invalidateRegistrationCache();
        const response = await fetch(updateDevicePushTokenUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!response.ok) {
          console.debug(
            '[expo-notifications] Error encountered while updating the device push token with the server:',
            await response.text()
          );
          return true;
        }
      } catch (error) {
        if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) return false;
        console.warn(
          '[expo-notifications] Error thrown while updating the device push token with the server:',
          error
        );
        return true;
      }
      try {
        await saveRegistrationAsync(registration, device);
      } catch {
        // The next registration will repeat this write if the cache cannot be saved.
      }
      return false;
    });
    if (!retry || signal.aborted) return;
    const delay = computeNextBackoffInterval(500, retries++, { maxBackoff: 2 * 60 * 1000 });
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

// Same as in getExpoPushTokenAsync
async function getDeviceIdAsync() {
  try {
    if (!ServerRegistrationModule.getInstallationIdAsync) {
      throw new UnavailabilityError('ExpoServerRegistrationModule', 'getInstallationIdAsync');
    }

    return await ServerRegistrationModule.getInstallationIdAsync();
  } catch (e) {
    throw new CodedError(
      'ERR_NOTIFICATIONS_DEVICE_ID',
      `Could not fetch the installation ID of the application: ${e}.`
    );
  }
}

// Same as in getExpoPushTokenAsync
function getTypeOfToken(devicePushToken: DevicePushToken) {
  switch (devicePushToken.type) {
    case 'ios':
      return 'apns';
    case 'android':
      return 'fcm';
    // This probably will error on server, but let's make this function future-safe.
    default:
      return devicePushToken.type;
  }
}

// Same as in getExpoPushTokenAsync
async function shouldUseDevelopmentNotificationService() {
  if (Platform.OS === 'ios') {
    try {
      const notificationServiceEnvironment =
        await Application.getIosPushNotificationServiceEnvironmentAsync();
      if (notificationServiceEnvironment === 'development') {
        return true;
      }
    } catch {
      // We can't do anything here, we'll fallback to false then.
    }
  }

  return false;
}
