---
'expo-modules-autolinking': patch
---

Fix `@ExpoModule` modules that were not linked on iOS when the project is in `/tmp` or `/var` on macOS.
