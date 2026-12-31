---
'expo-image': patch
---

Stop restarting the image load on iOS when React Native updates the view but no image prop changed, for example on each frame of a `LayoutAnimation`.
