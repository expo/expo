import {
  CodedError,
  createPermissionHook,
  isRunningInExpoGo,
  Platform,
  type PermissionResponse,
} from 'expo';

import ExpoLocation from './ExpoLocation';
import type {
  LocationErrorCallback,
  LocationCallback,
  LocationGeocodedAddress,
  LocationGeocodedLocation,
  LocationHeadingCallback,
  LocationHeadingObject,
  LocationHeadingOptions,
  LocationLastKnownOptions,
  LocationObject,
  LocationOptions,
  LocationPermissionResponse,
  LocationProviderStatus,
  LocationRegion,
  LocationSubscription,
  LocationTaskOptions,
  MotionActivityCallback,
  MotionActivityObject,
  MotionActivityOptions,
  MotionActivityTaskOptions,
} from './Location.types';
import { LocationAccuracy } from './Location.types';
import {
  LocationSubscriber,
  HeadingSubscriber,
  LocationErrorSubscriber,
  MotionActivitySubscriber,
} from './LocationSubscribers';

// Flag for warning about background services not being available in Expo Go
let warnAboutExpoGoDisplayed = false;

// @needsAudit
/**
 * Check status of location providers.
 * @return A promise which fulfills with an object of type [`LocationProviderStatus`](#locationproviderstatus).
 */
export async function getProviderStatusAsync(): Promise<LocationProviderStatus> {
  return ExpoLocation.getProviderStatusAsync();
}

// @needsAudit
/**
 * Asks the user to turn on high accuracy location mode which enables network provider that uses
 * Google Play services to improve location accuracy and location-based services.
 * @return A promise resolving as soon as the user accepts the dialog. Rejects if denied.
 *
 * @platform android
 */
export async function enableNetworkProviderAsync(): Promise<void> {
  // If network provider is disabled (user's location mode is set to "Device only"),
  // Android's location provider may not give you any results. Use this method in order to ask the user
  // to change the location mode to "High accuracy" which uses Google Play services and enables network provider.
  // `getCurrentPositionAsync` and `watchPositionAsync` are doing it automatically anyway.

  if (Platform.OS === 'android') {
    return ExpoLocation.enableNetworkProviderAsync();
  }
}

// @needsAudit
/**
 * Requests for one-time delivery of the user's current location.
 * Depending on given `accuracy` option it may take some time to resolve,
 * especially when you're inside a building.
 * > __Note:__ Calling it causes the location manager to obtain a location fix which may take several
 * > seconds. Consider using [`getLastKnownPositionAsync`](#locationgetlastknownpositionasyncoptions)
 * > if you expect to get a quick response and high accuracy is not required.
 * @param options
 * @return A promise which fulfills with an object of type [`LocationObject`](#locationobject).
 */
export async function getCurrentPositionAsync(
  options: LocationOptions = {}
): Promise<LocationObject> {
  return ExpoLocation.getCurrentPositionAsync(options);
}

// @needsAudit
/**
 * Gets the last known position of the device or `null` if it's not available or doesn't match given
 * requirements such as maximum age or required accuracy.
 * It's considered to be faster than `getCurrentPositionAsync` as it doesn't request for the current
 * location, but keep in mind the returned location may not be up-to-date.
 * @param options
 * @return A promise which fulfills with an object of type [`LocationObject`](#locationobject) or
 * `null` if it's not available or doesn't match given requirements such as maximum age or required
 * accuracy.
 */
export async function getLastKnownPositionAsync(
  options: LocationLastKnownOptions = {}
): Promise<LocationObject | null> {
  return ExpoLocation.getLastKnownPositionAsync(options);
}

