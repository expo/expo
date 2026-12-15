---
"expo-image-picker": patch
---

[iOS] Fix a crash when the image picker opens a source that is not available, for example the camera on a simulator that has no camera. The promise now rejects with `ERR_SOURCE_TYPE_UNAVAILABLE`.
