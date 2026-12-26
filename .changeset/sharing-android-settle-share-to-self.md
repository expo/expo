---
'expo-sharing': patch
---

Fix `shareAsync()` never resolving on Android when the user picks the app itself in the share sheet, after which every later call rejected with "Another share request is being processed now." until the app restarted.
