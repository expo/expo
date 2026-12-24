import { UnavailabilityError } from 'expo';
import type { NativeModule, PermissionResponse, SharedObject, SharedRef } from 'expo';

import type {
  Address,
  BackgroundSessionOptions,
  BackgroundSessionStatus,
  BackgroundTaskStatus,
  Coordinates,
  GeocodeOptions,
  GeofencingRegion,
  GetPositionOptions,
  HeadingWatchOptions,
  HeadingWatchStatus,
  LocationPermissionResponse,
  LocationProfile,
  LocationProviderRefType,
  Position,
  PositionWatchStatus,
  RequestPermissionsOptions,
  ReverseGeocodeOptions,
} from '../types';
import type { NativeGeofencingHandleClass } from './types/NativeGeofencingHandleClass.types';
import type { NativeHeadingWatchHandleClass } from './types/NativeHeadingWatchHandleClass.types';
import type { NativeLocationModuleNextClass } from './types/NativeLocationModuleNextClass.types';
import type { NativeLocationProviderClass } from './types/NativeLocationProviderClass.types';
import type { NativeLocationUpdatesHandleClass } from './types/NativeLocationUpdatesHandleClass.types';
import type { NativePositionWatchHandleClass } from './types/NativePositionWatchHandleClass.types';

function unavailable(propertyName: string): never {
  throw new UnavailabilityError('expo-location', propertyName);
}

class NativeLocationProviderWeb {
  constructor() {
    unavailable('LocationProvider');
  }

  static Gms(): SharedRef<LocationProviderRefType> {
    return unavailable('LocationProvider.Gms');
  }

  static Android(): SharedRef<LocationProviderRefType> {
    return unavailable('LocationProvider.Android');
  }

  static Fallback(
    _providers: SharedRef<LocationProviderRefType>[]
  ): SharedRef<LocationProviderRefType> {
    return unavailable('LocationProvider.Fallback');
  }
}

class NativePositionWatchHandleWeb implements Omit<
  NativePositionWatchHandleClass,
  keyof InstanceType<SharedObject>
> {
  constructor() {
    unavailable('PositionWatchHandle');
  }

  pause(): void {
    unavailable('PositionWatchHandle.pause');
  }

  resume(): boolean {
    return unavailable('PositionWatchHandle.resume');
  }

  withProfile(_profile: LocationProfile): NativePositionWatchHandleClass {
    return unavailable('PositionWatchHandle.withProfile');
  }

  withInterval(_intervalSeconds: number): NativePositionWatchHandleClass {
    return unavailable('PositionWatchHandle.withInterval');
  }

  restart(): boolean {
    return unavailable('PositionWatchHandle.restart');
  }

  status(): PositionWatchStatus {
    return unavailable('PositionWatchHandle.status');
  }
}

class NativeHeadingWatchHandleWeb implements Omit<
  NativeHeadingWatchHandleClass,
  keyof InstanceType<SharedObject>
> {
  constructor() {
    unavailable('HeadingWatchHandle');
  }

  pause(): void {
    unavailable('HeadingWatchHandle.pause');
  }

  resume(): boolean {
    return unavailable('HeadingWatchHandle.resume');
  }

  withFilter(_degrees: number): NativeHeadingWatchHandleClass {
    return unavailable('HeadingWatchHandle.withFilter');
  }

  withTrueHeading(_enabled: boolean): NativeHeadingWatchHandleClass {
    return unavailable('HeadingWatchHandle.withTrueHeading');
  }

  restart(): boolean {
    return unavailable('HeadingWatchHandle.restart');
  }

  status(): HeadingWatchStatus {
    return unavailable('HeadingWatchHandle.status');
  }
}

class NativeLocationUpdatesHandleWeb implements NativeLocationUpdatesHandleClass {
  constructor(_taskName: string) {
    unavailable('LocationUpdatesHandle');
  }

  withProfile(_profile: LocationProfile): void {
    unavailable('LocationUpdatesHandle.withProfile');
  }

  async start(): Promise<void> {
    return unavailable('LocationUpdatesHandle.start');
  }

  async stop(): Promise<void> {
    return unavailable('LocationUpdatesHandle.stop');
  }

  async hasStarted(): Promise<boolean> {
    return unavailable('LocationUpdatesHandle.hasStarted');
  }

  status(): BackgroundTaskStatus {
    return unavailable('LocationUpdatesHandle.status');
  }
}

