---
'expo-video': patch
---

[iOS] Fix the mute button of the native controls flipping between muted and unmuted without stopping. The player no longer writes a mute change it received from `AVPlayer` back to it.
