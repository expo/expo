---
"expo-screen-orientation": patch
---

[Android] Apply an orientation request made while Android restarts the activity, for example after a display size change. Before, `lockAsync` and `unlockAsync` could reject because there was no current activity.
