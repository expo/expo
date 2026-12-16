---
'expo-modules-jsi': patch
---

[iOS] Reduce the overhead of converting JavaScript strings with non-ASCII characters to Swift strings. On iOS 26 and later, a 4 KB string argument of a `@JS` function with Polish or CJK text is about 6 times faster, and with emoji about 3.5 times faster. On earlier iOS versions, these strings are about 1.5 times faster.
