import { NativeModule, registerWebModule } from 'expo';

import type { NetworkEvents, NetworkState } from './Network.types';
import { NetworkStateType } from './Network.types';

const onNetworkStateEventName = 'onNetworkStateChanged';

// The Network Information API is not in the TypeScript DOM library.
type NetworkInformation = EventTarget & {
  saveData?: boolean;
  type?: string;
};

const connectionTypes: Record<string, NetworkStateType> = {
  bluetooth: NetworkStateType.BLUETOOTH,
  cellular: NetworkStateType.CELLULAR,
  ethernet: NetworkStateType.ETHERNET,
  wifi: NetworkStateType.WIFI,
  wimax: NetworkStateType.WIMAX,
  mixed: NetworkStateType.OTHER,
  other: NetworkStateType.OTHER,
};

function getConnection(): NetworkInformation | undefined {
  return typeof navigator !== 'undefined'
    ? (navigator as Navigator & { connection?: NetworkInformation }).connection
    : undefined;
}

function getNetworkState(): NetworkState {
  const isOnline = typeof navigator !== 'undefined' && navigator.onLine;
  const connection = getConnection();
  return {
    type: isOnline
      ? (connectionTypes[connection?.type ?? ''] ?? NetworkStateType.UNKNOWN)
      : NetworkStateType.NONE,
    isConnected: isOnline,
    isInternetReachable: isOnline,
    isConnectionExpensive: isOnline ? connection?.saveData : false,
  };
}

class ExpoNetworkModule extends NativeModule<NetworkEvents> {
  eventListener?: () => void;
  updateNetworkState() {
    const state = getNetworkState();
    this.emit(onNetworkStateEventName, state);
  }

  async getIpAddressAsync(): Promise<string> {
    const resp = await fetch('https://api.ipify.org?format=json');
    const data = await resp.json();
    return data.ip;
  }
  async getNetworkStateAsync(): Promise<NetworkState> {
    return getNetworkState();
  }
  async isAirplaneModeEnabledAsync(): Promise<boolean> {
    return false;
  }
  startObserving() {
    this.eventListener = () => this.updateNetworkState();
    window.addEventListener('online', this.eventListener);
    window.addEventListener('offline', this.eventListener);
    getConnection()?.addEventListener('change', this.eventListener);
  }
  stopObserving() {
    if (this.eventListener) {
      window.removeEventListener('online', this.eventListener);
      window.removeEventListener('offline', this.eventListener);
      getConnection()?.removeEventListener('change', this.eventListener);
    }
  }
}

export default registerWebModule(ExpoNetworkModule, 'ExpoNetwork');
