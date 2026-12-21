---
'expo-video': patch
---

[Android] Fix a crash (`UninitializedPropertyAccessException: lateinit property weakContext has not been initialized`) when the playback service is destroyed before a player connects to it.
