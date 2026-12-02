---
'expo-modules-core': minor
---

[iOS] `expo.NativeModule` now extends `expo.SharedObject`, so the prototype chain of a native module object is `NativeModule`, `SharedObject`, `EventEmitter`. `release()` does nothing on a native module object. A native module object passed as a view prop now becomes `0`, and `JSON.stringify` of a native module object uses the `toJSON` of shared objects. Android and the TypeScript types keep `NativeModule` as a subclass of `EventEmitter`.
