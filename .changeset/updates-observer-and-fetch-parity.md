---
'expo-updates': patch
---

- [Android] Synchronize the updates event manager observer slot and only clear it when the caller matches the registered observer.
- [iOS] Read the currently launched update when `FetchUpdateProcedure` executes instead of when it is queued.
