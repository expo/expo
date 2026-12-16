---
'create-expo-module': patch
---

Support Expo Modules API 2.0 modules in `add-platform-support`. The new native code uses the Expo Modules API version of the existing native code, and `--modules-api` selects another version. A module without native code gets the Expo Modules API 2.0 by default, or the Module DSL when the template or the Expo SDK of the project doesn't support it. The new platform uses the Module DSL when the Expo Modules API 2.0 doesn't support a feature of the module on it yet.
