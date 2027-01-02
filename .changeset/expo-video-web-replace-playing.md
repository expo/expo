---
'expo-video': patch
---

[Web] Fix `replace()` setting `playing` to `true` when no video element plays, for example when no `VideoView` is mounted or the new source is `null`.
