---
'expo-modules-core': minor
---

[iOS] `expo.NativeModule` now extends `expo.SharedObject`, so the prototype chain of a native module object is `NativeModule`, `SharedObject`, `EventEmitter`. `release()` does nothing on a native module object.