// @needsAudit
/**
 * Subscribe to location updates from the device. Updates will only occur while the application is in
 * the foreground. To get location updates while in background you'll need to use
 * [`startLocationUpdatesAsync`](#locationstartlocationupdatesasynctaskname-options).
 * @param options
 * @param callback This function is called on each location update. It receives an object of type
 * [`LocationObject`](#locationobject) as the first argument.
 * @param errorHandler This function is called when an error occurs. It receives a string with the
 * error message as the first argument.
 * @return A promise which fulfills with a [`LocationSubscription`](#locationsubscription) object.
 */
export async function watchPositionAsync(
  options: LocationOptions,
  callback: LocationCallback,
  errorHandler?: LocationErrorCallback
): Promise<LocationSubscription> {
  const watchId = LocationSubscriber.registerCallback(callback);
  errorHandler && LocationErrorSubscriber.registerCallbackForId(watchId, errorHandler);

  try {
    await ExpoLocation.watchPositionImplAsync(watchId, options);
  } catch (error) {
    LocationSubscriber.unregisterCallback(watchId);
    errorHandler && LocationErrorSubscriber.forgetCallback(watchId);
    throw error;
  }

  return {
    remove() {
      LocationSubscriber.unregisterCallback(watchId);
      errorHandler && LocationErrorSubscriber.unregisterCallback(watchId);
    },
  };
}

// @needsAudit
/**
 * Gets the current heading information from the device. To simplify, it calls `watchHeadingAsync`
 * and waits for a couple of updates, and then returns the one that is accurate enough.
 * @return A promise which fulfills with an object of type [`LocationHeadingObject`](#locationheadingobject).
 */
export async function getHeadingAsync(): Promise<LocationHeadingObject> {
  return new Promise(async (resolve, reject) => {
    let tries = 0;
    let subscriber: LocationSubscription | undefined = undefined;

    try {
      subscriber = await watchHeadingAsync(
        (heading) => {
          if (heading.accuracy > 1 || tries > 5) {
            subscriber?.remove();
            resolve(heading);
          } else {
            tries += 1;
          }
        },
        (reason) => {
          subscriber?.remove();
          reject(reason);
        }
      );
    } catch (e) {
      reject(e);
    }
  });
}

// @needsAudit
/**
 * Subscribe to compass updates from the device.
 *
 * @param callback This function is called on each compass update. It receives an object of type
 * [LocationHeadingObject](#locationheadingobject) as the first argument.
 * @param errorHandler This function is called when an error occurs. It receives a string with the
 * error message as the first argument.
 * @param options An object of type [LocationHeadingOptions](#locationheadingoptions) to configure
 * the heading updates.
 * @return A promise which fulfills with a [`LocationSubscription`](#locationsubscription) object.
 *
 * @platform android
 * @platform ios
 */
export async function watchHeadingAsync(
  callback: LocationHeadingCallback,
  errorHandler?: LocationErrorCallback,
  options?: LocationHeadingOptions
): Promise<LocationSubscription> {
  const watchId = HeadingSubscriber.registerCallback(callback);
  errorHandler && LocationErrorSubscriber.registerCallbackForId(watchId, errorHandler);

  try {
    await ExpoLocation.watchDeviceHeading(watchId, options ?? {});
  } catch (error) {
    HeadingSubscriber.unregisterCallback(watchId);
    errorHandler && LocationErrorSubscriber.forgetCallback(watchId);
    throw error;
  }

  return {
    remove() {
      HeadingSubscriber.unregisterCallback(watchId);
      errorHandler && LocationErrorSubscriber.unregisterCallback(watchId);
    },
  };
}

// @needsAudit
/**
 * Geocode an address string to latitude-longitude location.
 *
 * On Android, you must request location permissions with [`requestForegroundPermissionsAsync`](#locationrequestforegroundpermissionsasync)
 * before geocoding can be used.
 *
 * > **Note**: Geocoding is resource consuming and has to be used reasonably. Creating too many
 * > requests at a time can result in an error, so they have to be managed properly.
 * > It's also discouraged to use geocoding while the app is in the background and its results won't
 * > be shown to the user immediately.
 *
 * @param address A string representing address, eg. `"Baker Street London"`.
 * @return A promise which fulfills with an array (in most cases its size is 1) of [`LocationGeocodedLocation`](#locationgeocodedlocation)
 * objects.
 *
 * @platform android
 * @platform ios
 */
