---
"expo-modules-autolinking": patch
---

[Android] Keep CMake's default object path shortening on Windows unless a project explicitly sets `expo.android.cmakeObjectPathMax`, avoiding long-path failures with older Ninja versions.
Windows projects that already support long paths can set `expo.android.cmakeObjectPathMax=1024` to keep the previous behavior.
