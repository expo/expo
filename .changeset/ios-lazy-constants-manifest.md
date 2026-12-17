---
'expo-modules-core': patch
'expo-constants': patch
'expo-observe': patch
'expo-insights': patch
'expo-task-manager': patch
---

[iOS] Avoid synchronous main-thread `UIFont` enumeration and repeated `app.config` reads during app startup by caching manifest, device name, session ID, and system font lookups in `ConstantsProvider`, reading only the manifest in `expo-observe` and `expo-insights`, and evaluating `Constants.systemFonts` lazily on first access.