export async function geocodeAsync(address: string): Promise<LocationGeocodedLocation[]> {
  if (typeof address !== 'string') {
    throw new TypeError(`Address to geocode must be a string. Got ${address} instead.`);
  }

  if (Platform.OS === 'web') {
    if (__DEV__) {
      console.warn(
        'The Geocoding API has been removed in SDK 49, use Place Autocomplete service instead' +
          '(https://developers.google.com/maps/documentation/places/web-service/autocomplete)'
      );
    }
    return [];
  }

  return await ExpoLocation.geocodeAsync(address);
}

// @needsAudit
/**
 * Reverse geocode a location to postal address.
 *
 * On Android, you must request location permissions with [`requestForegroundPermissionsAsync`](#locationrequestforegroundpermissionsasync)
 * before geocoding can be used.
 *
 * > **Note**: Geocoding is resource consuming and has to be used reasonably. Creating too many
 * > requests at a time can result in an error, so they have to be managed properly.
 * > It's also discouraged to use geocoding while the app is in the background and its results won't
 * > be shown to the user immediately.
 *
 * @param location An object representing a location.
 * @return A promise which fulfills with an array (in most cases its size is 1) of [`LocationGeocodedAddress`](#locationgeocodedaddress) objects.
 *
 * @platform android
 * @platform ios
 */
export async function reverseGeocodeAsync(
  location: Pick<LocationGeocodedLocation, 'latitude' | 'longitude'>
): Promise<LocationGeocodedAddress[]> {
  if (typeof location.latitude !== 'number' || typeof location.longitude !== 'number') {
    throw new TypeError(
      'Location to reverse-geocode must be an object with number properties `latitude` and `longitude`.'
    );
  }

  if (Platform.OS === 'web') {
    if (__DEV__) {
      console.warn(
        'The Geocoding API has been removed in SDK 49, use Place Autocomplete service instead' +
          '(https://developers.google.com/maps/documentation/places/web-service/autocomplete)'
      );
    }
    return [];
  }

  return await ExpoLocation.reverseGeocodeAsync(location);
}

// @needsAudit
/**
 * Checks user's permissions for accessing location while the app is in the foreground.
 * @return A promise that fulfills with an object of type [`LocationPermissionResponse`](#locationpermissionresponse).
 */
export async function getForegroundPermissionsAsync(): Promise<LocationPermissionResponse> {
  return await ExpoLocation.getForegroundPermissionsAsync();
}

// @needsAudit
/**
 * Asks the user to grant permissions for location while the app is in the foreground.
 * @return A promise that fulfills with an object of type [`LocationPermissionResponse`](#locationpermissionresponse).
 */
export async function requestForegroundPermissionsAsync(): Promise<LocationPermissionResponse> {
  return await ExpoLocation.requestForegroundPermissionsAsync();
}

// @needsAudit
/**
 * Check or request permissions for the foreground location.
 * This uses both `requestForegroundPermissionsAsync` and `getForegroundPermissionsAsync` to interact with the permissions.
 *
 * @example
 * ```ts
 * const [status, requestPermission] = Location.useForegroundPermissions();
 * ```
 */
export const useForegroundPermissions = createPermissionHook({
  getMethod: getForegroundPermissionsAsync,
  requestMethod: requestForegroundPermissionsAsync,
});

// @needsAudit
/**
 * Checks user's permissions for accessing location while the app is in the background.
 * @return A promise that fulfills with an object of type [`LocationPermissionResponse`](#locationpermissionresponse).
 */
export async function getBackgroundPermissionsAsync(): Promise<LocationPermissionResponse> {
  return await ExpoLocation.getBackgroundPermissionsAsync();
}

