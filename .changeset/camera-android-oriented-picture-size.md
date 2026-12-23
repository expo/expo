---
"expo-camera": patch
---

[Android] The `width` and `height` of the saved picture from `takePictureAsync` are now in display orientation when `exif` or `skipProcessing` is `true`, matching iOS. Before, a portrait photo reported its unrotated size, such as 1280×960 in place of 960×1280. The saved pixels and EXIF data do not change.
