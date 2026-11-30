---
'expo-audio': patch
---

[iOS] Fix `AudioPlaylist` playback not advancing after the system resets media services. The playlist now recreates its player at the current track and time, and resumes if it was playing.
