---
'expo-modules-core': patch
'expo': patch
'expo-image': patch
'expo-asset': patch
---

[Android] Report the redirects that `expo/fetch`, `expo-image` and `expo-asset` requests follow to React Native's core network reporter, so they show in the React Native DevTools Network panel. Add `OkHttpClient.Builder.addExpoNetworkReporter()`, which adds `ExpoNetworkReporter` to a client along with its redirect reporting.
