import {
  GeofencingEventState,
  GeofencingHandle,
  HeadingWatchHandle,
  Location,
  LocationProfile,
  LocationUpdatesHandle,
  PositionWatchHandle,
  type Heading,
  type Position,
} from 'expo-location/next';

import * as TestUtils from '../TestUtils';
import type { JasmineInterface } from '../types';
import { requireNotNull } from '../utils/requireNotNull';
import {
  BACKGROUND_LOCATION_TASK,
  describeForEachProvider,
  expectHeading,
  expectPosition,
  GEOFENCING_TASK,
  geofencingOrPending,
  HEADING_TIMEOUT,
  headingOrPending,
  nextGeofencingEvent,
  nextTaskPosition,
  PERMISSION_TIMEOUT,
  POSITION_TIMEOUT,
  TASK_TIMEOUT,
} from './LocationNextHelpers';

export const name = 'Location@Next Delivery';

export async function test(t: JasmineInterface) {
  const shouldSkipTestsRequiringPermissions =
    await TestUtils.shouldSkipTestsRequiringPermissionsAsync();
  const describeWithPermissions = shouldSkipTestsRequiringPermissions ? t.xdescribe : t.describe;

  describeWithPermissions(
    'Location (next) delivery, each spec waits for a new fix and may take long',
    () => {
      t.beforeAll(async () => {
        await TestUtils.acceptPermissionsAndRunCommandAsync(() =>
          Location.requestForegroundPermissions()
        );
        await TestUtils.acceptPermissionsAndRunCommandAsync(() =>
          Location.requestBackgroundPermissions()
        );
      }, PERMISSION_TIMEOUT * 2);

      describeForEachProvider(t, () => {
        t.describe('Location.watchPosition()', () => {
          t.it(
            'delivers a position of the documented shape, waits for a new fix',
            async () => {
              let handle: PositionWatchHandle | undefined;
              try {
                const position = await new Promise<Position>((resolve, reject) => {
                  handle = Location.watchPosition({
                    profile: LocationProfile.AUTOMOTIVE_NAVIGATION,
                    onPosition: resolve,
                    onError: (error) => reject(new Error(`${error.code}: ${error.message}`)),
                  });
                });
                expectPosition(t, position);
              } finally {
                handle?.dispose();
              }
            },
            POSITION_TIMEOUT
          );
        });

        t.describe('Location.LocationUpdatesHandle', () => {
          t.beforeAll(async () => {
            await new LocationUpdatesHandle(BACKGROUND_LOCATION_TASK).stop();
          });

          t.afterAll(async () => {
            await new LocationUpdatesHandle(BACKGROUND_LOCATION_TASK).stop();
          });

          t.it(
            'delivers a position to the task, waits for a new fix',
            async () => {
              const handle = new LocationUpdatesHandle(BACKGROUND_LOCATION_TASK).withProfile(
                LocationProfile.AUTOMOTIVE_NAVIGATION
              );
              const [position] = await Promise.all([
                nextTaskPosition(POSITION_TIMEOUT),
                handle.start(),
              ]);
              expectPosition(t, position);
            },
            POSITION_TIMEOUT + TASK_TIMEOUT
          );
        });
      });

      t.describe('Location.watchHeading()', () => {
        t.it(
          'delivers a heading of the documented shape, waits for a sensor reading',
          async () => {
            let handle: HeadingWatchHandle | undefined;
            try {
              const heading = await new Promise<Heading>((resolve, reject) => {
                handle = headingOrPending(t, () =>
                  Location.watchHeading({
                    trueHeading: false,
                    onHeading: resolve,
                    onError: (error) => reject(new Error(`${error.code}: ${error.message}`)),
                  })
                );
              });
              expectHeading(t, heading);
            } finally {
              handle?.dispose();
            }
          },
          HEADING_TIMEOUT
        );

        t.it(
          'delivers a true heading, waits for the position of the device',
          async () => {
            let handle: HeadingWatchHandle | undefined;
            try {
              const heading = await new Promise<Heading>((resolve, reject) => {
                handle = headingOrPending(t, () =>
                  Location.watchHeading({
                    filter: 0,
                    trueHeading: true,
                    onHeading: (value) => {
                      if (value.trueHeading !== null) {
                        resolve(value);
                      }
                    },
                    onError: (error) => reject(new Error(`${error.code}: ${error.message}`)),
                  })
                );
              });
              expectHeading(t, heading);
              t.expect(typeof heading.trueHeading).toBe('number');
            } finally {
              handle?.dispose();
            }
          },
          POSITION_TIMEOUT
        );
      });

      t.describe('Location.GeofencingHandle', () => {
        t.beforeAll(async () => {
          await new GeofencingHandle(GEOFENCING_TASK).stop();
        });

        t.afterAll(async () => {
          await new GeofencingHandle(GEOFENCING_TASK).stop();
        });

        t.it(
          'delivers an inside event for a region around the device, waits for the system',
          async () => {
            const position = requireNotNull(
              await Location.getPosition({
                profile: LocationProfile.AUTOMOTIVE_NAVIGATION,
                maxCachedAge: 600,
                timeout: 3,
              })
            );
            const region = {
              identifier: 'around-the-device',
              latitude: position.coordinates.latitude,
              longitude: position.coordinates.longitude,
              radius: 1000,
            };
            const handle = new GeofencingHandle(GEOFENCING_TASK);
            const [event] = await geofencingOrPending(t, () =>
              Promise.all([
                nextGeofencingEvent(region.identifier, POSITION_TIMEOUT),
                handle.start([region]),
              ])
            );
            t.expect(event.identifier).toBe(region.identifier);
            t.expect(event.state).toBe(GeofencingEventState.Inside);
            t.expect(typeof event.timestamp).toBe('number');
          },
          POSITION_TIMEOUT + TASK_TIMEOUT * 2
        );
      });
    }
  );
}
