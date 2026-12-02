---
'expo-camera': patch
---

[web] Return a `blob:` object URL via `canvas.toBlob()` without base64 encoding when `takePictureAsync({ base64: false })` is passed.
