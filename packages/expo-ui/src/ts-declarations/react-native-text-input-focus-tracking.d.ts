// Temporary stand-in for the extended hook proposed in https://github.com/react/react-native/pull/60908,
// which React Native 0.89 does not ship.
import type { HostInstance } from 'react-native';

declare module 'react-native/unstable-internals-do-not-use' {
  export type TextInputFocusTracking = Readonly<{
    setIsFocused: (node: HostInstance | null, isFocused: boolean) => void;
    register: (node: HostInstance) => void;
    unregister: (node: HostInstance) => void;
  }>;

  export function unstable_useTextInputFocusTracking(options?: {
    onFocus?: (node: HostInstance) => void;
    onBlur?: (node: HostInstance) => void;
  }): TextInputFocusTracking;
}
