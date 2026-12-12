---
'expo-modules-autolinking': patch
---

Fix `@ExpoModule`, `@SharedObject` and `@ExpoView` classes that were not linked on Apple platforms when the project is in `/tmp` or `/var` on macOS.
