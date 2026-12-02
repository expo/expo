import ExpoNetwork from '../ExpoNetwork';
import * as Network from '../Network';
import { type NetworkState, NetworkStateType } from '../Network.types';

jest.mock('../ExpoNetwork', () => {
  const mockListeners = new Set<Function>();
  return {
    __esModule: true,
    default: {
      getNetworkStateAsync: jest.fn(),
      addListener: jest.fn((_eventName: string, mockListener: Function) => {
        mockListeners.add(mockListener);
        return { remove: () => mockListeners.delete(mockListener) };
      }),
      emit: (mockState: object) => mockListeners.forEach((mockListener) => mockListener(mockState)),
    },
  };
});

const native = ExpoNetwork as unknown as {
  getNetworkStateAsync: jest.Mock;
  emit(state: NetworkState): void;
};

const wifi: NetworkState = {
  type: NetworkStateType.WIFI,
  isConnected: true,
  isInternetReachable: true,
  isConnectionExpensive: false,
};
const none: NetworkState = {
  type: NetworkStateType.NONE,
  isConnected: false,
  isInternetReachable: false,
  isConnectionExpensive: false,
};

const fetchMock = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  global.fetch = fetchMock;
  fetchMock.mockReset().mockResolvedValue({ ok: true });
  native.getNetworkStateAsync.mockReset().mockResolvedValue(wifi);
});

afterEach(() => {
  Network.configure({});
  jest.useRealTimers();
});

it('returns the native state when no reachability URL is set', async () => {
  await expect(Network.getNetworkStateAsync()).resolves.toEqual(wifi);
  expect(fetchMock).not.toHaveBeenCalled();
});

describe('with a reachability URL', () => {
  beforeEach(() => {
    Network.configure({ reachabilityUrl: 'https://example.com/health' });
  });

  it('sets isInternetReachable from the request result', async () => {
    await expect(Network.getNetworkStateAsync()).resolves.toEqual(wifi);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.com/health',
      expect.objectContaining({ method: 'HEAD' })
    );

    fetchMock.mockResolvedValue({ ok: false });
    await expect(Network.getNetworkStateAsync()).resolves.toEqual({
      ...wifi,
      isInternetReachable: false,
    });

    fetchMock.mockRejectedValue(new Error('Network request failed'));
    await expect(Network.getNetworkStateAsync()).resolves.toEqual({
      ...wifi,
      isInternetReachable: false,
    });
  });

  it('uses the reachabilityTest function', async () => {
    Network.configure({
      reachabilityUrl: 'https://example.com/health',
      reachabilityTest: (response) => response.status === 204,
    });
    fetchMock.mockResolvedValue({ ok: true, status: 200 });
    await expect(Network.getNetworkStateAsync()).resolves.toMatchObject({
      isInternetReachable: false,
    });
  });

  it('reports the internet as unreachable when the request does not complete in time', async () => {
    fetchMock.mockImplementation(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('Aborted')));
        })
    );
    const state = Network.getNetworkStateAsync();
    await jest.advanceTimersByTimeAsync(15000);
    await expect(state).resolves.toMatchObject({ isInternetReachable: false });
  });

  it('does not send a request when there is no connection', async () => {
    native.getNetworkStateAsync.mockResolvedValue(none);
    await expect(Network.getNetworkStateAsync()).resolves.toEqual(none);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('notifies listeners when the request result changes', async () => {
    const listener = jest.fn();
    const subscription = Network.addNetworkStateListener(listener);
    await jest.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(wifi);

    fetchMock.mockResolvedValue({ ok: false });
    await jest.advanceTimersByTimeAsync(60000);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith({ ...wifi, isInternetReachable: false });

    fetchMock.mockResolvedValue({ ok: true });
    await jest.advanceTimersByTimeAsync(5000);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(listener).toHaveBeenLastCalledWith(wifi);

    subscription.remove();
  });

  it('checks again immediately when the native state changes', async () => {
    const listener = jest.fn();
    const subscription = Network.addNetworkStateListener(listener);
    await jest.advanceTimersByTimeAsync(0);

    native.emit(none);
    expect(listener).toHaveBeenLastCalledWith(none);

    fetchMock.mockClear();
    native.emit({ ...wifi, type: NetworkStateType.CELLULAR });
    expect(listener).toHaveBeenLastCalledWith({
      ...wifi,
      type: NetworkStateType.CELLULAR,
      isInternetReachable: null,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenLastCalledWith({ ...wifi, type: NetworkStateType.CELLULAR });

    subscription.remove();
  });

  it('stops the requests when the last listener is removed', async () => {
    const subscription = Network.addNetworkStateListener(() => {});
    await jest.advanceTimersByTimeAsync(0);
    subscription.remove();

    fetchMock.mockClear();
    await jest.advanceTimersByTimeAsync(120000);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it('notifies listeners with the native state when the reachability URL is removed', async () => {
  Network.configure({ reachabilityUrl: 'https://example.com/health' });
  fetchMock.mockResolvedValue({ ok: false });
  const listener = jest.fn();
  const subscription = Network.addNetworkStateListener(listener);
  await jest.advanceTimersByTimeAsync(0);
  expect(listener).toHaveBeenLastCalledWith({ ...wifi, isInternetReachable: false });

  Network.configure({});
  await jest.advanceTimersByTimeAsync(0);
  expect(listener).toHaveBeenLastCalledWith(wifi);
  subscription.remove();
});

it('does not notify listeners when the native state did not change', () => {
  const listener = jest.fn();
  const subscription = Network.addNetworkStateListener(listener);
  native.emit(wifi);
  native.emit({ ...wifi });
  expect(listener).toHaveBeenCalledTimes(1);
  native.emit(none);
  expect(listener).toHaveBeenCalledTimes(2);
  subscription.remove();
});
