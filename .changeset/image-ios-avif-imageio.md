---
'expo-image': minor
---

[iOS] Decode AVIF images with the system decoder when the app does not link `libdav1d`, and stop linking `libdav1d`, `libavif` and `SDWebImageAVIFCoder` by default in source builds. This makes an app about 0.6 MB smaller. An animated AVIF image now plays as many times as its file specifies. To keep `libdav1d`, set `disableLibdav1d` to `false` in the `expo-image` config plugin, or set the `expo-image.disable-libdav1d` Podfile property to `"false"`.
