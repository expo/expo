---
'expo-modules-core': patch
---

[Android] Fix a crash when a native function returns a string that starts with `__expo_dynamic_extension__#`, for example text read from a file another app shared. The string now reaches JavaScript unchanged.
