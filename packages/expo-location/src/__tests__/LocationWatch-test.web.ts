import * as Location from '../index';

const position = {
  coords: {
    latitude: 1,
    longitude: 2,
    altitude: 3,
    accuracy: 4,
    altitudeAccuracy: 5,
    heading: 6,
    speed: 7,
  },
  timestamp: 8,
} as GeolocationPosition;

// The browser shares one watch ID sequence between all the code on the page.
const watches = new Map<number, PositionCallback>();
let nextBrowserWatchId = 1;

const geolocation = {
  watchPosition: jest.fn((success: PositionCallback) => {
    const id = nextBrowserWatchId++;
    watches.set(id, success);
    return id;
  }),
  clearWatch: jest.fn((id: number) => {
    watches.delete(id);
  }),
};

function emitPosition() {
  for (const success of [...watches.values()]) {
    success(position);
  }
}

const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation');

beforeAll(() => {
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation });
});

afterAll(() => {
  if (originalGeolocation) {
    Object.defineProperty(navigator, 'geolocation', originalGeolocation);
  } else {
    delete (navigator as any).geolocation;
  }
});

beforeEach(() => {
  watches.clear();
  // Keep the browser IDs ahead of the IDs that `expo-location` assigns.
  nextBrowserWatchId = Location._getCurrentWatchId() + 1;
  jest.clearAllMocks();
});

describe('watchPositionAsync', () => {
  it('receives every position when other code on the page watches the location first', async () => {
    const pageCallback = jest.fn();
    navigator.geolocation.watchPosition(pageCallback);

    const callback = jest.fn();
    const subscription = await Location.watchPositionAsync({}, callback);

    emitPosition();
    emitPosition();

    expect(pageCallback).toHaveBeenCalledTimes(2);
    expect(callback).toHaveBeenCalledTimes(2);
    expect(callback).toHaveBeenLastCalledWith({
      coords: { ...position.coords, mslAltitude: null },
      timestamp: position.timestamp,
    });

    subscription.remove();
  });

  it('removes only its own browser watch', async () => {
    const pageCallback = jest.fn();
    const pageWatchId = navigator.geolocation.watchPosition(pageCallback);

    const callback = jest.fn();
    const subscription = await Location.watchPositionAsync({}, callback, jest.fn());
    subscription.remove();
    emitPosition();

    expect([...watches.keys()]).toEqual([pageWatchId]);
    expect(pageCallback).toHaveBeenCalledTimes(1);
    expect(callback).not.toHaveBeenCalled();
  });

  it('keeps the other subscriptions active when one is removed', async () => {
    navigator.geolocation.watchPosition(jest.fn());

    const firstCallback = jest.fn();
    const secondCallback = jest.fn();
    const first = await Location.watchPositionAsync({}, firstCallback);
    const second = await Location.watchPositionAsync({}, secondCallback);

    first.remove();
    emitPosition();

    expect(firstCallback).not.toHaveBeenCalled();
    expect(secondCallback).toHaveBeenCalledTimes(1);

    second.remove();
    expect(watches.size).toBe(1);
  });
});

describe('watchHeadingAsync', () => {
  it('does not clear a browser watch when its subscription is removed', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const pageWatchId = navigator.geolocation.watchPosition(jest.fn());

    const subscription = await Location.watchHeadingAsync(jest.fn());
    subscription.remove();

    expect([...watches.keys()]).toEqual([pageWatchId]);
    warn.mockRestore();
  });
});
