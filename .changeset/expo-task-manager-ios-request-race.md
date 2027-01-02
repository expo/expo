---
"expo-task-manager": patch
---

[iOS] Fix a crash when a background task finishes while the task execution request is still being evaluated on another thread (`-[NSRecursiveLock count]: unrecognized selector`).
