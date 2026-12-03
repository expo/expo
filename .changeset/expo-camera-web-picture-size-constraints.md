---
'expo-camera': patch
---

[web] Pass `pictureSize` (defaulting to `1920x1080` ideal) to `getUserMedia`, keep it when camera settings such as zoom or torch change (Firefox fell back to 640x480), report the size of the captured frame, and fix the inverted `hasValidConstraints` check in `getIdealConstraints`.
