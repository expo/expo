---
'expo-modules-core': patch
---

[iOS] Speed up `AppContext.from(runtime:)` by caching the native state of `global.expo` in each runtime.
