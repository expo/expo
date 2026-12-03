---
'expo-image': patch
---

[Android] Stop loading the image again on each update of the view when `allowDownscaling` and `decodeFormat` keep their values. A Reanimated layout transition no longer decodes the image on every frame.
