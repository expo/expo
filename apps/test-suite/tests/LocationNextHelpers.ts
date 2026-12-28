import {
  defineGeofencingTask,
  defineLocationTask,
  Location,
  LocationProvider,
  type GeofencingEvent,
  type Heading,
  type Position,
} from 'expo-location/next';
import { Platform } from 'react-native';

import type { JasmineInterface } from '../types';

export const BACKGROUND_LOCATION_TASK = 'next-background-location-updates';
export const GEOFENCING_TASK = 'nextGeofencing';
export const POSITION_TIMEOUT = 17000;
export const PERMISSION_TIMEOUT = 5000;
export const TASK_TIMEOUT = 3000;
export const HEADING_TIMEOUT = 5000;
const EARLIEST_FIX_TIMESTAMP = Date.UTC(2000, 0, 1);
const CLOCK_SKEW_TOLERANCE = 60000;

const isAndroid = Platform.OS === 'android';

type PositionDeferred = { resolve: (position: Position) => void };

let pendingTaskPosition: PositionDeferred | null = null;
let lastTaskError: string | null = null;

export function nextTaskPosition(timeoutMs: number): Promise<Position> {
  lastTaskError = null;
  const deferred: PositionDeferred = { resolve: () => {} };
  pendingTaskPosition = deferred;
  return new Promise<Position>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pendingTaskPosition === deferred) {
        pendingTaskPosition = null;
      }
      const lastError = lastTaskError === null ? '' : `, last task error: ${lastTaskError}`;
      reject(new Error(`the task received no position within ${timeoutMs} ms${lastError}`));
    }, timeoutMs);
    deferred.resolve = (position) => {
      clearTimeout(timer);
      if (pendingTaskPosition === deferred) {
        pendingTaskPosition = null;
      }
      resolve(position);
    };
  });
}

type GeofencingDeferred = {
  identifier: string;
  resolve: (event: GeofencingEvent) => void;
};

let pendingGeofencingEvent: GeofencingDeferred | null = null;
let lastGeofencingError: string | null = null;

export function nextGeofencingEvent(
  identifier: string,
  timeoutMs: number
): Promise<GeofencingEvent> {
  lastGeofencingError = null;
  const deferred: GeofencingDeferred = { identifier, resolve: () => {} };
  pendingGeofencingEvent = deferred;
  return new Promise<GeofencingEvent>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pendingGeofencingEvent === deferred) {
        pendingGeofencingEvent = null;
      }
      const lastError =
        lastGeofencingError === null ? '' : `, last task error: ${lastGeofencingError}`;
      reject(
        new Error(
          `the task received no event for the region '${identifier}' within ${timeoutMs} ms${lastError}`
        )
      );
    }, timeoutMs);
    deferred.resolve = (event) => {
      clearTimeout(timer);
      if (pendingGeofencingEvent === deferred) {
        pendingGeofencingEvent = null;
      }
      resolve(event);
    };
  });
}

export function headingOrPending<T>(t: JasmineInterface, call: () => T): T {
  try {
    return call();
  } catch (error: any) {
    if (error?.code === 'ERR_HEADING_UNAVAILABLE') {
      t.pending('the device has no heading sensor');
    }
    throw error;
  }
}

export async function geofencingOrPending<T>(
  t: JasmineInterface,
  call: () => Promise<T>
): Promise<T> {
  try {
    return await call();
  } catch (error: any) {
    if (error?.code === 'ERR_GEOFENCING_UNSUPPORTED') {
      t.pending('the selected location provider cannot monitor regions');
    }
    throw error;
  }
}

export function expectHeading(t: JasmineInterface, heading: Heading) {
  const now = Date.now();
  t.expect(typeof heading.magneticHeading).toBe('number');
  t.expect(heading.magneticHeading).toBeGreaterThanOrEqual(0);
  t.expect(heading.magneticHeading).toBeLessThanOrEqual(360);
  t.expect(heading.trueHeading === null || (heading.trueHeading >= 0 && heading.trueHeading <= 360))
    .withContext('trueHeading')
    .toBe(true);
  t.expect(heading.accuracy === null || heading.accuracy >= 0)
    .withContext('accuracy')
    .toBe(true);
  t.expect(typeof heading.timestamp).toBe('number');
  t.expect(heading.timestamp).toBeGreaterThanOrEqual(EARLIEST_FIX_TIMESTAMP);
  t.expect(heading.timestamp).toBeLessThanOrEqual(now + CLOCK_SKEW_TOLERANCE);
}

export function expectPosition(t: JasmineInterface, position: Position) {
  const now = Date.now();
  t.expect(typeof position.coordinates.latitude).toBe('number');
  t.expect(typeof position.coordinates.longitude).toBe('number');
  t.expect(position.coordinates.latitude).toBeGreaterThanOrEqual(-90);
  t.expect(position.coordinates.latitude).toBeLessThanOrEqual(90);
  t.expect(position.coordinates.longitude).toBeGreaterThanOrEqual(-180);
  t.expect(position.coordinates.longitude).toBeLessThanOrEqual(180);
  t.expect(typeof position.timestamp).toBe('number');
  t.expect(position.timestamp).toBeGreaterThanOrEqual(EARLIEST_FIX_TIMESTAMP);
  t.expect(position.timestamp).toBeLessThanOrEqual(now + CLOCK_SKEW_TOLERANCE);
  t.expect(typeof position.mocked).toBe('boolean');

  const nullableFields = [
    'horizontalAccuracy',
    'altitude',
    'mslAltitude',
    'verticalAccuracy',
    'heading',
    'headingAccuracy',
    'speed',
    'speedAccuracy',
  ] as const;
  for (const field of nullableFields) {
    const value = position[field];
    t.expect(value === null || typeof value === 'number')
      .withContext(field)
      .toBe(true);
  }

  const nonNegativeFields = [
    'horizontalAccuracy',
    'verticalAccuracy',
    'headingAccuracy',
    'speed',
    'speedAccuracy',
  ] as const;
  for (const field of nonNegativeFields) {
    const value = position[field];
    t.expect(value === null || value >= 0)
      .withContext(field)
      .toBe(true);
  }
  t.expect(position.heading === null || (position.heading >= 0 && position.heading <= 360))
    .withContext('heading')
    .toBe(true);
}

export function selectDefaultProvider() {
  Location.setLocationProvider(
    LocationProvider.Fallback([LocationProvider.Gms(), LocationProvider.Android()])
  );
}

const providerPasses = [
  {
    label: 'the Android framework provider',
    select: () => Location.setLocationProvider(LocationProvider.Android()),
  },
  {
    label: 'the default fallback provider',
    select: selectDefaultProvider,
  },
];

export function describeForEachProvider(t: JasmineInterface, define: () => void) {
  if (!isAndroid) {
    define();
    return;
  }
  for (const pass of providerPasses) {
    t.describe(`with ${pass.label}`, () => {
      t.beforeAll(() => pass.select());
      t.afterAll(() => selectDefaultProvider());

      define();
    });
  }
}

defineLocationTask({
  taskName: BACKGROUND_LOCATION_TASK,
  onPosition: (position) => pendingTaskPosition?.resolve(position),
  onError: (error) => {
    lastTaskError = `${error.code}: ${error.message}`;
  },
});

defineGeofencingTask({
  taskName: GEOFENCING_TASK,
  onEvent: (event) => {
    if (pendingGeofencingEvent?.identifier === event.identifier) {
      pendingGeofencingEvent.resolve(event);
    }
  },
  onError: (error) => {
    lastGeofencingError = `${error.code}: ${error.message}`;
  },
});
