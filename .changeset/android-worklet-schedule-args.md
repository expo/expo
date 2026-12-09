---
'expo-modules-core': patch
---

[Android] Fix a crash when a worklet was scheduled with arguments (`Worklet.schedule(runtime, ...arguments)`). A worklet call when its worklet runtime is gone now logs a warning instead of a crash.
