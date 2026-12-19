---
'expo-screen-orientation': patch
---

[Web] Fix `getOrientationLockAsync` returning the previous lock after `unlockAsync`. It now returns `OrientationLock.DEFAULT`.
