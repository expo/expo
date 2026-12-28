---
'expo-crypto': patch
---

Fix the Jest mock of `randomUUID()` returning `undefined`. It now returns a new v4 UUID on each call.
