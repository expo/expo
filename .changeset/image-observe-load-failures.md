---
'expo-image': patch
---

With the new `reportErrors` option, the Expo Observe integration reports image load failures as `image.error` errors with a code in `expo.error.code` and a sanitized URL. Cancelled loads are not reported. Add codes to `ignoredCodes` in the `expo-image` integration config to skip them. On Android, the oversized-image check uses the size of the source image instead of the downscaled size.
