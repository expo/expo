---
'expo-modules-jsi': patch
'expo-modules-core': patch
'expo-brownfield': patch
'expo-camera': patch
'expo-contacts': patch
'expo-dev-launcher': patch
'expo-dev-menu': patch
'expo-dev-menu-interface': patch
'expo-eas-client': patch
'expo-file-system': patch
'expo-font': patch
'expo-image': patch
'expo-image-manipulator': patch
'expo-live-photo': patch
'expo-location': patch
'expo-manifests': patch
'expo-maps': patch
'expo-media-library': patch
'expo-media-session': patch
'expo-print': patch
'expo-structured-headers': patch
'expo-updates-interface': patch
'expo-video': patch
---

[iOS] Catch C++ JSI exceptions in borrowed property, array, dictionary, tuple, and `forEachProperty` decoding so throwing getters and `Proxy` traps propagate as `JavaScriptError`.
