---
'expo-image-manipulator': patch
---

[iOS] Run image manipulations at the user-initiated priority instead of the background priority, so iOS does not delay them for seconds while the device is busy, for example while the camera runs.
