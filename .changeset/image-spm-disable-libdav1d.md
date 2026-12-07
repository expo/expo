---
'expo-image': patch
---

[iOS] Respect the `expo-image.disable-libdav1d` Podfile property when the app builds with the Expo SwiftPM plugin. The app then links `libavif` without the `libdav1d` decoder.
