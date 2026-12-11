---
'expo-audio': minor
---

[Android] Add an `enableConstantBitrateSeeking` option to `AudioPlayerOptions` and `AudioPlaylistOptions` so `seekTo` works on AAC/ADTS and MP3 streams that don't include a seek table.
