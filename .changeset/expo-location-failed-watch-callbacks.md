---
'expo-location': patch
---

Remove the callbacks of `watchPositionAsync`, `watchHeadingAsync` and `watchMotionActivityAsync` when the watch fails to start, for example without permissions.