// @needsAudit
/**
 * Asks the user to grant permissions for location while the app is in the background.
 * On __Android 11 or higher__: this method will open the system settings page - before that happens
 * you should explain to the user why your application needs background location permission.
 * For example, you can use `Modal` component from `react-native` to do that.
 * > __Note__: Foreground permissions should be granted before asking for the background permissions
 * (your app can't obtain background permission without foreground permission).
 * @return A promise that fulfills with an object of type [`LocationPermissionResponse`](#locationpermissionresponse).
 */
export async function requestBackgroundPermissionsAsync(): Promise<LocationPermissionResponse> {
  return await ExpoLocation.requestBackgroundPermissionsAsync();
}

// @needsAudit
/**
 * Check or request permissions for the background location.
 * This uses both `requestBackgroundPermissionsAsync` and `getBackgroundPermissionsAsync` to
 * interact with the permissions.
 *
 * @example
 * ```ts
 * const [status, requestPermission] = Location.useBackgroundPermissions();
 * ```
 */
export const useBackgroundPermissions = createPermissionHook({
  getMethod: getBackgroundPermissionsAsync,
  requestMethod: requestBackgroundPermissionsAsync,
});

// --- Location service

// @needsAudit
/**
 * Checks whether location services are enabled by the user.
 * @return A promise which fulfills to `true` if location services are enabled on the device,
 * or `false` if not.
 */
export async function hasServicesEnabledAsync(): Promise<boolean> {
  return await ExpoLocation.hasServicesEnabledAsync();
}

/**
 * Checks user's permissions for accessing motion activity data.
 * @return A promise that fulfills with an object of type [`PermissionResponse`](#permissionresponse).
 *
 * @platform android
 * @platform ios
 */
export async function getMotionActivityPermissionsAsync(): Promise<PermissionResponse> {
  return await ExpoLocation.getMotionActivityPermissionsAsync();
}

/**
 * Asks the user to grant permissions for motion activity detection.
 * On Android 10+, this requests the `ACTIVITY_RECOGNITION` runtime permission.
 * On iOS, this triggers the system prompt for Motion and Fitness access the first time it is called.
 * @return a promise that fulfills with an object of type [`PermissionResponse`](#permissionresponse).
 *
 * @platform android
 * @platform ios
 */
export async function requestMotionActivityPermissionsAsync(): Promise<PermissionResponse> {
  return await ExpoLocation.requestMotionActivityPermissionsAsync();
}

/**
 * Checks or requests permissions for motion activity detection.
 * This uses both `requestMotionActivityPermissionsAsync` and `getMotionActivityPermissionsAsync`
 * to interact with the permissions.
 *
 * @example
 * ```ts
 * const [status, requestPermission] = Location.useMotionActivityPermissions();
 * ```
 *
 * @platform android
 * @platform ios
 */
export const useMotionActivityPermissions = createPermissionHook({
  getMethod: getMotionActivityPermissionsAsync,
  requestMethod: requestMotionActivityPermissionsAsync,
});

// --- Motion activity

/**
 * Fetches the current motion activity status of the device by subscribing to the first available
 * activity update and immediately unsubscribing afterwards.
 * The returned promise fulfills with the same object shape as the `watchMotionActivityAsync`
 * callback.
 *
 * The method uses the  Google Play Services activity
 * recognition (Android) or platform's motion coprocessor (iOS) and does **not** require location permissions.
 * On Android 10+, the `ACTIVITY_RECOGNITION` runtime permission must be granted beforehand.
 *  On iOS, the system will prompt the user for Motion and Fitness access the first time this method is called.
 *
 * @param options Options for the call. See [`MotionActivityOptions`](#motionactivityoptions).
 * @return A promise which fulfills with a [`MotionActivityObject`](#motionactivityobject), or
 * rejects with `ERR_LOCATION_MOTION_ACTIVITY_TIMEOUT` when `timeout` passes first.
 *
 * @platform android
 * @platform ios
 */
