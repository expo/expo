import invariant from 'invariant';
import { NativeEventEmitter, Platform } from 'react-native';

import type { EventSubscription } from './EventEmitter';

const nativeEmitterSubscriptionKey = '@@nativeEmitterSubscription@@' as const;
const eventNameKey = '@@eventName@@' as const;

type SubscriptionState = {
  // NOTE(@kitten): Since this is legacy/deprecated, we don't need to be exact about types here
  [Key in typeof nativeEmitterSubscriptionKey]?: {
    remove?(): void;
  };
} & {
  [Key in typeof eventNameKey]?: string;
} & EventSubscription;

type NativeModule = {
  __expo_module_name__?: string;
  startObserving?: () => void;
  stopObserving?: () => void;

  // Erase these types as they would conflict with the new NativeModule type.
  // This EventEmitter is deprecated anyway.
  addListener?: any;
  removeListeners?: any;
};

/**
 * @deprecated Deprecated in favor of `EventEmitter`.
 */
export class LegacyEventEmitter {
  _listenerCount = 0;

  _subscriptions = new Map<string, Set<EventSubscription>>();

  // @ts-expect-error
  _nativeModule: NativeModule;

  // @ts-expect-error
  _eventEmitter: NativeEventEmitter;

  constructor(nativeModule: NativeModule) {
    // If the native module is a new module, just return it back as it's already an event emitter.
    // This is for backwards compatibility until we stop using this legacy class in other packages.
    if (nativeModule.__expo_module_name__) {
      // @ts-expect-error
      return nativeModule;
    }
    this._nativeModule = nativeModule;
    this._eventEmitter = new NativeEventEmitter(nativeModule as any);
  }

  addListener<T>(eventName: string, listener: (event: T) => void): EventSubscription {
    if (!this._listenerCount && Platform.OS !== 'ios' && this._nativeModule.startObserving) {
      this._nativeModule.startObserving();
    }

    this._listenerCount++;
    // The cast keeps this compiling under both the legacy and the strict
    // react-native API: the strict EventEmitter wants `(...args: readonly
    // Object[]) => unknown` listeners. This EventEmitter is deprecated anyway.
    const nativeEmitterSubscription = this._eventEmitter.addListener(
      eventName,
      listener as (...args: any[]) => any
    );
    const subscription: SubscriptionState = {
      [nativeEmitterSubscriptionKey]: nativeEmitterSubscription,
      [eventNameKey]: eventName,
      remove: () => {
        this.removeSubscription(subscription);
      },
    };
    let subscriptions = this._subscriptions.get(eventName);
    if (!subscriptions) {
      subscriptions = new Set();
      this._subscriptions.set(eventName, subscriptions);
    }
    subscriptions.add(subscription);
    return subscription;
  }

  removeAllListeners(eventName: string): void {
    // Remove the subscriptions one by one, so that a later `remove()` call on one of them is a no-op.
    for (const subscription of [...(this._subscriptions.get(eventName) ?? [])]) {
      this.removeSubscription(subscription);
    }
    this._eventEmitter.removeAllListeners(eventName);
  }

  removeSubscription(subscription: EventSubscription): void {
    const state = subscription as SubscriptionState;
    const nativeEmitterSubscription = state[nativeEmitterSubscriptionKey];
    if (!nativeEmitterSubscription) {
      return;
    }

    if ('remove' in nativeEmitterSubscription) {
      nativeEmitterSubscription.remove?.();
    }
    this._listenerCount--;
    invariant(
      this._listenerCount >= 0,
      `EventEmitter must have a non-negative number of listeners`
    );

    const eventName = state[eventNameKey]!;
    const subscriptions = this._subscriptions.get(eventName);
    subscriptions?.delete(subscription);
    if (!subscriptions?.size) {
      this._subscriptions.delete(eventName);
    }

    // Ensure that the emitter's internal state remains correct even if `removeSubscription` is
    // called again with the same subscription
    delete state[nativeEmitterSubscriptionKey];

    // Release closed-over references to the emitter
    subscription.remove = () => {};

    if (!this._listenerCount && Platform.OS !== 'ios' && this._nativeModule.stopObserving) {
      this._nativeModule.stopObserving();
    }
  }

  emit(eventName: string, ...params: any[]): void {
    this._eventEmitter.emit(eventName, ...params);
  }
}
