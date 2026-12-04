---
'expo': patch
---

[iOS] Stop the SwiftPM sync when `expo.sqlite.useSQLCipher` or `expo.sqlite.customBuildFlags` is set, because Swift Package Manager cannot build expo-sqlite with them. Warn when `expo.sqlite.enableFTS` is "false" or `expo.sqlite.withSQLiteVecExtension` is "true", because Swift Package Manager ignores them.
