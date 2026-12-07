---
'expo-modules-core': patch
'expo-observe': patch
'expo-dev-launcher': patch
---

[iOS] Build fewer Clang modules when Xcode uses explicit modules. The version defines of `ExpoModulesCore`, `ExpoObserve`, and `expo-dev-launcher` now go only to their C-family sources, so their Swift compiles reuse the Clang modules that other targets already built.
