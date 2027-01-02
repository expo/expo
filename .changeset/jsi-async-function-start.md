---
"expo-modules-jsi": patch
---

[iOS] Start async functions during the call instead of after the current JavaScript work. Functions on the main actor, such as `Haptics.impactAsync`, no longer wait for a busy JavaScript thread.
