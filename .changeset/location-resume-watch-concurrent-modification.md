---
'expo-location': patch
---

[Android] Fix a `ConcurrentModificationException` when a position watch is added or removed while the app moves between the foreground and the background, and resume the remaining watches when one of them is gone.
