---
'expo-modules-core': patch
---

[iOS] In a worklet runtime, `Object.keys()` of `expo.modules` and of a package in `expo.packages` now lists only the modules with the `.availableInWorklets` option, so a spread of these objects doesn't log a warning for each other module.
