---
'expo-speech': patch
---

Fix speech on Android after the activity is destroyed and recreated. The module now binds a new speech engine instead of calling the engine that `OnActivityDestroys` shut down.
