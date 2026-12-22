---
"expo-sensors": patch
---

[iOS] Fix `DeviceMotion` reporting `interval` in seconds instead of milliseconds. If your app converts this value on iOS, remove the conversion.
