---
'expo': patch
---

[iOS] The Expo SwiftPM plugin now applies the `autolinkWhen` condition and the `variants` of the `spmPackages` in a module's `spm.config.json`. With the `expo-image.disable-libdav1d` Podfile property set to `"true"`, the app no longer links `libdav1d`, as with CocoaPods.
