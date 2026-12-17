---
'expo': patch
---

[Android] Start the ReactHost in `Application.onCreate` in release builds, so the React instance is created while the first Activity is created.
