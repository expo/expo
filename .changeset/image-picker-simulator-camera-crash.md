---
"expo-image-picker": patch
---

[iOS] Fix a crash when `launchCameraAsync` runs on a simulator that has no camera. The promise now rejects with `ERR_CAMERA_UNAVAILABLE_ON_SIMULATOR`.
