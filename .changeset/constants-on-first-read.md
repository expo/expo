---
'expo-constants': patch
---

Read each native constant on its first access, instead of all of them when the app imports `expo-constants`. On iOS, the native module now uses Expo Modules API 2.0 and computes each constant on its first read, so expensive constants such as `systemFonts` are no longer computed during app startup when the app doesn't use them.
