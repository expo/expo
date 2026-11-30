---
'expo-modules-autolinking': minor
---

[Android] Compile the app and its Android libraries against API level 37.1 when they use the default compile SDK 37. Jetpack Compose 1.13 requires 37.1. Set `android.compileSdkMinorVersion` in **gradle.properties** to use another minor level, or set it to `0` to turn this off.
