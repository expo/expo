---
'expo-modules-jsi': patch
---

[iOS] Reduce the overhead of converting JavaScript strings to Swift strings when the engine stores ASCII-only text as UTF-16, such as the results of `repeat`, `padEnd` and `join` in Hermes. A 4 KB string argument of a `@JS` function is about 15 times faster.
