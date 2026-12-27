---
'expo-modules-core': patch
---

[iOS] Guard native state extraction and catch C++ exceptions in `ExpoWorkletsBridgeProvider` so invalid holders and throwing worklets no longer crash the app.
