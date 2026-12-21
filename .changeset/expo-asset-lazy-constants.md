---
'expo-asset': patch
---

Read `expo-constants` on first use instead of at import, so apps that only load embedded assets don't create the `ExponentConstants` native module during startup.
