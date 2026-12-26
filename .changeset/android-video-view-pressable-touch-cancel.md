---
'expo-video': patch
---

[Android] Fix a `Pressable` around a `VideoView` cancelling its press, by letting React Native deliver the view's touches instead of re-dispatching them.
