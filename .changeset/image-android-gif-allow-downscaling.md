---
'expo-image': patch
---

[Android] Decode GIFs at their own size when `allowDownscaling` is `false`. Before, GIFs were still downscaled to the size of the view.