class NativeBackgroundSessionWeb {
  constructor() {
    unavailable('BackgroundSession');
  }

  static async ensureStarted(_options?: BackgroundSessionOptions): Promise<void> {
    return unavailable('BackgroundSession.ensureStarted');
  }

  static async stop(): Promise<void> {
    return unavailable('BackgroundSession.stop');
  }

  static status(): BackgroundSessionStatus {
    return unavailable('BackgroundSession.status');
  }
}

class NativeGeofencingHandleWeb implements NativeGeofencingHandleClass {
  constructor(_taskName: string) {
    unavailable('GeofencingHandle');
  }

  async start(_regions: GeofencingRegion[]): Promise<void> {
    return unavailable('GeofencingHandle.start');
  }

  async stop(): Promise<void> {
    return unavailable('GeofencingHandle.stop');
  }

  async hasStarted(): Promise<boolean> {
    return unavailable('GeofencingHandle.hasStarted');
  }
}

const nativeLocationModuleNextWeb = {
  async requestForegroundPermissions(
    _options?: RequestPermissionsOptions
  ): Promise<LocationPermissionResponse> {
    return unavailable('requestForegroundPermissions');
  },

  async getForegroundPermissions(): Promise<LocationPermissionResponse> {
    return unavailable('getForegroundPermissions');
  },

  async requestBackgroundPermissions(
    _options?: RequestPermissionsOptions
  ): Promise<LocationPermissionResponse> {
    return unavailable('requestBackgroundPermissions');
  },

  async getBackgroundPermissions(): Promise<LocationPermissionResponse> {
    return unavailable('getBackgroundPermissions');
  },

  async requestNotificationPermissions(): Promise<PermissionResponse> {
    return unavailable('requestNotificationPermissions');
  },

  async getNotificationPermissions(): Promise<PermissionResponse> {
    return unavailable('getNotificationPermissions');
  },

  setLocationProvider(_provider: SharedRef<LocationProviderRefType>): void {
    unavailable('setLocationProvider');
  },

  getSelectedLocationProviderName(): string {
    return unavailable('getSelectedLocationProviderName');
  },

  hasLocationServicesEnabled(): boolean {
    return unavailable('hasLocationServicesEnabled');
  },

  async enableLocationServices(): Promise<boolean> {
    return unavailable('enableLocationServices');
  },

  async getPosition(_options?: GetPositionOptions): Promise<Position | null> {
    return unavailable('getPosition');
  },

  watchPosition(_profile?: LocationProfile): NativePositionWatchHandleClass {
    return unavailable('watchPosition');
  },

  async geocode(_address: string, _options?: GeocodeOptions): Promise<Address[]> {
    return unavailable('geocode');
  },

  async reverseGeocode(
    _coordinates: Coordinates,
    _options?: ReverseGeocodeOptions
  ): Promise<Address[]> {
    return unavailable('reverseGeocode');
  },

  watchHeading(_options?: HeadingWatchOptions): NativeHeadingWatchHandleClass {
    return unavailable('watchHeading');
  },

  LocationProvider: NativeLocationProviderWeb as unknown as typeof NativeLocationProviderClass,
  PositionWatchHandle:
    NativePositionWatchHandleWeb as unknown as typeof NativePositionWatchHandleClass,
  HeadingWatchHandle:
    NativeHeadingWatchHandleWeb as unknown as typeof NativeHeadingWatchHandleClass,
  LocationUpdatesHandle: NativeLocationUpdatesHandleWeb,
  BackgroundSession: NativeBackgroundSessionWeb,
  GeofencingHandle: NativeGeofencingHandleWeb,
} satisfies Omit<NativeLocationModuleNextClass, keyof InstanceType<NativeModule>>;

export const NativeLocationModuleNext: NativeLocationModuleNextClass =
  nativeLocationModuleNextWeb as unknown as NativeLocationModuleNextClass;
export const NativeLocationProvider = NativeLocationModuleNext.LocationProvider;
export const NativePositionWatchHandle = NativeLocationModuleNext.PositionWatchHandle;
export const NativeLocationUpdatesHandle = NativeLocationModuleNext.LocationUpdatesHandle;
export const NativeBackgroundSession = NativeLocationModuleNext.BackgroundSession;
export const NativeGeofencingHandle = NativeLocationModuleNext.GeofencingHandle;
