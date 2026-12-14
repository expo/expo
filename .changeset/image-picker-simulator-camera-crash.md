---
"expo-image-picker": patch
---

[iOS] Fix a crash when `launchCameraAsync` runs and the camera is not available, for example on a simulator that has no camera. The promise now rejects with `ERR_CAMERA_UNAVAILABLE`.
