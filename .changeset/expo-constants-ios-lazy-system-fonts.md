---
'expo-constants': patch
'expo-modules-core': patch
---

[iOS] Compute `Constants.systemFonts` when it is first read instead of at app startup. The dictionary that `appContext.constants` returns to native code no longer has a `systemFonts` key.
