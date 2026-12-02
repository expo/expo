import type { EventSubscription } from 'expo';

import ExpoNetwork from './ExpoNetwork';
import type { NetworkConfiguration, NetworkState } from './Network.types';

type Listener = (state: NetworkState) => void;

const listeners = new Set<Listener>();
let configuration: NetworkConfiguration = {};
let nativeSubscription: EventSubscription | null = null;
let nativeState: NetworkState = {};
let emittedState: NetworkState | null = null;
let isReachable: boolean | null = null;
let probe: { promise: Promise<void>; controller: AbortController } | null = null;
let probeTimer: ReturnType<typeof setTimeout> | null = null;

function getState(): NetworkState {
  return configuration.reachabilityUrl
    ? { ...nativeState, isInternetReachable: isReachable }
    : nativeState;
}

function isEqual(a: NetworkState, b: NetworkState): boolean {
  return (
    a.type === b.type &&
    a.isConnected === b.isConnected &&
    a.isInternetReachable === b.isInternetReachable &&
    a.isConnectionExpensive === b.isConnectionExpensive
  );
}

function emitIfChanged() {
  const state = getState();
  if (listeners.size === 0 || (emittedState && isEqual(emittedState, state))) {
    return;
  }
  emittedState = state;
  listeners.forEach((listener) => listener(state));
}

function cancelProbe() {
  if (probeTimer) {
    clearTimeout(probeTimer);
    probeTimer = null;
  }
  probe?.controller.abort();
  probe = null;
}

function startProbe() {
  cancelProbe();
  const {
    reachabilityUrl,
    reachabilityMethod = 'HEAD',
    reachabilityHeaders,
    reachabilityTest = (response: Response) => response.ok,
    reachabilityRequestTimeout = 15000,
    reachabilityLongTimeout = 60000,
    reachabilityShortTimeout = 5000,
  } = configuration;
  if (!reachabilityUrl) {
    return;
  }

  const controller = new AbortController();
  const requestTimeout = setTimeout(() => controller.abort(), reachabilityRequestTimeout);
  const promise = fetch(reachabilityUrl, {
    method: reachabilityMethod,
    headers: reachabilityHeaders,
    cache: 'no-store',
    signal: controller.signal,
  })
    .then(reachabilityTest)
    .catch(() => false)
    .then((result) => {
      clearTimeout(requestTimeout);
      // A newer request or a cancellation replaced this request.
      if (probe?.controller !== controller) {
        return;
      }
      probe = null;
      isReachable = result;
      emitIfChanged();
      if (listeners.size > 0) {
        probeTimer = setTimeout(
          startProbe,
          result ? reachabilityLongTimeout : reachabilityShortTimeout
        );
      }
    });
  probe = { promise, controller };
}

function setNativeState(state: NetworkState, restartProbe: boolean) {
  nativeState = state;
  if (!configuration.reachabilityUrl) {
    return;
  }
  if (!state.isConnected) {
    cancelProbe();
    isReachable = false;
  } else if (restartProbe || (!probe && !probeTimer)) {
    isReachable = isReachable || null;
    startProbe();
  }
}

async function readNativeStateAsync(): Promise<void> {
  const state = await ExpoNetwork.getNetworkStateAsync();
  setNativeState(state, false);
}

export function configure(newConfiguration: NetworkConfiguration): void {
  cancelProbe();
  configuration = newConfiguration;
  isReachable = null;
  if (listeners.size > 0) {
    readNativeStateAsync().then(emitIfChanged);
  }
}

export async function getStateAsync(): Promise<NetworkState> {
  if (!configuration.reachabilityUrl) {
    return await ExpoNetwork.getNetworkStateAsync();
  }
  await readNativeStateAsync();
  if (nativeState.isConnected && !probe) {
    startProbe();
  }
  while (probe) {
    await probe.promise;
  }
  emitIfChanged();
  return getState();
}

/**
 * Same as `getStateAsync`, but does not wait for the reachability request. `isInternetReachable`
 * is `null` while the request is in progress.
 */
export async function getLatestStateAsync(): Promise<NetworkState> {
  if (!configuration.reachabilityUrl) {
    return await ExpoNetwork.getNetworkStateAsync();
  }
  await readNativeStateAsync();
  return getState();
}

export function addListener(listener: Listener): EventSubscription {
  listeners.add(listener);
  if (!nativeSubscription) {
    emittedState = null;
    nativeSubscription = ExpoNetwork.addListener('onNetworkStateChanged', (state: NetworkState) => {
      setNativeState(state, true);
      emitIfChanged();
    });
    if (configuration.reachabilityUrl) {
      readNativeStateAsync();
    }
  }
  return {
    remove() {
      listeners.delete(listener);
      if (listeners.size === 0) {
        nativeSubscription?.remove();
        nativeSubscription = null;
        cancelProbe();
      }
    },
  };
}
