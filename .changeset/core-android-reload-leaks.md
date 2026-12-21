---
"expo-modules-core": patch
---

Fix native memory and thread leaks on Android each time the React instance is recreated in the same process, for example with `reloadAppAsync()`, an `expo-updates` reload or headless JS. Expo views are no longer registered with Fabric again, and the async function queue thread is stopped when its app context is destroyed.
