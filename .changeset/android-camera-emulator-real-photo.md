---
'expo-camera': patch
---

[Android] Fix `takePictureAsync()` returning a black placeholder image with a date stamp on an Android emulator that has a camera. `takePictureAsync()` now uses the emulator camera. It returns the placeholder image only when the emulator has no camera.
