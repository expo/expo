import { NativeModule } from 'expo';
import type { PermissionResponse, SharedRef } from 'expo';

import type {
  Address,
  Coordinates,
  GeocodeOptions,
  GetPositionOptions,
  HeadingWatchOptions,
  LocationPermissionResponse,
  LocationProfile,
  LocationProviderRefType,
  Position,
  RequestPermissionsOptions,
  ReverseGeocodeOptions,
} from '../../types';
import type { NativeBackgroundSessionClass } from './NativeBackgroundSessionClass.types';
import type { NativeGeofencingHandleClass } from './NativeGeofencingHandleClass.types';
import type { NativeHeadingWatchHandleClass } from './NativeHeadingWatchHandleClass.types';
import type { NativeLocationProviderClass } from './NativeLocationProviderClass.types';
import type { NativeLocationUpdatesHandleClass } from './NativeLocationUpdatesHandleClass.types';
import type { NativePositionWatchHandleClass } from './NativePositionWatchHandleClass.types';

export declare class NativeLocationModuleNextClass extends NativeModule {
  requestForegroundPermissions(
    options?: RequestPermissionsOptions
  ): Promise<LocationPermissionResponse>;
  getForegroundPermissions(): Promise<LocationPermissionResponse>;
  requestBackgroundPermissions(
    options?: RequestPermissionsOptions
  ): Promise<LocationPermissionResponse>;
  getBackgroundPermissions(): Promise<LocationPermissionResponse>;
  requestNotificationPermissions(): Promise<PermissionResponse>;
  getNotificationPermissions(): Promise<PermissionResponse>;
  setLocationProvider(provider: SharedRef<LocationProviderRefType>): void;
  getSelectedLocationProviderName(): string;
  hasLocationServicesEnabled(): boolean;
  enableLocationServices(): Promise<boolean>;
  getPosition(options?: GetPositionOptions): Promise<Position | null>;
  watchPosition(profile?: LocationProfile): NativePositionWatchHandleClass;
  geocode(address: string, options?: GeocodeOptions): Promise<Address[]>;
  reverseGeocode(coordinates: Coordinates, options?: ReverseGeocodeOptions): Promise<Address[]>;
  watchHeading(options?: HeadingWatchOptions): NativeHeadingWatchHandleClass;
  LocationProvider: typeof NativeLocationProviderClass;
  PositionWatchHandle: typeof NativePositionWatchHandleClass;
  HeadingWatchHandle: typeof NativeHeadingWatchHandleClass;
  LocationUpdatesHandle: typeof NativeLocationUpdatesHandleClass;
  BackgroundSession: typeof NativeBackgroundSessionClass;
  GeofencingHandle: typeof NativeGeofencingHandleClass;
}
