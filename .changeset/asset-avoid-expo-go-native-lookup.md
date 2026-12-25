---
'expo-asset': patch
'jest-expo': patch
---

Check `globalThis.expo?.modules?.ExpoGo` directly instead of calling `requireNativeModule('ExpoGo')` in `expo-asset`'s `PlatformUtils`, avoiding the `NativeModulesProxy` fallback and exception overhead at startup outside Expo Go. Mirror `globalThis.expo.modules.ExpoGo` in `jest-expo`'s setup to match the existing `ExpoGo` mock.
