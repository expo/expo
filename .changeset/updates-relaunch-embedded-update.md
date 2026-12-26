---
'expo-updates': patch
---

Fix `reloadAsync` failing with `UpdatesReloadException` when no stored update matches the current manifest filters. A relaunch now adds the embedded update to the database before it launches, as a cold start does.
