---
'expo-updates': patch
---

[Android] Fix `clearLogEntriesAsync` resolving early and throwing on a background thread, throw `JSONException` instead of `Error` for unknown update directives, fix `UpdatesDatabase.getInstance` double-checked locking, guard `parseContentDispositionNameParameter` when no `;` is present, and compare numeric manifest filters across `Number` types.
