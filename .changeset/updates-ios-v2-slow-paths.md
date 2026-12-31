---
"expo-updates": patch
---

[iOS] Migrate `UpdatesModule` constants, `checkForUpdateAsync`, `fetchUpdateAsync`, and `readLogEntriesAsync` to Expo Modules API 2.0 using `RawJSON`, `@Record`, `@Union`, and `ValueOrUndefined`, reducing cold-start overhead on the JavaScript thread.
