---
'expo-sqlite': patch
---

Fix a statement running twice when its result has no rows and is iterated or read with `getFirstAsync()` / `getFirstSync()`. This affected `db.getFirstAsync()`, `db.getEachAsync()` and their sync variants, so a write statement read this way was applied twice.
