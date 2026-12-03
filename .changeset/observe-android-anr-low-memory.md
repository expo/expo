---
'expo-observe': minor
---

[Android] Report ANRs and foreground low-memory kills on Android 11 and later as `native.exception` events. Log background low-memory kills as `native.low_memory_kill` warnings. Add `expo.crash.is_foreground` to `native.exception` events.
