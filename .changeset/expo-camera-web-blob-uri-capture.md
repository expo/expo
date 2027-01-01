---
'expo-camera': minor
---

[web] `takePictureAsync({ base64: false })` now returns a `blob:` object URL in `uri` instead of a `data:` URI and omits `base64`. The picture is encoded with `canvas.toBlob()`. The URL is valid only in the current document; revoke it with `URL.revokeObjectURL` when it is no longer needed.
