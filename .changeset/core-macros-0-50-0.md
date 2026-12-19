---
'expo-modules-core': patch
---

[iOS] Update `expo-modules-macros` to 0.50.0. `@ExpoView` adds `isolated deinit {}` to a UIKit view that has no `deinit`, so the module interface of a `public` view stays valid in library-evolution builds, such as the precompiled XCFrameworks.
