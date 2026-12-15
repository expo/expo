import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';
import { WorkletsTester } from 'worklets-tester';

import type { JasmineInterface } from '../types';

export const name = 'Worklets';

export function test({ describe, expect, it, xit, beforeAll }: JasmineInterface) {
  // Android doesn't support these cases yet. Its UI runtime has no members of the core module,
  // `__resolveInWorklet` makes a new JS object on each call, and `expo-modules-core` doesn't register the
  // serializer of shared objects. The `ObservableState` of `@expo/ui` gets `value` and `get` from JS there.
  const itIos = Platform.OS === 'ios' ? it : xit;

  describe('UI runtime', () => {
    beforeAll(() => {
      WorkletsTester.installUIRuntime();
    });

    it('runs scheduled work on the main thread', async () => {
      expect(await WorkletsTester.isUIRuntimeWorkOnMainThread()).toBe(true);
    });

    itIos('has the macro members of the core module', async () => {
      expect(await WorkletsTester.evaluateOnUIRuntime('typeof expo.installOnUIRuntime')).toBe(
        'function'
      );
    });

    itIos('resolves a shared object to the same JS object each time', async () => {
      const counter = WorkletsTester.createCounter();
      const id = counter.__expo_shared_object_id__;
      const isSame = await WorkletsTester.evaluateOnUIRuntime(
        `String(expo.SharedObject.__resolveInWorklet(${id}) === expo.SharedObject.__resolveInWorklet(${id}))`
      );
      expect(isSame).toBe('true');
    });

    itIos('passes a shared object from a worklet back to the React Native runtime', async () => {
      const counter = WorkletsTester.createCounter();
      expect(await WorkletsTester.passThroughUIRuntime(counter)).toBe(counter);
    });

    it('passes the arguments to worklets that are scheduled one after another', async () => {
      const results = await Promise.all([
        WorkletsTester.getArgumentsOfScheduledWorklet(),
        WorkletsTester.getArgumentsOfScheduledWorklet(),
      ]);
      expect(results).toEqual([
        [2026, 'worklet', true],
        [2026, 'worklet', true],
      ]);
    });

    itIos('passes a captured shared object to a worklet', () => {
      const counter = WorkletsTester.createCounter();
      WorkletsTester.executeWorklet(() => {
        'worklet';
        counter.increment();
      });
      expect(counter.value).toBe(1);
    });

    itIos('sets the value of an observable state of Expo UI in a worklet', async () => {
      const ExpoUI = requireNativeModule('ExpoUI');
      const state = new ExpoUI.ObservableState({ value: 1 });
      WorkletsTester.executeWorklet(() => {
        'worklet';
        state.value = state.get() + 1;
      });
      // The observable state sets its value on the main thread. Work on the UI runtime runs after it.
      await WorkletsTester.isUIRuntimeWorkOnMainThread();
      expect(state.value).toBe(2);
    });
  });
}
