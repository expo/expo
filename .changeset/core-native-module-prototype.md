---
'expo-modules-core': patch
---

[iOS] Create module objects about 11 times faster. A module object now gets the cached prototype of `expo.NativeModule` without a call to its empty JavaScript constructor.
