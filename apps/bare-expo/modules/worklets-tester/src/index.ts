import { installOnUIRuntime } from 'expo';
import {
  createSerializable,
  getUIRuntimeHolder,
  scheduleOnRN,
  scheduleOnUI,
} from 'react-native-worklets';

import WorkletsTesterModule from './WorkletsTesterModule';

export const WorkletsTester = {
  scheduleWorklet: (worklet: () => void) => {
    WorkletsTesterModule?.scheduleWorklet?.(createSerializable(worklet));
  },

  executeWorklet: (worklet: () => void) => {
    WorkletsTesterModule?.executeWorklet?.(createSerializable(worklet));
  },

  executeWorkletWithArgs: (worklet: (num: number, str: string, bool: boolean) => void) => {
    WorkletsTesterModule?.executeWorkletWithArgs?.(createSerializable(worklet));
  },

  scheduleWorkletWithArgs: (worklet: (num: number, str: string, bool: boolean) => void) => {
    WorkletsTesterModule?.scheduleWorkletWithArgs?.(createSerializable(worklet));
  },

  installUIRuntime() {
    installOnUIRuntime(getUIRuntimeHolder());
  },

  isUIRuntimeWorkOnMainThread(): Promise<boolean> {
    return WorkletsTesterModule!.isUIRuntimeWorkOnMainThread();
  },

  evaluateOnUIRuntime(source: string): Promise<string> {
    return WorkletsTesterModule!.evaluateOnUIRuntime(source);
  },

  /**
   * Passes the value to a worklet on the UI runtime, which passes it back to the React Native runtime.
   */
  passThroughUIRuntime<T>(value: T): Promise<T> {
    return new Promise((resolve) => {
      scheduleOnUI(() => {
        'worklet';
        scheduleOnRN(resolve, value);
      });
    });
  },

  /**
   * Schedules a new worklet with the arguments of `scheduleWorkletWithArgs`. Resolves with the arguments that the
   * worklet gets on the UI runtime.
   */
  getArgumentsOfScheduledWorklet(): Promise<[number, string, boolean]> {
    return new Promise((resolve) => {
      WorkletsTester.scheduleWorkletWithArgs((num, str, bool) => {
        'worklet';
        scheduleOnRN(resolve, [num, str, bool]);
      });
    });
  },

  createCounter() {
    return new WorkletsTesterModule!.WorkletsTesterCounter(0);
  },

  isAvailable() {
    return WorkletsTesterModule != null;
  },
};
