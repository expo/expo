---
'expo-camera': minor
---

[web] `takePictureAsync({ imageType: 'jpg' })` now takes the picture with `ImageCapture.takePhoto()` in browsers that support it when the camera offers a photo larger than the video frame, so the picture has the photo resolution of the camera instead of the size of the video frame. A photo with another aspect ratio than the video is replaced by the video frame. Other captures, and browsers without `ImageCapture`, still capture the video frame on a canvas.
