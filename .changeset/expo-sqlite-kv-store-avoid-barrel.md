---
'expo-sqlite': patch
---

Avoid importing the package barrel in `expo-sqlite/kv-store` and `expo-sqlite/localStorage/install` so unused `./hooks` and `./WebConfiguration` modules (and `expo-asset` on web) are not pulled into bundles.
