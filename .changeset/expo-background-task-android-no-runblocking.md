---
"expo-background-task": patch
---

[Android] Don't block the caller's thread when registering or unregistering a task. A cold headless start no longer waits on the WorkManager database on the main thread, which caused background ANRs on slow devices.
