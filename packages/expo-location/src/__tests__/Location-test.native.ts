import { Platform } from 'expo';
import { mockProperty, unmockAllProperties } from 'jest-expo';

import ExpoLocation from '../ExpoLocation';
import * as Location from '../index';

const fakeReturnValue = {
  coords: {
    latitude: 1,
    longitude: 2,
    altitude: 3,
    accuracy: 4,
    heading: 5,
    speed: 6,
  },
  timestamp: 7,
};

function applyMocks() {
  mockProperty(
    ExpoLocation,
    'getCurrentPositionAsync',
    jest.fn(async () => fakeReturnValue)
  );
  mockProperty(
    ExpoLocation,
    'requestPermissionsAsync',
    jest.fn(async () => {})
  );
}

beforeAll(() => {
  Location.installWebGeolocationPolyfill();
});

beforeEach(() => {
  applyMocks();
});

afterEach(() => {
  unmockAllProperties();
});

it(`getCurrentPositionAsync works`, async () => {
  const result = await Location.getCurrentPositionAsync({});
  expect(result).toEqual(fakeReturnValue);
});

describe('watchPositionAsync', () => {
  it(`receives repeated events`, async () => {
    let resolveBarrier;
    const callback = jest.fn();
    const watchBarrier = new Promise((resolve) => {
      resolveBarrier = resolve;
    });
    mockProperty(ExpoLocation, 'watchPositionImplAsync', jest.fn(resolveBarrier));
    await Location.watchPositionAsync({}, callback);
    await watchBarrier;

    emitNativeLocationUpdate(fakeReturnValue);
    emitNativeLocationUpdate(fakeReturnValue);
    expect(callback).toHaveBeenCalledTimes(2);
  });
});

if (Platform.OS === 'android') {
  xdescribe('geocodeAsync', () => {
    // TODO(@tsapeta): This doesn't work due to missing Google Maps API key.
    it(`falls back to Google Maps API on Android without Google Play services`, () => {
      mockProperty(ExpoLocation, 'geocodeAsync', async () => {
        const error = new Error();
        (error as any).code = 'E_NO_GEOCODER';
        throw error;
      });
      return expect(Location.geocodeAsync('Googleplex')).rejects.toMatchObject({
        code: 'E_NO_GEOCODER',
      });
    });
  });
}

describe('startMotionActivityUpdatesAsync', () => {
  it(`registers a task and reports it as started`, async () => {
    mockProperty(
      ExpoLocation,
      'startMotionActivityUpdatesAsync',
      jest.fn(async () => {})
    );
    mockProperty(
      ExpoLocation,
      'hasStartedMotionActivityUpdatesAsync',
      jest.fn(async () => true)
    );

    await Location.startMotionActivityUpdatesAsync('motion-task');

    expect(ExpoLocation.startMotionActivityUpdatesAsync).toHaveBeenCalledWith('motion-task', {});
    await expect(Location.hasStartedMotionActivityUpdatesAsync('motion-task')).resolves.toBe(true);
  });

  it(`forwards the foregroundService option`, async () => {
    mockProperty(
      ExpoLocation,
      'startMotionActivityUpdatesAsync',
      jest.fn(async () => {})
    );

    const foregroundService = { notificationTitle: 'Title', notificationBody: 'Body' };
    await Location.startMotionActivityUpdatesAsync('motion-task', { foregroundService });

    expect(ExpoLocation.startMotionActivityUpdatesAsync).toHaveBeenCalledWith('motion-task', {
      foregroundService,
    });
  });

  it(`rejects an empty task name`, () => {
    return expect(Location.startMotionActivityUpdatesAsync('')).rejects.toEqual(expect.any(Error));
  });
});

describe('stopMotionActivityUpdatesAsync', () => {
  it(`unregisters the task`, async () => {
    mockProperty(
      ExpoLocation,
      'stopMotionActivityUpdatesAsync',
      jest.fn(async () => {})
    );

    await Location.stopMotionActivityUpdatesAsync('motion-task');

    expect(ExpoLocation.stopMotionActivityUpdatesAsync).toHaveBeenCalledWith('motion-task');
  });
});

describe('watchHeadingAsync', () => {
  it(`passes heading options to the native module`, async () => {
    const watchDeviceHeading = jest.fn(async () => {});
    mockProperty(ExpoLocation, 'watchDeviceHeading', watchDeviceHeading);

    const subscription = await Location.watchHeadingAsync(jest.fn(), undefined, {
      headingFilter: 0.5,
    });

    expect(watchDeviceHeading).toHaveBeenCalledWith(Location._getCurrentWatchId(), {
      headingFilter: 0.5,
    });
    subscription.remove();
  });

  it(`passes empty options when none are given`, async () => {
    const watchDeviceHeading = jest.fn(async () => {});
    mockProperty(ExpoLocation, 'watchDeviceHeading', watchDeviceHeading);

    const subscription = await Location.watchHeadingAsync(jest.fn());

    expect(watchDeviceHeading).toHaveBeenCalledWith(Location._getCurrentWatchId(), {});
    subscription.remove();
  });
});

