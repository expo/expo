/**
 * A stand-in for React Native's `TextInputState`, reached through the
 * `unstable_useTextInputFocusTracking` hook proposed in react/react-native#60908.
 * `focusTextInput` and `blurTextInput` keep React Native's guards and call the
 * tracking component's `onFocus` or `onBlur` in place of a native view command.
 */
import { useMemo } from 'react';

/** Stands in for a native host component. */
type Instance = object;

type FocusHandlers = {
  onFocus?: (instance: Instance) => void;
  onBlur?: (instance: Instance) => void;
};

let focusedInput: Instance | null = null;
const inputs = new Map<Instance, FocusHandlers>();

export function useTextInputFocusTracking(handlers: FocusHandlers = {}) {
  return useMemo(
    () => ({
      setIsFocused: (instance: Instance | null, isFocused: boolean) => {
        if (instance == null) {
          return;
        }
        inputs.set(instance, handlers);
        if (isFocused) {
          focusedInput = instance;
        } else if (focusedInput === instance) {
          focusedInput = null;
        }
      },
      register: (instance: Instance) => {
        inputs.set(instance, handlers);
      },
      unregister: (instance: Instance) => {
        inputs.delete(instance);
      },
    }),
    [handlers]
  );
}

export const TextInputState = {
  currentlyFocusedInput: () => focusedInput,
  isTextInput: (instance: Instance) => inputs.has(instance),
  focusTextInput: (instance: Instance) => {
    if (focusedInput !== instance) {
      focusedInput = instance;
      inputs.get(instance)?.onFocus?.(instance);
    }
  },
  blurTextInput: (instance: Instance) => {
    if (focusedInput === instance) {
      focusedInput = null;
      inputs.get(instance)?.onBlur?.(instance);
    }
  },
};

export function resetFakeTextInputState() {
  focusedInput = null;
  inputs.clear();
}