export async function getMotionActivityAsync({
  timeout,
}: MotionActivityOptions = {}): Promise<MotionActivityObject> {
  assertValidTimeout(timeout);
  const { promise, resolve, reject } = Promise.withResolvers<MotionActivityObject>();
  const subscriber = await watchMotionActivityAsync(resolve, (reason) => reject(new Error(reason)));
  try {
    return await withTimeout(promise, timeout);
  } finally {
    subscriber.remove();
  }
}

function assertValidTimeout(timeout: number | undefined): void {
  if (timeout === undefined) {
    return;
  }
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new CodedError(
      'ERR_LOCATION_INVALID_TIMEOUT',
      `\`timeout\` must be a positive, finite number of milliseconds. Got ${timeout} instead.`
    );
  }
}

function withTimeout<T>(promise: Promise<T>, timeout: number | undefined): Promise<T> {
  if (timeout === undefined) {
    return promise;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new CodedError(
          'ERR_LOCATION_MOTION_ACTIVITY_TIMEOUT',
          `No motion activity update arrived within ${timeout} ms.`
        )
      );
    }, timeout);
  });
  return Promise.race([promise, timedOut]).finally(() => clearTimeout(timer));
}

/**
 * Subscribes to motion activity updates from the device. The callback fires whenever the
 * platform's motion coprocessor detects a change in the user's activity. Only foreground use
 * is supported - updates pause when the app is backgrounded and resume when it returns to
 * the foreground.
 *
 * @param callback This function is called on each motion activity update. It receives an object
 * of type [`MotionActivityObject`](#motionactivityobject) as the first argument.
 * @param errorHandler This function is called if the platform reports an error (for example,
 * when activity recognition permission is denied). It receives a string message as the
 * first argument.
 * @return a promise which fulfills with a [`LocationSubscription`](#locationsubscription) object.
 *
 * @platform android
 * @platform ios
 */
export async function watchMotionActivityAsync(
  callback: MotionActivityCallback,
  errorHandler?: LocationErrorCallback
): Promise<LocationSubscription> {
  const watchId = MotionActivitySubscriber.registerCallback(callback);
  errorHandler && LocationErrorSubscriber.registerCallbackForId(watchId, errorHandler);

  try {
    await ExpoLocation.watchMotionActivityImplAsync(watchId);
  } catch (error) {
    MotionActivitySubscriber.unregisterCallback(watchId);
    errorHandler && LocationErrorSubscriber.forgetCallback(watchId);
    throw error;
  }

  return {
    remove() {
      MotionActivitySubscriber.unregisterCallback(watchId);
      // forgetCallback instead of unregisterCallback: removeWatchAsync is already
      // called above; calling it again for the error subscriber would hit the
      // location-permission guard and throw for motion-activity-only callers.
      errorHandler && LocationErrorSubscriber.forgetCallback(watchId);
    },
  };
}

// --- Background motion activity

/**
 * Registers for receiving motion activity updates that can also come when the app is in the
 * background or killed, as long as the OS keeps the app process alive.
 *
 * On Android, this is delivered the same way as background location and geofencing updates are:
 * the OS can wake the app process specifically to deliver an activity change, even if it was
 * killed. On iOS, `CMMotionActivityManager` has no equivalent wake mechanism - updates are only
 * delivered while the app process happens to be running (for example, kept alive by another
 * background mode). Use this API in addition to, not instead of, `watchMotionActivityAsync` if
 * you need updates while the app is in the foreground.
 *
 * # Task parameters
 *
 * Background motion activity task will be receiving the following data:
 * - `activity` - An object of type [`MotionActivityObject`](#motionactivityobject).
 *
 * @example
 * ```ts
 * import * as TaskManager from 'expo-task-manager';
 *
 * TaskManager.defineTask(YOUR_TASK_NAME, ({ data: { activity }, error }) => {
 *   if (error) {
 *     // check `error.message` for more details.
 *     return;
 *   }
 *   console.log('Received motion activity update', activity);
 * });
 * ```
 *
 * @param taskName Name of the task receiving motion activity updates.
 * @param options An object of options passed to the motion activity manager. On Android, set
 * `foregroundService` to keep the app process (and this task) alive across an app kill, the same
 * way `startLocationUpdatesAsync` does.
 *
 * @return A promise resolving once the task with motion activity updates is registered.
 *
 * @platform android
 * @platform ios
 */
