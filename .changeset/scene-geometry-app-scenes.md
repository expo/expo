---
'expo-modules-core': patch
---

[iOS] Fix `SceneGeometry` picking an external display's scene, which has no windows, so `keyWindow()` returned `nil` on some launches. For example, `preventScreenCaptureAsync()` from `expo-screen-capture` rejected with `NoKeyWindowException` while the device mirrored to a screen.
