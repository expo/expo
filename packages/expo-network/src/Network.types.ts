// @needsAudit
export type NetworkState = {
  /**
   * A [`NetworkStateType`](#networkstatetype) enum value that represents the current network
   * connection type.
   */
  type?: NetworkStateType;
  /**
   * If there is an active network connection. Note that this does not mean that internet is reachable.
   * This field is `false` if the type is either `Network.NetworkStateType.NONE` or `Network.NetworkStateType.UNKNOWN`,
   * `true` otherwise.
   */
  isConnected?: boolean;
  /**
   * If the internet is reachable with the currently active network connection. On Android, this
   * requires the active network to have internet capability (`NET_CAPABILITY_INTERNET`), confirmed
   * internet access (`NET_CAPABILITY_VALIDATED`), and a usable connection state. VPN connections
   * also require non-zero downstream bandwidth. On iOS, this value will always be the same as
   * `isConnected`.
   *
   * When [`configure()`](#networkconfigureconfiguration) sets a `reachabilityUrl`, this value is the
   * result of the request to that URL on all platforms. It is `null` while the first request is in
   * progress.
   */
  isInternetReachable?: boolean | null;
  /**
   * If the active network connection is expensive to use, for example a metered connection, mobile
   * data, or a personal hotspot. This field is `false` when there is no active network connection.
   *
   * On web, this is the value of `navigator.connection.saveData`. It is `undefined` in browsers
   * that do not support the Network Information API.
   */
  isConnectionExpensive?: boolean;
};

/**
 * The configuration for [`configure()`](#networkconfigureconfiguration).
 */
export type NetworkConfiguration = {
  /**
   * The URL that the library requests to find if the internet is reachable. The library sends no
   * requests when this value is not set.
   *
   * On web, the server must allow cross-origin requests from your website.
   */
  reachabilityUrl?: string;
  /**
   * The HTTP method of the request.
   * @default 'HEAD'
   */
  reachabilityMethod?: 'HEAD' | 'GET';
  /**
   * The HTTP headers of the request.
   */
  reachabilityHeaders?: Record<string, string>;
  /**
   * A function that receives the response and returns if the internet is reachable. The default
   * function returns `true` for a response with a status in the range 200-299.
   */
  reachabilityTest?: (response: Response) => boolean | Promise<boolean>;
  /**
   * The time in milliseconds after which a request with no response fails.
   * @default 15000
   */
  reachabilityRequestTimeout?: number;
  /**
   * The time in milliseconds between requests when the internet is reachable.
   * @default 60000
   */
  reachabilityLongTimeout?: number;
  /**
   * The time in milliseconds between requests when the internet is not reachable.
   * @default 5000
   */
  reachabilityShortTimeout?: number;
};

// @needsAudit
/**
 * An enum of the different types of devices supported by Expo.
 */
export enum NetworkStateType {
  /**
   * No active network connection detected.
   */
  NONE = 'NONE',
  /**
   * The connection type could not be determined.
   */
  UNKNOWN = 'UNKNOWN',
  /**
   * Active network connection over mobile data or [`DUN-specific`](https://developer.android.com/reference/android/net/ConnectivityManager#TYPE_MOBILE_DUN)
   * mobile connection when setting an upstream connection for tethering.
   * @platform android
   * @platform ios
   * @platform web
   */
  CELLULAR = 'CELLULAR',
  /**
   * Active network connection over Wi-Fi.
   * @platform android
   * @platform ios
   * @platform web
   */
  WIFI = 'WIFI',
  /**
   * Active network connection over Bluetooth.
   * @platform android
   * @platform web
   */
  BLUETOOTH = 'BLUETOOTH',
  /**
   * Active network connection over Ethernet.
   * @platform android
   * @platform ios
   * @platform web
   */
  ETHERNET = 'ETHERNET',
  /**
   * Active network connection over WiMAX.
   * @platform android
   * @platform web
   */
  WIMAX = 'WIMAX',
  /**
   * Active network connection over VPN.
   * @platform android
   */
  VPN = 'VPN',
  /**
   * Active network connection over other network connection types.
   * @platform android
   * @platform web
   */
  OTHER = 'OTHER',
}

// @needsAudit
/**
 * Represents an event that provides the updated network state when there is a change in the network status.
 * This is passed as the argument to listeners registered with [`addNetworkStateListener()`](#networkaddnetworkstatelistenerlistener).
 */
export type NetworkStateEvent = NetworkState;

/**
 * @hidden
 */
export type NetworkEvents = {
  onNetworkStateChanged(event: NetworkStateEvent): void;
};
