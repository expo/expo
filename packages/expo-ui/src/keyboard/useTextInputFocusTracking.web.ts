import type { TextInputFocusTracking } from 'react-native/unstable-internals-do-not-use';

// React Native for web has no text input focus tracking: the browser owns focus. This file
// is also what keeps `react-native/unstable-internals-do-not-use` out of the web bundle.
// `@expo/ui/swift-ui` and `@expo/ui/jetpack-compose` have no web entry point, so a
// cross-platform file importing either one puts this module in the web graph, and
// without this variant the whole bundle fails to resolve rather than reaching the
// `UnavailabilityError` those entry points already throw on web.
const focusTracking: TextInputFocusTracking = {
  setIsFocused: () => {},
  register: () => {},
  unregister: () => {},
};

export function useTextInputFocusTracking(): TextInputFocusTracking {
  return focusTracking;
}
