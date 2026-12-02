import { NativeModule, registerWebModule } from 'expo';

import type { NetworkEvents, NetworkState } from './Network.types';
import { NetworkStateType } from './Network.types';

const onNetworkStateEventName = 'onNetworkStateChanged';

// The Network Information API is not in the TypeScript DOM library.
type NetworkInformation = {
  saveData?: boolean;
};

function getConnection(): NetworkInformation | undefined {
  return typeof navigator !== 'undefined'
    ? (navigator as Navigator & { connection?: NetworkInformation }).connection
    : undefined;
}

function getNetworkState(): NetworkState {
  const isOnline = typeof navigator !== 'undefined' && navigator.onLine;
  return {
    type: isOnline ? NetworkStateType.UNKNOWN : NetworkStateType.NONE,
    isConnected: isOnline,
    isInternetReachable: isOnline,
    isConnectionExpensive: isOnline ? getConnection()?.saveData : false,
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
  }
  stopObserving() {
    if (this.eventListener) {
      window.removeEventListener('online', this.eventListener);
      window.removeEventListener('offline', this.eventListener);
    }
  }
}

export default registerWebModule(ExpoNetworkModule, 'ExpoNetwork');
