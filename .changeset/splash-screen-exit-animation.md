---
'expo-splash-screen': minor
---

[Android] Add the `android.exitAnimation` config plugin option. `'system'` lets the system hide the splash screen with its own exit animation. `'system-on-android-12-13'` does so on Android 12 and 13 only, to avoid the `SurfaceControl.checkNotReleased` crash on these versions. The default is `'custom'`.
