---
"expo-gl": patch
---

[Android] Fix a memory leak where every `GLContext` stayed in memory after its `GLView` was unmounted or the context was destroyed.
