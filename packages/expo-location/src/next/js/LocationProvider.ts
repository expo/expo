import { Platform, UnavailabilityError } from 'expo';
import type { SharedRef } from 'expo';

import { NativeLocationModuleNext, NativeLocationProvider } from '../native';
import type { LocationProviderRefType } from '../types';

/**
 * A location provider is the backend that serves location requests on Android. Each static method
 * returns a provider to pass to `setLocationProvider`. The default tries Google Play services first
 * and falls back to the Android framework, so most apps never need this.
 *
 * See [Pick the location provider on Android](#pick-the-location-provider-on-android).
 *
 * @platform android
 */
export class LocationProvider {
  /**
   * The fused location provider from Google Play services. When Google Play services are absent,
   * location requests that use this provider throw.
   *
   * @platform android
   */
  static Gms(): SharedRef<LocationProviderRefType> {
    if (Platform.OS !== 'android') {
      throw new UnavailabilityError('expo-location', 'LocationProvider.Gms');
    }
    return NativeLocationProvider.Gms();
  }

  /**
   * The Android framework `LocationManager`, available without Google Play services.
   *
   * @platform android
   */
  static Android(): SharedRef<LocationProviderRefType> {
    if (Platform.OS !== 'android') {
      throw new UnavailabilityError('expo-location', 'LocationProvider.Android');
    }
    return NativeLocationProvider.Android();
  }

  /**
   * Tries the providers in order and uses the first one that can serve the request.
   *
   * @param providers The providers to try, most preferred first.
   * @platform android
   */
  static Fallback(
    providers: SharedRef<LocationProviderRefType>[]
  ): SharedRef<LocationProviderRefType> {
    if (Platform.OS !== 'android') {
      throw new UnavailabilityError('expo-location', 'LocationProvider.Fallback');
    }
    return NativeLocationProvider.Fallback(providers);
  }
}

/**
 * Selects the provider that serves all later location requests. A `LocationUpdatesHandle` or
 * `GeofencingHandle` keeps the provider selected when it was constructed.
 *
 * See [Pick the location provider on Android](#pick-the-location-provider-on-android).
 *
 * @param provider A provider from `LocationProvider`.
 * @platform android
 */
export function setLocationProvider(provider: SharedRef<LocationProviderRefType>): void {
  if (Platform.OS !== 'android') {
    throw new UnavailabilityError('expo-location', 'setLocationProvider');
  }
  NativeLocationModuleNext.setLocationProvider(provider);
}

/**
 * Gets the name of the provider currently serving positions: `GMS`, `Android`, or the chain of a
 * fallback, such as the default `Fallback: GMS -> Android`.
 *
 * @platform android
 */
export function getSelectedLocationProviderName(): string {
  if (Platform.OS !== 'android') {
    throw new UnavailabilityError('expo-location', 'getSelectedLocationProviderName');
  }
  return NativeLocationModuleNext.getSelectedLocationProviderName();
}