export async function startMotionActivityUpdatesAsync(
  taskName: string,
  options: MotionActivityTaskOptions = {}
): Promise<void> {
  _validate(taskName, 'Background motion activity');
  await ExpoLocation.startMotionActivityUpdatesAsync(taskName, options);
}

/**
 * Stops motion activity updates for specified task.
 * @param taskName Name of the background motion activity task to stop.
 * @return A promise resolving as soon as the task is unregistered.
 *
 * @platform android
 * @platform ios
 */
export async function stopMotionActivityUpdatesAsync(taskName: string): Promise<void> {
  _validate(taskName, 'Background motion activity');
  await ExpoLocation.stopMotionActivityUpdatesAsync(taskName);
}

/**
 * @param taskName Name of the motion activity task to check.
 * @return A promise which fulfills with boolean value indicating whether the motion activity
 * task is started or not.
 *
 * @platform android
 * @platform ios
 */
export async function hasStartedMotionActivityUpdatesAsync(taskName: string): Promise<boolean> {
  _validate(taskName, 'Background motion activity');
  return ExpoLocation.hasStartedMotionActivityUpdatesAsync(taskName);
}

// --- Background location updates

function _validate(taskName: string, featureName: string) {
  if (!taskName || typeof taskName !== 'string') {
    throw new Error(`\`taskName\` must be a non-empty string. Got ${taskName} instead.`);
  }
  if (isRunningInExpoGo()) {
    if (!warnAboutExpoGoDisplayed) {
      const message =
        `${featureName} is limited in Expo Go:\n` +
        'On Android, it is not available at all.\n' +
        'On iOS, it works when running in the Simulator.\n' +
        'You can use this API, and all others, in a development build. Learn more: https://expo.fyi/dev-client.';
      console.warn(message);
      warnAboutExpoGoDisplayed = true;
    }
  }
}

// @docsMissing
export async function isBackgroundLocationAvailableAsync(): Promise<boolean> {
  const providerStatus = await getProviderStatusAsync();
  return providerStatus.backgroundModeEnabled;
}

// @needsAudit
/**
 * Registers for receiving location updates that can also come when the app is in the background.
 *
 * # Task parameters
 *
 * Background location task will be receiving following data:
 * - `locations` - An array of the new locations.
 *
 * @example
 * ```ts
 * import * as TaskManager from 'expo-task-manager';
 *
 * TaskManager.defineTask(YOUR_TASK_NAME, ({ data: { locations }, error }) => {
 *  if (error) {
 *    // check `error.message` for more details.
 *    return;
 *  }
 *  console.log('Received new locations', locations);
 * });
 * ```
 *
 * @param taskName Name of the task receiving location updates.
 * @param options An object of options passed to the location manager.
 *
 * @return A promise resolving once the task with location updates is registered.
 */
export async function startLocationUpdatesAsync(
  taskName: string,
  options: LocationTaskOptions = { accuracy: LocationAccuracy.Balanced }
): Promise<void> {
  _validate(taskName, 'Background location');
  await ExpoLocation.startLocationUpdatesAsync(taskName, options);
}

// @needsAudit
/**
 * Stops location updates for specified task.
 * @param taskName Name of the background location task to stop.
 * @return A promise resolving as soon as the task is unregistered.
 */
