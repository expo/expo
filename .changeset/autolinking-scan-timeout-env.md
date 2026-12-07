---
'expo-modules-autolinking': patch
---

[iOS] Let the `@ExpoModule` scan time limit be raised with the `EXPO_MODULE_SCAN_TIMEOUT_MS` environment variable. The default stays 5000 ms. Slow or busy build machines could fail the "[Expo] Configure project" phase.
