---
'expo-modules-core': minor
---

[iOS] `expo.NativeModule` now extends `expo.SharedObject`, so the prototype chain of a native module object is `NativeModule`, `SharedObject`, `EventEmitter`. `release()` does nothing on a native module object. A native module object passed as a prop to a view of Expo Modules v1 now becomes `0`. `JSON.stringify` of a native module object uses the `toJSON` of shared objects. `Object.prototype.toString` of a native module object returns `[object NativeModule]` instead of `[object Object]`, and `for...in` on a native module object also lists `release` and `toJSON`. Android and the TypeScript types keep `NativeModule` as a subclass of `EventEmitter`.
