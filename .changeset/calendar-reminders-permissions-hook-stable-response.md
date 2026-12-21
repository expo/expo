---
'expo-calendar': patch
---

[Android] Make `useRemindersPermissions` return the same response and functions on every render, so an effect that depends on them no longer runs on each render.
