import { LegacyEventEmitter } from '../LegacyEventEmitter';

function createNativeModule() {
  return {
    startObserving: jest.fn(),
    stopObserving: jest.fn(),
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
}

it('keeps observing while a listener of another event is registered', () => {
  const nativeModule = createNativeModule();
  const emitter = new LegacyEventEmitter(nativeModule);
  const subscription = emitter.addListener('removedEvent', () => {});
  const listener = jest.fn();
  emitter.addListener('keptEvent', listener);

  emitter.removeAllListeners('removedEvent');
  subscription.remove();
  emitter.emit('keptEvent', 'payload');

  expect(nativeModule.stopObserving).not.toHaveBeenCalled();
  expect(listener).toHaveBeenCalledWith('payload');
  emitter.removeAllListeners('keptEvent');
  expect(nativeModule.stopObserving).toHaveBeenCalledTimes(1);
});

it('starts observing again for a listener added after removeAllListeners', () => {
  const nativeModule = createNativeModule();
  const emitter = new LegacyEventEmitter(nativeModule);
  const subscription = emitter.addListener('event', () => {});

  emitter.removeAllListeners('event');
  subscription.remove();
  emitter.addListener('event', () => {});

  expect(nativeModule.startObserving).toHaveBeenCalledTimes(2);
  expect(nativeModule.stopObserving).toHaveBeenCalledTimes(1);
  emitter.removeAllListeners('event');
});
