---
'expo-media-library': patch
---

[Android] `Asset.getWidth()` and `Asset.getHeight()` return `0` when the media store does not know the asset size, as on iOS. Before, they rejected the promise.
