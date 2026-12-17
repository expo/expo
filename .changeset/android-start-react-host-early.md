---
'expo': patch
---

[Android] Start the ReactHost in `Application.onCreate` when an Activity launches the process on Android 15 and later, so the React instance is created while the first Activity is created.
