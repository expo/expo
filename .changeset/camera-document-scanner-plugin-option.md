---
"expo-camera": patch
---

[Android] Add a `documentScannerEnabled` option to the config plugin. When it is `false`, the plugin sets `expo.camera.document-scanner-enabled=false` in **android/gradle.properties**, and the app does not include the ML Kit document scanner. The option takes effect only when `expo-camera` builds from source.
