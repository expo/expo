---
'expo': patch
---

[iOS] Stop the SwiftPM sync when `expo.sqlite.useSQLCipher` is "true" but expo-sqlite would build with plain SQLite. Warn when `expo.sqlite.withSQLiteVecExtension` is "true", because Swift Package Manager does not link the sqlite-vec extension.
