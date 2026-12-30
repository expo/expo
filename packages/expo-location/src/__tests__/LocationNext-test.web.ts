import { UnavailabilityError } from 'expo';
import { isTaskDefined } from 'expo-task-manager';

import {
  GeofencingHandle,
  HeadingWatchHandle,
  Location,
  LocationProvider,
  LocationUpdatesHandle,
  PositionWatchHandle,
  defineGeofencingTask,
  defineLocationTask,
  useBackgroundLocationPermissions,
  useForegroundLocationPermissions,
  useLocationServices,
  useNotificationPermissions,
} from '../next';

const TEST_LOCATION_TASK = 'expo-location-next-web-test-location-task';
const TEST_GEOFENCING_TASK = 'expo-location-next-web-test-geofencing-task';

defineLocationTask({
  taskName: TEST_LOCATION_TASK,
  onPosition: jest.fn(),
});

defineGeofencingTask({
  taskName: TEST_GEOFENCING_TASK,
  onEvent: jest.fn(),
});

describe('expo-location/next on web', () => {
  it('imports expo-location/next without throwing at module evaluation time', () => {
    expect(Location).toBeDefined();
    expect(LocationProvider).toBeDefined();
    expect(PositionWatchHandle).toBeDefined();
    expect(HeadingWatchHandle).toBeDefined();
    expect(LocationUpdatesHandle).toBeDefined();
    expect(GeofencingHandle).toBeDefined();
    expect(defineLocationTask).toBeDefined();
    expect(defineGeofencingTask).toBeDefined();
    expect(useForegroundLocationPermissions).toBeDefined();
    expect(useBackgroundLocationPermissions).toBeDefined();
    expect(useNotificationPermissions).toBeDefined();
    expect(useLocationServices).toBeDefined();
  });

  it('defines background tasks at startup without throwing', () => {
    expect(isTaskDefined(TEST_LOCATION_TASK)).toBe(true);
    expect(isTaskDefined(TEST_GEOFENCING_TASK)).toBe(true);
    expect(() =>
      defineLocationTask({ taskName: TEST_LOCATION_TASK, onPosition: jest.fn() })
    ).not.toThrow();
    expect(() =>
      defineGeofencingTask({ taskName: TEST_GEOFENCING_TASK, onEvent: jest.fn() })
    ).not.toThrow();
  });

  it('rejects async Location methods with UnavailabilityError', async () => {
    await expect(Location.getForegroundPermissions()).rejects.toThrow(UnavailabilityError);
    await expect(Location.requestForegroundPermissions()).rejects.toThrow(UnavailabilityError);
    await expect(Location.getBackgroundPermissions()).rejects.toThrow(UnavailabilityError);
    await expect(Location.requestBackgroundPermissions()).rejects.toThrow(UnavailabilityError);
    await expect(Location.getNotificationPermissions()).rejects.toThrow(UnavailabilityError);
    await expect(Location.requestNotificationPermissions()).rejects.toThrow(UnavailabilityError);
    await expect(Location.enableLocationServices()).rejects.toThrow(UnavailabilityError);
    await expect(Location.getPosition()).rejects.toThrow(UnavailabilityError);
    await expect(Location.geocode('Apple Park')).rejects.toThrow(UnavailabilityError);
    await expect(
      Location.reverseGeocode({ latitude: 37.3318, longitude: -122.0312 })
    ).rejects.toThrow(UnavailabilityError);
    await expect(Location.ensureBackgroundSessionStarted()).rejects.toThrow(UnavailabilityError);
    await expect(Location.stopBackgroundSession()).rejects.toThrow(UnavailabilityError);
  });

  it('throws UnavailabilityError from synchronous Location methods', () => {
    expect(() => Location.hasLocationServicesEnabled()).toThrow(UnavailabilityError);
    expect(() => Location.getSelectedLocationProviderName()).toThrow(UnavailabilityError);
    expect(() => Location.setLocationProvider({} as any)).toThrow(UnavailabilityError);
    expect(() => Location.getBackgroundSessionStatus()).toThrow(UnavailabilityError);
    expect(() => Location.watchPosition({ onPosition: jest.fn() })).toThrow(UnavailabilityError);
    expect(() => Location.watchHeading({ onHeading: jest.fn() })).toThrow(UnavailabilityError);
  });

  it('throws UnavailabilityError from LocationProvider static methods', () => {
    expect(() => LocationProvider.Gms()).toThrow(UnavailabilityError);
    expect(() => LocationProvider.Android()).toThrow(UnavailabilityError);
    expect(() => LocationProvider.Fallback([])).toThrow(UnavailabilityError);
  });

  it('throws UnavailabilityError when constructing handle classes', () => {
    expect(() => new PositionWatchHandle()).toThrow(UnavailabilityError);
    expect(() => new HeadingWatchHandle()).toThrow(UnavailabilityError);
    expect(() => new LocationUpdatesHandle()).toThrow(UnavailabilityError);
    expect(() => new GeofencingHandle()).toThrow(UnavailabilityError);
  });
});
