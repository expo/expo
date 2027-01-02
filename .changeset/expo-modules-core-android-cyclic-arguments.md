---
'expo-modules-core': patch
---

[Android] Fix a crash when a cyclic object is passed to a native function. It now throws a JavaScript error instead of aborting the process.
