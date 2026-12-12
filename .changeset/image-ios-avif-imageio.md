---
'expo-image': major
---

[iOS] `expo-image` no longer links `libdav1d`, `libavif`, and `SDWebImageAVIFCoder`, and decodes AVIF images with the system decoder. This makes an app about 0.6 MB smaller, and HDR AVIF images now render in HDR when `preferHighDynamicRange` is enabled. Before iOS 26.5, the system decoder does not keep the transparency of an animated AVIF image, and on iOS 16 and iOS 17 it does not render some cropped AVIF images. To decode AVIF images with `libdav1d` again, set `enableLibdav1d` to `true` in the `expo-image` config plugin, or set the `expo-image.enable-libdav1d` Podfile property to `"true"`, and build `expo-image` from source with CocoaPods. Prebuilt and SwiftPM builds of `expo-image` no longer include `libdav1d`. The `disableLibdav1d` option, the `expo-image.disable-libdav1d` Podfile property, and the `EXPO_IMAGE_DISABLE_LIBDAV1D` environment variable no longer have an effect.
