---
'expo-modules-core': patch
'expo-modules-jsi': patch
---

[iOS] Validate `this`, guard `setNativeStateIfAlive` / `trySetNativeStateIfAlive`, and use `trySetNativeState` when constructing `SharedObject` instances so non-object, frozen, and `Proxy` targets throw cleanly instead of crashing.
