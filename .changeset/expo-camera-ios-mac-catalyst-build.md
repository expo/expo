---
'expo-camera': patch
---

[iOS] Fix the build for Mac Catalyst. On Mac Catalyst, `CameraView.launchScanner()` rejects because the system data scanner is not available there.
