---
'expo': patch
---

[iOS] Build the Worklets adapter under Swift Package Manager again: read its folder from the new `expo-modules-core` layout and pass its `-D` compiler flags as defines. Generated packages now compile C++ with `DEBUG` in Debug and `NDEBUG` in Release, as React Native does, so Release builds link against React Native's prebuilt frameworks.
