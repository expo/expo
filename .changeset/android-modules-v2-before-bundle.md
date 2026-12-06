---
'expo-modules-core': patch
'expo': patch
---

[Android] Install Expo Modules v2 before the JavaScript bundle runs, so code at module scope can use v2 modules. This happens when the app does not pass its own `bindingsInstaller` to `ExpoReactHostFactory.getDefaultReactHost`.
