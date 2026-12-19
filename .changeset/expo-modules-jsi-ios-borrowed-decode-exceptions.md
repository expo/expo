---
'expo-modules-jsi': patch
---

[iOS] Catch C++ JSI exceptions in borrowed property, array, dictionary, and tuple decoding so throwing getters and `Proxy` traps propagate as `JavaScriptError`, and use `trySetNativeState` in `setNativeStateIfAlive`.
