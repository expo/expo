---
'expo': patch
---

[iOS] The Expo SwiftPM plugin now reports the `expo-image.enable-libdav1d` Podfile property and the `EXPO_IMAGE_ENABLE_LIBDAV1D` environment variable as CocoaPods-only settings. The plugin no longer reads the `expo-image.disable-libdav1d` Podfile property or the `EXPO_IMAGE_DISABLE_LIBDAV1D` environment variable, because `expo-image` no longer links `libdav1d` under Swift Package Manager.
