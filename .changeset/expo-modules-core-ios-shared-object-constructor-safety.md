---
'expo-modules-core': patch
---

[iOS] Validate `this` and use `trySetNativeState` when constructing `SharedObject` instances so non-object, frozen, and `Proxy` targets throw cleanly instead of crashing.
