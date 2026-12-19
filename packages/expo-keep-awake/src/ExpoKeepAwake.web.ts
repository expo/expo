import { CodedError, Platform, type EventSubscription } from 'expo-modules-core';

import type { KeepAwakeListener } from './KeepAwake.types';
import { KeepAwakeEventState } from './KeepAwake.types';

const wakeLockMap: Record<string, WakeLockSentinel> = {};
const wakeLockRequests: Record<string, Promise<WakeLockSentinel>> = {};

type WakeLockSentinel = {
  onrelease: null | ((event: any) => void);
  released: boolean;
  type: 'screen';
  release?: Function;

  addEventListener?: (event: string, listener: (event: any) => void) => void;
  removeEventListener?: (event: string, listener: (event: any) => void) => void;
};

declare const navigator: {
  wakeLock: {
    request(type: 'screen'): Promise<WakeLockSentinel>;
  };
};

/** Wraps the webWakeLock API https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API */
export default {
  async isAvailableAsync() {
    if (Platform.isDOMAvailable) {
      return 'wakeLock' in navigator;
    }
    return false;
  },
  async activate(tag: string) {
    if (!Platform.isDOMAvailable) {
      return;
    }
    const request = navigator.wakeLock.request('screen');
    wakeLockRequests[tag] = request;
    let wakeLock: WakeLockSentinel;
    try {
      wakeLock = await request;
    } catch (error) {
      if (wakeLockRequests[tag] === request) {
        delete wakeLockRequests[tag];
      }
      throw error;
    }
    // `deactivate` or a newer `activate` with this tag may have run while the request was pending.
    const isRequestCurrent = wakeLockRequests[tag] === request;
    if (isRequestCurrent) {
      delete wakeLockRequests[tag];
    }
    if (!isRequestCurrent || (wakeLockMap[tag] && !wakeLockMap[tag].released)) {
      wakeLock.release?.();
      return;
    }
    wakeLockMap[tag] = wakeLock;
  },
  async deactivate(tag: string) {
    if (!Platform.isDOMAvailable) {
      return;
    }
    const isRequestPending = tag in wakeLockRequests;
    delete wakeLockRequests[tag];
    if (wakeLockMap[tag]) {
      wakeLockMap[tag].release?.();
      delete wakeLockMap[tag];
    } else if (!isRequestPending) {
      throw new CodedError(
        'ERR_KEEP_AWAKE_TAG_INVALID',
        `The wake lock with tag ${tag} has not activated yet`
      );
    }
  },
  addListenerForTag(tag: string, listener: KeepAwakeListener): EventSubscription {
    const eventListener = () => {
      listener({ state: KeepAwakeEventState.RELEASE });
    };
    const sentinel = wakeLockMap[tag];
    if (sentinel) {
      if ('addEventListener' in sentinel) {
        sentinel.addEventListener?.('release', eventListener);
      } else {
        sentinel.onrelease = eventListener;
      }
    }
    return {
      remove: () => {
        const sentinel = wakeLockMap[tag];
        if (sentinel) {
          if (sentinel.removeEventListener) {
            sentinel.removeEventListener('release', eventListener);
          } else {
            sentinel.onrelease = null;
          }
        }
      },
    };
  },
};
