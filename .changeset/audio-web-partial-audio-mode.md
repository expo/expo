---
'expo-audio': patch
---

[Web] Accept a partial `AudioMode` in `setAudioModeAsync`, like on Android and iOS. Before, a project that type checks web code with `moduleSuffixes: [".web", ""]` got an error when it passed only some of the `AudioMode` fields.
