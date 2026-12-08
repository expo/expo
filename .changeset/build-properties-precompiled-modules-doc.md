---
'expo-build-properties': patch
---

[iOS] Fix the `usePrecompiledModules` description. The option writes the `EXPO_USE_PRECOMPILED_MODULES` key to `Podfile.properties.json`. It does not set the environment variable.
