---
'expo-camera': patch
---

[web] `takePictureAsync` reports `format: 'png'` when no `imageType` is passed (it said `'jpg'` for a PNG picture), and `width` and `height` with `scale` applied.
