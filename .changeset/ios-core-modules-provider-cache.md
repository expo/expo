---
'expo-modules-core': patch
---

[iOS] Cache `AppContext.modulesProvider(withName:)` lookups to avoid repeated `Bundle.allFrameworks` scans.