export async function stopLocationUpdatesAsync(taskName: string): Promise<void> {
  _validate(taskName, 'Background location');
  await ExpoLocation.stopLocationUpdatesAsync(taskName);
}

// @needsAudit
/**
 * @param taskName Name of the location task to check.
 * @return A promise which fulfills with boolean value indicating whether the location task is
 * started or not.
 */
export async function hasStartedLocationUpdatesAsync(taskName: string): Promise<boolean> {
  _validate(taskName, 'Background location');
  return ExpoLocation.hasStartedLocationUpdatesAsync(taskName);
}

// --- Geofencing

function _validateRegions(regions: LocationRegion[]) {
  if (!regions || regions.length === 0) {
    throw new Error(
      'Regions array cannot be empty. Use `stopGeofencingAsync` if you want to stop geofencing all regions'
    );
  }
  for (const region of regions) {
    if (typeof region.latitude !== 'number') {
      throw new TypeError(`Region's latitude must be a number. Got '${region.latitude}' instead.`);
    }
    if (typeof region.longitude !== 'number') {
      throw new TypeError(
        `Region's longitude must be a number. Got '${region.longitude}' instead.`
      );
    }
    if (typeof region.radius !== 'number') {
      throw new TypeError(`Region's radius must be a number. Got '${region.radius}' instead.`);
    }
  }
}

// @needsAudit
/**
 * Starts geofencing for given regions. When the new event comes, the task with specified name will
 * be called with the region that the device enter to or exit from.
 * If you want to add or remove regions from already running geofencing task, you can just call
 * `startGeofencingAsync` again with the new array of regions.
 *
 * # Task parameters
 *
 * Geofencing task will be receiving following data:
 *  - `eventType` - Indicates the reason for calling the task, which can be triggered by entering or exiting the region.
 *    See [`GeofencingEventType`](#geofencingeventtype).
 *  - `region` - Object containing details about updated region. See [`LocationRegion`](#locationregion) for more details.
 *
 * @param taskName Name of the task that will be called when the device enters or exits from specified regions.
 * @param regions Array of region objects to be geofenced.
 *
 * @return A promise resolving as soon as the task is registered.
 *
 * @example
 * ```ts
 * import { GeofencingEventType } from 'expo-location';
 * import * as TaskManager from 'expo-task-manager';
 *
 *  TaskManager.defineTask(YOUR_TASK_NAME, ({ data: { eventType, region }, error }) => {
 *   if (error) {
 *     // check `error.message` for more details.
 *     return;
 *   }
 *   if (eventType === GeofencingEventType.Enter) {
 *     console.log("You've entered region:", region);
 *   } else if (eventType === GeofencingEventType.Exit) {
 *     console.log("You've left region:", region);
 *   }
 * });
 * ```
 */
export async function startGeofencingAsync(
  taskName: string,
  regions: LocationRegion[] = []
): Promise<void> {
  _validate(taskName, 'Geofencing');
  _validateRegions(regions);
  await ExpoLocation.startGeofencingAsync(taskName, { regions });
}

// @needsAudit
/**
 * Stops geofencing for specified task. It unregisters the background task so the app will not be
 * receiving any updates, especially in the background.
 * @param taskName Name of the task to unregister.
 * @return A promise resolving as soon as the task is unregistered.
 */
export async function stopGeofencingAsync(taskName: string): Promise<void> {
  _validate(taskName, 'Geofencing');
  await ExpoLocation.stopGeofencingAsync(taskName);
}

// @needsAudit
/**
 * @param taskName Name of the geofencing task to check.
 * @return A promise which fulfills with boolean value indicating whether the geofencing task is
 * started or not.
 */
export async function hasStartedGeofencingAsync(taskName: string): Promise<boolean> {
  _validate(taskName, 'Geofencing');
  return ExpoLocation.hasStartedGeofencingAsync(taskName);
}
