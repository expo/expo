---
'expo-sqlite': patch
---

Fix a crash or freeze when `closeAsync()` runs at the same time as `execAsync()`, `serializeAsync()` or `loadExtensionAsync()`.
