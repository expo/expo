---
'expo-modules-core': patch
---

[iOS] Speed up `NativeViewReference`, which the `@JS` members of Expo Modules API 2.0 views use to find their view, by caching the name of the `__nativeTag` property in each runtime.
