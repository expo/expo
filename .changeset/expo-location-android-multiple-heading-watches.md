---
'expo-location': patch
---

[Android] Fix heading watches that stopped each other. `getHeadingAsync` or a second `watchHeadingAsync` call no longer stops a heading watch that is running, and each watch uses its own `headingFilter`.
