// Temporary stand-in for the hook proposed in https://github.com/react/react-native/pull/60908,
// which React Native 0.89 does not ship.
jest.mock('./src/keyboard/useTextInputFocusTracking', () => {
  const focusTracking = { setIsFocused() {}, register() {}, unregister() {} };
  return { useTextInputFocusTracking: () => focusTracking };
});