describe('a watch that fails to start', () => {
  const startError = new Error('Not authorized to use location services');

  beforeEach(() => {
    mockProperty(
      ExpoLocation,
      'removeWatchAsync',
      jest.fn(async () => {})
    );
  });

  it(`watchPositionAsync removes the watch and its callbacks`, async () => {
    mockProperty(
      ExpoLocation,
      'watchPositionImplAsync',
      jest.fn(async () => {
        throw startError;
      })
    );
    const callback = jest.fn();
    const errorHandler = jest.fn();

    await expect(Location.watchPositionAsync({}, callback, errorHandler)).rejects.toBe(startError);
    const watchId = Location._getCurrentWatchId();
    expect(ExpoLocation.removeWatchAsync).toHaveBeenCalledWith(watchId);

    ExpoLocation.emit('Expo.locationChanged', { watchId, location: fakeReturnValue });
    ExpoLocation.emit('Expo.locationError', { watchId, reason: 'Location unavailable' });
    expect(callback).not.toHaveBeenCalled();
    expect(errorHandler).not.toHaveBeenCalled();
  });

  it(`watchHeadingAsync removes the watch and its callbacks`, async () => {
    mockProperty(
      ExpoLocation,
      'watchDeviceHeading',
      jest.fn(async () => {
        throw startError;
      })
    );
    const callback = jest.fn();
    const errorHandler = jest.fn();

    await expect(Location.watchHeadingAsync(callback, errorHandler)).rejects.toBe(startError);
    const watchId = Location._getCurrentWatchId();
    expect(ExpoLocation.removeWatchAsync).toHaveBeenCalledWith(watchId);

    ExpoLocation.emit('Expo.headingChanged', { watchId, heading: { trueHeading: 1 } });
    ExpoLocation.emit('Expo.locationError', { watchId, reason: 'Heading unavailable' });
    expect(callback).not.toHaveBeenCalled();
    expect(errorHandler).not.toHaveBeenCalled();
  });

  it(`watchMotionActivityAsync removes the watch and its callbacks`, async () => {
    mockProperty(
      ExpoLocation,
      'watchMotionActivityImplAsync',
      jest.fn(async () => {
        throw startError;
      })
    );
    const callback = jest.fn();
    const errorHandler = jest.fn();

    await expect(Location.watchMotionActivityAsync(callback, errorHandler)).rejects.toBe(
      startError
    );
    const watchId = Location._getCurrentWatchId();
    expect(ExpoLocation.removeWatchAsync).toHaveBeenCalledWith(watchId);

    ExpoLocation.emit('Expo.motionActivityChanged', { watchId, activity: { stationary: true } });
    ExpoLocation.emit('Expo.locationError', { watchId, reason: 'Motion activity unavailable' });
    expect(callback).not.toHaveBeenCalled();
    expect(errorHandler).not.toHaveBeenCalled();
  });
});

describe('reverseGeocodeAsync', () => {
  it(`rejects non-numeric latitude/longitude`, () => {
    // We need to cast these latitude/longitude strings to any type, so TypeScript diagnostics will pass here.
    return expect(
      Location.reverseGeocodeAsync({ latitude: '37.7' as any, longitude: '-122.5' as any })
    ).rejects.toEqual(expect.any(TypeError));
  });
});

describe('navigator.geolocation polyfill', () => {
  beforeEach(() => {
    applyMocks();
  });

  afterEach(() => {
    unmockAllProperties();
  });

  describe('getCurrentPosition', () => {
    it(`delegates to getCurrentPositionAsync`, async () => {
      let pass: (_arg?: any) => void;
      const barrier = new Promise((resolve) => {
        pass = resolve;
      });
      navigator.geolocation.getCurrentPosition(pass!, pass!, {});
      await barrier;
      expect(ExpoLocation.getCurrentPositionAsync).toHaveBeenCalled();
    });
  });

  describe('watchPosition', () => {
    it(`watches for updates and stops when clearWatch is called`, async () => {
      let resolveBarrier: (_args?: any) => void;
      const watchBarrier = new Promise((resolve) => {
        resolveBarrier = resolve;
      });
      mockProperty(
        ExpoLocation,
        'watchPositionImplAsync',
        jest.fn(async () => {
          resolveBarrier!();
        })
      );
      const callback = jest.fn();

      const watchId = navigator.geolocation.watchPosition(callback);
      await watchBarrier;

      emitNativeLocationUpdate(fakeReturnValue);
      emitNativeLocationUpdate(fakeReturnValue);
      expect(callback).toHaveBeenCalledTimes(2);

      navigator.geolocation.clearWatch(watchId);
      emitNativeLocationUpdate(fakeReturnValue);
      expect(callback).toHaveBeenCalledTimes(2);
    });
  });
});

function emitNativeLocationUpdate(location: any) {
  ExpoLocation.emit('Expo.locationChanged', {
    watchId: Location._getCurrentWatchId(),
    location,
  });
}
