---
'expo-sqlite': patch
---

Ship the sqlite-vec framework on iOS, so the `withSQLiteVecExtension` option bundles the extension when `expo-sqlite` builds from source and `bundledExtensions['sqlite-vec']` has a library path. Precompiled `expo-sqlite` builds do not include sqlite-vec yet.
