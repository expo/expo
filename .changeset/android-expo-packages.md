---
'expo-modules-core': patch
'expo-modules-autolinking': patch
'expo': patch
---

[Android] Add `expo.packages`, which has the Expo Modules API 2.0 modules of each npm package, for example `expo.packages['expo-font'].ExpoFontLoader`. Local and inline modules are in the `$local` package. `requireNative(packageName)` and `requireOptionalNative(packageName)` now work on Android.
