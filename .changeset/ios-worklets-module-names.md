---
'expo-modules-core': patch
---

[iOS] In a worklet runtime, `Object.keys(expo.modules)` now lists only the modules with the `.availableInWorklets` option, so a spread of `expo.modules` doesn't log a warning for each other module.
