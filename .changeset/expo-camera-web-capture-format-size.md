---
'expo-camera': patch
---

[web] `takePictureAsync` reports `format: 'png'` when no `imageType` is passed (it said `'jpg'` for a PNG picture), and `width` and `height` of the encoded image, with `scale` applied in whole pixels.
