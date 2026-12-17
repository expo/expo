---
'expo-sqlite': patch
---

Fix `execAsync()` and `execSync()` errors on Android and iOS leaving out the SQLite result code. The message now starts with `Error code <code>: `, as it does for prepared statements.
