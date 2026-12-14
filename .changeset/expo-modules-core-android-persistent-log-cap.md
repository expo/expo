---
'expo-modules-core': patch
---

[Android] Cap the size of a single `PersistentFileLog` entry and clear the log file when it grows too large, instead of reading it whole.
