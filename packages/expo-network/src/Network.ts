import { type EventSubscription, UnavailabilityError } from 'expo';
import { useEffect, useState } from 'react';

import ExpoNetwork from './ExpoNetwork';
import type { NetworkConfiguration, NetworkState, NetworkStateEvent } from './Network.types';
import * as NetworkStateStore from './NetworkStateStore';

export {
  type NetworkConfiguration,
  type NetworkState,
  type NetworkStateEvent,
  NetworkStateType,
} from './Network.types';

/**
 * Sets the configuration of the library. Call this function when your app starts.
 *
 * When the configuration has a `reachabilityUrl`, the library sends a request to that URL to find
 * the value of `isInternetReachable`. The library sends a request when the network state changes,
 * when you call [`getNetworkStateAsync()`](#networkgetnetworkstateasync), and at regular intervals
 * while a listener or the [`useNetworkState()`](#networkusenetworkstate) hook is active.
 *
 * @example
 * ```ts
 * Network.configure({
 *   reachabilityUrl: 'https://example.com/health',
 * });
 * ```
 */
export function configure(configuration: NetworkConfiguration): void {
  NetworkStateStore.configure(configuration);
}

// @needsAudit
/**
 * Gets the device's current network connection state.
 *
 * On web, the field `type` comes from `navigator.connection.type`. Most browsers do not have this
 * property. In these browsers, the field `type` returns `NetworkStateType.UNKNOWN` if there is an
 * active network connection. Otherwise, it returns `NetworkStateType.NONE`.
 *
 * When [`configure()`](#networkconfigureconfiguration) sets a `reachabilityUrl`, this function
 * sends a new request to that URL and waits for the result. Listeners receive the new state.
 * @return A `Promise` that fulfils with a `NetworkState` object.
 *
 * @example
 * ```ts
 * await Network.getNetworkStateAsync();
 * // {
 * //   type: NetworkStateType.CELLULAR,
 * //   isConnected: true,
 * //   isInternetReachable: true,
 * //   isConnectionExpensive: true,
 * // }
 * ```
 */
export async function getNetworkStateAsync(): Promise<NetworkState> {
  if (!ExpoNetwork.getNetworkStateAsync) {
    throw new UnavailabilityError('expo-network', 'getNetworkStateAsync');
  }
  return await NetworkStateStore.getStateAsync();
}

// @needsAudit
/**
 * Gets the device's current IPv4 address. Returns `0.0.0.0` if the IP address could not be retrieved.
 *
 * On web, this method uses the third-party [`ipify service`](https://www.ipify.org/) to get the
 * public IP address of the current device.
 * @return A `Promise` that fulfils with a `string` of the current IP address of the device's main
 * network interface. Can only be IPv4 address.
 *
 * @example
 * ```ts
 * await Network.getIpAddressAsync();
 * // "92.168.32.44"
 * ```
 */
export async function getIpAddressAsync(): Promise<string> {
  if (!ExpoNetwork.getIpAddressAsync) {
    throw new UnavailabilityError('expo-network', 'getIpAddressAsync');
  }
  return await ExpoNetwork.getIpAddressAsync();
}

// @needsAudit
/**
 * Tells if the device is in airplane mode.
 * @return Returns a `Promise` that fulfils with a `boolean` value for whether the device is in
 * airplane mode or not.
 * @platform android
 *
 * @example
 * ```ts
 * await Network.isAirplaneModeEnabledAsync();
 * // false
 * ```
 */
export async function isAirplaneModeEnabledAsync(): Promise<boolean> {
  if (!ExpoNetwork.isAirplaneModeEnabledAsync) {
    throw new UnavailabilityError('expo-network', 'isAirplaneModeEnabledAsync');
  }
  return await ExpoNetwork.isAirplaneModeEnabledAsync();
}

/**
 * Adds a listener that will fire whenever the network state changes.
 *
 * @param listener Callback to execute when the network state changes. The callback is provided with
 * a single argument that is an object containing information about the network state.
 *
 * @example
 * ```ts
 * const subscription = addNetworkStateListener(({ type, isConnected, isInternetReachable }) => {
 *   console.log(`Network type: ${type}, Connected: ${isConnected}, Internet Reachable: ${isInternetReachable}`);
 * });
 * ```
 *
 * @returns A subscription object with a remove function to unregister the listener.
 */
export function addNetworkStateListener(
  listener: (event: NetworkStateEvent) => void
): EventSubscription {
  return NetworkStateStore.addListener(listener);
}

// @needsAudit
/**
 * Returns the current network state of the device. This method
 * initiates a listener for network state changes and cleans up before unmounting.
 *
 * @example
 * ```ts
 * const networkState = useNetworkState();
 * console.log(`Current network type: ${networkState.type}`);
 * ```
 *
 * @return The current network state of the device, including connectivity and type.
 */
export function useNetworkState(): NetworkState {
  const [networkState, setNetworkState] = useState<NetworkState>({});

  useEffect(() => {
    NetworkStateStore.getLatestStateAsync().then(setNetworkState);
    const listener = addNetworkStateListener((networkState) => setNetworkState(networkState));
    return () => listener.remove();
  }, []);

  return networkState;
}
