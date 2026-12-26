---
'expo-video': patch
---

[Web] Fix `play()` having no effect when it runs before a `VideoView` shows the player, for example in the `setup` function of `useVideoPlayer`. The video now starts when the first view mounts.
