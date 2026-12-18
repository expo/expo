---
'expo': patch
---

[Android] Add the opt-in `expo.modules.START_REACT_HOST_EARLY` manifest meta-data. When it is `true`, the ReactHost starts in `Application.onCreate` on Android 15 and later if an Activity launches the process, so the React instance is created while the first Activity is created.
