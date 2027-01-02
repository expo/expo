---
"expo-image": patch
---

[iOS] Remove the redundant clipping mask that Fabric adds to the image view when it has no rounded corners. The mask caused an extra offscreen render pass per image and dropped frames in dense lists.
