---
'expo-updates': patch
---

- Fix `useUpdates()` reporting `downloadedUpdate` as a rollback before the rollback is fetched, and clear any prior `downloadedManifest` natively when a rollback download completes.
- Add missing override and reload-screen no-op methods to `ExpoUpdates.web.ts` and `UpdatesModuleInterface`.
