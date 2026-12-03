---
'expo-image': patch
---

[Android] Use one memory cache entry for all views that show the same source with `allowDownscaling` set to `false`. With the `memory` or `memory-disk` cache policy, a second view of the image at another size now shows it from the memory cache instead of decoding it again.
