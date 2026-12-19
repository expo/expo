---
'expo': patch
---

[Android] Start the ReactHost in `Application.onCreate` in release builds on Android 15 and later when an Activity launches the process, so the React instance is created while the first Activity is created. To turn it off, set the `expo.modules.START_REACT_HOST_EARLY` manifest meta-data to `false`.
