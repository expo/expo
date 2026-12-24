---
'expo-updates': patch
---

[Android] Stop shipping `libc++_shared.so` and `libfbjni.so` in the published AAR. Only the instrumentation test APK keeps one copy of each.
