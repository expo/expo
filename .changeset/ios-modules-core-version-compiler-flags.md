---
'expo-modules-core': patch
---

[iOS] Build fewer Clang modules when Xcode uses explicit modules. The `EXPO_MODULES_CORE_VERSION` define now goes only to the C-family sources of `ExpoModulesCore`, so its Swift compile reuses the Clang modules that other targets already built.
